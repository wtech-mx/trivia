<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

require __DIR__.'/music.php';
require __DIR__.'/question-rotation.php';
require __DIR__.'/duel.php';

const TRIVIA_HOP_MS = 560;
const TRIVIA_HOP_LIMIT_MS = 5800;
const TRIVIA_LANDING_MS = 1150;

function triviaBoardSize(int $minutes): int
{
    return $minutes <= 10 ? $minutes + 10 : min(120, $minutes * 2);
}

function triviaGoal(array $game): int
{
    return count($game['board']) - 1;
}

function triviaNewGame(array $room, int $now): array
{
    $order = array_keys($room['teams']);
    $board = ['Salida'];
    $category = 0;
    $size = triviaBoardSize($room['minutes']);
    $goal = $size - 1;
    $mysteryCount = (int) round($size / 5);
    $mysteries = $size === 20 ? [3, 7, 12, 16] : array_map(
        static fn (int $slot): int => (int) round($slot * $goal / ($mysteryCount + 1)),
        range(1, $mysteryCount)
    );
    $duels = triviaDuelCells($size, $mysteries, $room['gameMode'] ?? 'normal');
    for ($i = 1; $i <= $goal; $i++) {
        if (in_array($i, $duels, true)) {
            $board[] = 'Duelo';
            continue;
        }
        $board[] = in_array($i, $mysteries, true)
            ? '?'
            : $room['categories'][$category++ % count($room['categories'])];
    }

    return [
        'order' => $order,
        'positions' => array_fill_keys($order, 0),
        'bonuses' => array_fill_keys($order, []),
        'board' => $board,
        'layoutSeed' => $room['layoutSeed'] ?? null,
        'used' => [],
        'difficulty' => $room['difficulty'] ?? 'Todos',
        'gameMode' => $room['gameMode'] ?? 'normal',
        'timerMode' => $room['timerMode'] ?? 'timed',
        'turn' => 0,
        'version' => 1,
        'phase' => 'countdown',
        'ends' => $now + 5000 + $room['minutes'] * 1000 * 60,
        'deadline' => $now + 5000,
        'question' => null,
        'hiddenOption' => null,
        'roller' => null,
        'die' => null,
        'thief' => null,
        'message' => null,
        'winners' => [],
    ];
}

function triviaPhase(array &$game, string $phase, ?int $deadline = null, ?string $cue = null): void
{
    $previous = $game['phase'];
    $keepVerdict = ($previous === 'reverting' && $phase === 'steal')
        || ($previous === 'result_move' && $phase === 'result');
    $game['verdict'] = match ($cue) {
        'correct', 'wrong' => $cue,
        default => $keepVerdict ? ($game['verdict'] ?? null) : null,
    };
    $game['phase'] = $phase;
    $game['deadline'] = $deadline;
    $game['cue'] = $cue;
    $game['version']++;
}

function triviaFinish(array &$game, int $now): void
{
    $best = max($game['positions']);
    $game['winners'] = array_keys(array_filter($game['positions'], static fn (int $pos) => $pos === $best));
    $game['finishedAt'] = $now;
    triviaPhase($game, 'finished', null, 'victory');
}

function triviaOpenSteal(array &$game, string $message, int $now): void
{
    $game['message'] = $message;
    triviaPhase($game, 'steal', $now + 8000, 'wrong');
}

function triviaResult(array &$game, string $message, int $now, ?string $cue = null, ?array $before = null): void
{
    $game['message'] = $message;
    if ($before !== null && $before !== $game['positions']) {
        $game['positionsBefore'] = array_values($before);
        $steps = max(array_map(static fn ($from, $to) => abs($from - $to), $before, $game['positions']));
        triviaPhase($game, 'result_move', $now + 380 + min(TRIVIA_HOP_LIMIT_MS, $steps * TRIVIA_HOP_MS) + TRIVIA_LANDING_MS, $cue);
        return;
    }
    triviaPhase($game, 'result', $now + ($game['question'] === null ? 4200 : 6500), $cue);
}

function triviaUndoRoll(array &$game, string $team, string $message, int $now): void
{
    $before = $game['positions'][$team];
    $origin = $game['movement']['from'] ?? $before;
    $game['message'] = $message;
    if ($origin === $before) {
        triviaOpenSteal($game, $message, $now);
        return;
    }
    $game['positionsBefore'] = array_values($game['positions']);
    $game['positions'][$team] = $origin;
    triviaPhase($game, 'reverting', $now + 380 + ($before - $origin) * TRIVIA_HOP_MS + TRIVIA_LANDING_MS, 'wrong');
}


// Game timestamps use a logical clock: resuming never changes puzzle or input timestamps.
function triviaGameNow(array $game, int $wall): int
{
    return $game['pausedAt'] ?? ($wall-(int)($game['clockOffset']??0));
}
function triviaSetPaused(array &$game, bool $paused, int $wall): void
{
    if(isset($game['pausedAt'])===$paused)return;
    if($paused){$game['pausedAt']=triviaGameNow($game,$wall);$game['pauseWallAt']=$wall;}
    else{$game['clockOffset']=(int)($game['clockOffset']??0)+max(0,$wall-$game['pauseWallAt']);unset($game['pausedAt'],$game['pauseWallAt']);}
}

function triviaAdvanceClock(array &$game, int $now, array $teams): bool
{
    if(isset($game['pausedAt']))return false;
    if ($game['phase'] === 'roll' && ($game['timerMode'] ?? 'timed') === 'timed' && $now >= $game['ends']) {
        triviaFinish($game, $now);
        return true;
    }
    if ($game['phase'] === 'duel' && ($game['duel']['type'] ?? null) === 'runner') return triviaRunnerCheck($game,$teams,$now);
    if ($game['phase'] === 'duel' && ($game['duel']['type'] ?? null) === 'rope') {
        return triviaRopeCheck($game, $teams, $now);
    }
    if ($game['deadline'] === null || $now < $game['deadline']) {
        return false;
    }

    switch ($game['phase']) {
        case 'countdown':
            triviaPhase($game, 'roll', null, 'start');
            break;
        case 'moving':
            $team = $game['order'][$game['turn']];
            $category = $game['board'][$game['positions'][$team]];
            if ($category === 'Duelo') {
                triviaOpenDuel($game, $team, $now);
                break;
            }
            if ($category === '?') {
                $effects = ['pista', 'reloj', 'avance', 'retroceso', 'cambio'];
                triviaMystery($game, $team, $teams[$team]['name'], $effects[array_rand($effects)], $now);
                break;
            }
            $game['question'] = triviaDrawQuestion($game, $category);
            $bonus = $game['bonuses'][$team];
            if ($bonus['hint'] ?? false) {
                $wrong = array_values(array_diff([0, 1, 2, 3], [$game['question']['answer']]));
                $game['hiddenOption'] = $wrong[array_rand($wrong)];
            }
            $game['bonuses'][$team] = [];
            $game['answerMs'] = ($bonus['rush'] ?? false) ? 5000 : 20000;
            if (isset($game['question']['media']) && empty($game['question']['media']['withQuestion'])) {
                triviaPhase($game, 'clue_ready');
            } else {
                triviaPhase($game, 'attention', $now + 2400, 'attention');
            }
            break;
        case 'clue_countdown':
            triviaPhase($game, 'clue', $now + $game['question']['media']['duration']);
            break;
        case 'duel_ready':
            if (($game['duel']['type'] ?? null) === 'runner') { triviaRunnerStart($game,$now);break; }
            if (($game['duel']['type'] ?? null) === 'rope') {
                triviaRopeStart($game, $now);
                break;
            }
            if (($game['duel']['type'] ?? null) === 'simon') {
                triviaSimonRound($game, $now);
                break;
            }
            $duration = match ($game['duel']['type'] ?? 'differences') {
                'maze' => TRIVIA_MAZE_TIME,
                'words' => TRIVIA_WORD_TIME,
                'jigsaw' => TRIVIA_JIGSAW_TIME,
                'hangman' => TRIVIA_HANGMAN_TIME,
                'planet' => TRIVIA_PLANET_TIME,
                default => 30000,
            };
            triviaPhase($game, 'duel', $now + $duration, 'start');
            break;
        case 'duel':
            if (($game['duel']['type'] ?? null) === 'simon') {
                triviaSimonResolve($game, $teams, $now);
            } else {
                triviaFinishDuel($game, $teams, $now);
            }
            break;
        case 'clue':
            if ($game['question']['media']['type'] === 'image') {
                triviaPhase($game, 'attention', $now + 2400, 'attention');
            } else {
                triviaPhase($game, 'clue_review', $now + 6500);
            }
            break;
        case 'clue_review':
            triviaPhase($game, 'attention', $now + 2400, 'attention');
            break;
        case 'attention':
            triviaPhase($game, 'question', $now + $game['answerMs']);
            break;
        case 'steal_ready':
            triviaPhase($game, 'steal_answer', $now + 12000);
            break;
        case 'question':
            triviaUndoRoll($game, $game['order'][$game['turn']], '¡Se acabó el tiempo!', $now);
            break;
        case 'reverting':
            $game['message'] .= ' ¡Otro equipo puede robar!';
            triviaPhase($game, 'steal', $now + 8000);
            break;
        case 'steal':
            triviaResult($game, 'La pregunta quedó sin robo.', $now);
            break;
        case 'steal_answer':
            $before = $game['positions'];
            $game['positions'][$game['thief']] = max(0, $game['positions'][$game['thief']] - 1);
            triviaResult($game, 'Se acabó el tiempo del robo. El equipo retrocede una casilla.', $now, 'wrong', $before);
            break;
        case 'result_move':
            triviaPhase($game, 'result', $now + ($game['question'] === null ? 4200 : 6500));
            break;
        case 'result':
            if (!empty($game['practiceMaze'])) {
                triviaFinish($game,$now);
                $game['winners'] = isset($game['duel']['winner']) ? [$game['duel']['winner']] : $game['duel']['teams'];
                break;
            }
            if ((($game['timerMode'] ?? 'timed') === 'timed' && $now >= $game['ends']) || max($game['positions']) === triviaGoal($game)) {
                triviaFinish($game, $now);
                break;
            }
            $game['turn'] = ($game['turn'] + 1) % count($game['order']);
            foreach (['question', 'hiddenOption', 'thief', 'message', 'movement', 'mysteryEffect', 'duel'] as $field) {
                $game[$field] = null;
            }
            triviaPhase($game, 'roll');
            break;
    }
    return true;
}

function triviaMystery(array &$game, string $team, string $name, string $effect, int $now): void
{
    $before = $game['positions'];
    $position = $game['positions'][$team];

    switch ($effect) {
        case 'pista':
            $game['bonuses'][$team]['hint'] = true;
            $message = "$name ganó una pista para su próxima pregunta.";
            break;
        case 'reloj':
            $game['bonuses'][$team]['rush'] = true;
            $message = "$name tendrá 5 segundos en su próxima pregunta.";
            break;
        case 'avance':
            $game['positions'][$team] = min(triviaGoal($game), ($game['movement']['from'] ?? $position) + 1);
            $message = "$name avanza una casilla desde su posición antes de tirar el dado.";
            break;
        case 'retroceso':
            $game['positions'][$team] = max(0, ($game['movement']['from'] ?? $position) - 1);
            $message = "$name retrocede una casilla desde su posición antes de tirar el dado.";
            break;
        case 'cambio':
            $ahead = array_filter($game['positions'], static fn (int $other) => $other > $position);
            if ($ahead === []) {
                $game['positions'][$team] = min(triviaGoal($game), $position + 1);
                $message = "$name ya va adelante y avanza una casilla.";
                break;
            }
            $other = array_search(min($ahead), $ahead, true);
            $game['positions'][$team] = $ahead[$other];
            $game['positions'][$other] = $position;
            $message = "$name intercambia su posición con el equipo de adelante.";
            break;
    }
    $game['mysteryEffect'] = $effect;
    triviaResult($game, '❔ '.$message, $now, 'mystery', $before);
}

function triviaQuestionPool(string $category,string $difficulty='Todos'): array
{
    if (triviaDatabaseEnabled()) return triviaDbPool($category, $difficulty);
    $bank = require __DIR__.'/questions.php';
    $starter = require __DIR__.'/preguntas-niveles.php';
    $pool = [];
    if (in_array($difficulty, ['Todos', 'Medio'], true)) {
        $pool = $category === 'Música' ? array_merge($bank[$category], triviaLocalSongs()) : $bank[$category];
    }
    foreach (['Fácil', 'Difícil'] as $level) {
        if ($difficulty === 'Todos' || $difficulty === $level) {
            foreach ($starter[$level][$category] ?? [] as $index => $question) {
                $pool[$level.'-'.$index] = $question;
            }
        }
    }
    $pool += triviaCustomPool($category, $difficulty);
    return $pool;
}

// Favor available media without replaying questions already used in this match.
function triviaInteractiveQuestionIds(array $pool, array $identities, array $usedIds): array
{
    $groups = []; $text = [];
    foreach ($identities as $id => $key) {
        if (in_array($id, $usedIds, true)) continue;
        $entry = $pool[$key];
        $type = !empty($entry[5]['src']) ? ($entry[5]['type'] ?? 'texto')
            : (array_filter($entry[6] ?? []) ? 'image' : 'texto');
        if (in_array($type, ['image', 'audio', 'video'], true)) $groups[$type][] = $id;
        else $text[] = $id;
    }
    if ($groups && (!$text || random_int(1, 4) <= 3)) return $groups[array_rand($groups)];
    return $text ?: array_keys($identities);
}

function triviaDrawQuestion(array &$game,string $category,?string $rotationDirectory=null): array
{
    $pool=triviaQuestionPool($category,$game['difficulty']??'Todos');
    $identities=[];
    foreach($pool as $key=>$entry)$identities[triviaQuestionIdentity($entry)]??=$key;
    $allIds=array_keys($identities);
    $usedIds=$game['usedQuestionIds'][$category]??[];
    // Existing rooms may only have the older pool keys recorded.
    foreach($game['used'][$category]??[] as $key)if(isset($pool[$key]))$usedIds[]=triviaQuestionIdentity($pool[$key]);
    $usedIds=array_values(array_unique($usedIds));
    if(!array_diff($allIds,$usedIds)){$usedIds=[];$game['used'][$category]=[];}
    $drawIds = $allIds;
    if (($game['gameMode'] ?? 'normal') === 'interactive') {
        $drawIds = triviaInteractiveQuestionIds($pool, $identities, $usedIds);
    }
    $chosen=triviaQuestionChoice($category,$drawIds,$usedIds,$rotationDirectory);
    $index=$identities[$chosen];
    $game['usedQuestionIds'][$category]=[...$usedIds,$chosen];
    $game['used'][$category][]=$index;

    $entry = $pool[$index];
    $order = [0, 1, 2, 3];
    shuffle($order);
    $question = [
        'category' => $category, 'prompt' => $entry[0],
        'options' => array_map(static fn (int $index) => $entry[1 + $index], $order),
        'answer' => array_search(0, $order, true),
    ];
    if (array_filter($entry[6] ?? [])) {
        $question['optionImages'] = array_map(static fn (int $index) => $entry[6][$index], $order);
    }
    if (isset($entry[5])) {
        $question['media'] = $entry[5];
    }
    return $question;
}

function triviaGameView(array $game, ?string $secret, bool $isHost, bool $canVote = false): array
{
    $phase = $game['phase'];
    $active = $game['order'][$game['turn']];
    $actor = $phase === 'steal_answer' ? $game['thief'] : $active;
    $pieceMap = static fn (array $keys): array => array_map(static fn ($key) => array_search($key, $game['order'], true), $keys);
    $canVote = $canVote && !isset($game['pausedAt']);
    $mayAnswer = !isset($game['pausedAt']) && in_array($phase, ['question', 'steal_answer'], true) && $secret === $actor;

    $question = $game['question'];
    $clue = null;
    if ($question !== null) {
        if (in_array($phase, ['clue_ready', 'clue_countdown', 'clue', 'clue_review'], true)) {
            $media = $question['media'];
            $canPresent = $isHost || $secret === $active;
            $clue = ($media['type'] === 'image' || $canPresent) ? $media : ['type' => $media['type']];
            $clue['canPresent'] = $canPresent;
            unset($question['prompt']);
        } elseif (!empty($question['media']['withQuestion']) && in_array($phase, ['question', 'steal', 'steal_answer', 'result'], true)) {
            $clue = $question['media'] + ['canPresent' => false];
        }
        unset($question['media']);
        if (!in_array($phase, ['result', 'finished'], true)) {
            unset($question['answer']);
        }
        if (!$mayAnswer && !$canVote) {
            unset($question['options'], $question['optionImages']);
        }
    }

    return [
        'phase' => $phase,
        'version' => $game['version'],
        'turn' => $game['turn'],
        'thief' => $game['thief'] === null ? null : $pieceMap([$game['thief']])[0],
        'positions' => array_values($game['positions']),
        'bonuses' => array_values($game['bonuses']),
        'winners' => $pieceMap($game['winners']),
        'board' => $game['board'],
        'duel' => triviaDuelView($game, $secret),
        'layoutSeed' => $game['layoutSeed'] ?? null,
        'timerMode' => $game['timerMode'] ?? 'timed',
        'ends' => $game['ends'] + ($phase==='duel_instructions'?max(0,triviaGameNow($game,(int)(microtime(true)*1000))-($game['duel']['instructionsAt']??triviaGameNow($game,(int)(microtime(true)*1000)))):0),
        'deadline' => $game['deadline'],
        'serverTime' => triviaGameNow($game,(int)(microtime(true)*1000)),
        'paused' => isset($game['pausedAt']),
        'die' => $game['die'],
        'roller' => $game['roller'] === null ? null : $pieceMap([$game['roller']])[0],
        'message' => $game['message'],
        'question' => $question,
        'clue' => $clue,
        'correctText' => $question !== null && isset($question['answer']) ? $game['question']['options'][$question['answer']] : null,
        'correctImage' => $question !== null && isset($question['answer']) ? ($game['question']['optionImages'][$question['answer']] ?? null) : null,
        'disabled' => ($mayAnswer || $canVote) && $phase === 'question' ? $game['hiddenOption'] : null,
        'cue' => $game['cue'] ?? null,
        'mysteryEffect' => in_array($phase, ['result_move', 'result'], true) ? ($game['mysteryEffect'] ?? null) : null,
        'verdict' => $game['verdict'] ?? null,
        'movement' => $phase === 'moving' ? $game['movement'] : null,
        'positionsBefore' => in_array($phase, ['reverting', 'result_move'], true) ? $game['positionsBefore'] : null,
        'hopMs' => TRIVIA_HOP_MS,
        'hopLimitMs' => TRIVIA_HOP_LIMIT_MS,
        'canRoll' => !isset($game['pausedAt']) && $phase === 'roll' && $secret === $active,
        'canAnswer' => $mayAnswer,
        'canSteal' => !isset($game['pausedAt']) && $phase === 'steal' && $secret !== $active && in_array($secret, $game['order'], true),
    ];
}

Route::post('/salas/{code}/turno', static function (Request $request, string $code) {
    $data = $request->validate([
        'action' => 'required|in:roll,answer,steal,clue,clue_continue',
        'version' => 'required|integer|min:1',
        'option' => 'required_if:action,answer|integer|between:0,3',
    ]);

    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($request, $data) {
        $secret = $request->bearerToken() ?? '';
        $showClue = in_array($data['action'], ['clue', 'clue_continue'], true);
        if (!$showClue) {
            abort_unless(isset($room['teams'][$secret]), 403, 'Entra como equipo para jugar.');
        }
        abort_unless(isset($room['game']), 409, 'La partida todavía no está en juego.');
        $game = &$room['game'];
        if ($showClue) {
            abort_unless(hash_equals($room['host'], $secret) || $game['order'][$game['turn']] === $secret, 403, 'Solo el equipo en turno o el anfitrión pueden presentar la pista.');
        }
        abort_if(isset($game['pausedAt']),409,'La partida está en pausa.');
        $now = triviaGameNow($game,(int)(microtime(true)*1000));
        if (triviaAdvanceClock($game, $now, $room['teams'])) {
            triviaWriteRoom($file, $room);
        }
        abort_unless($game['version'] === (int) $data['version'], 409, 'El turno cambió. Espera la actualización.');
        $active = $game['order'][$game['turn']];
        $name = $room['teams'][$secret]['name'] ?? '';

        switch ($data['action']) {
            case 'clue':
                abort_unless(in_array($game['phase'], ['clue_ready', 'clue_review'], true), 409, 'La pista ya está en curso.');
                $media = $game['question']['media'];
                if ($media['type'] === 'image') {
                    triviaPhase($game, 'clue', $now + $media['duration']);
                } else {
                    triviaPhase($game, 'clue_countdown', $now + 3000);
                }
                break;

            case 'clue_continue':
                abort_unless($game['phase'] === 'clue_review', 409, 'La pregunta ya está en curso.');
                triviaPhase($game, 'attention', $now + 2400, 'attention');
                break;
            case 'roll':
                abort_unless($game['phase'] === 'roll' && $secret === $active, 409, 'Espera a que sea tu turno.');
                $die = random_int(1, 6);
                $game['die'] = $die;
                $game['roller'] = $secret;
                $from = $game['positions'][$secret];
                $position = min(triviaGoal($game), $from + $die);
                $game['positions'][$secret] = $position;
                $game['movement'] = ['from' => $from, 'started' => $now];
                triviaPhase($game, 'moving', $now + 850 + ($position - $from) * TRIVIA_HOP_MS + TRIVIA_LANDING_MS, 'dice');
                break;

            case 'steal':
                abort_unless($game['phase'] === 'steal' && $secret !== $active, 409, 'El robo ya no está disponible.');
                $game['thief'] = $secret;
                $game['message'] = "$name tomó el robo.";
                triviaPhase($game, 'steal_ready', $now + 2000, 'steal');
                break;

            case 'answer':
                $stealing = $game['phase'] === 'steal_answer' && $secret === $game['thief'];
                $answering = $game['phase'] === 'question' && $secret === $active;
                abort_unless($answering || $stealing, 409, 'Este equipo no puede responder ahora.');
                $option = (int) $data['option'];
                abort_if($answering && $option === $game['hiddenOption'], 422, 'Esa opción está descartada.');
                $correct = $option === $game['question']['answer'];
                if ($stealing) {
                    $before = $game['positions'];
                    $game['positions'][$secret] = max(0, min(triviaGoal($game), $game['positions'][$secret] + ($correct ? 1 : -1)));
                    triviaResult($game, $correct ? "$name acertó el robo y avanza una casilla." : "$name falló el robo y retrocede una casilla.", $now, $correct ? 'correct' : 'wrong', $before);
                } elseif ($correct) {
                    triviaResult($game, "¡$name acertó!", $now, 'correct');
                } else {
                    triviaUndoRoll($game, $secret, "$name falló la pregunta.", $now);
                }
                break;
        }

        triviaWriteRoom($file, $room);
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');


Route::post('/salas/{code}/pausa',static function(Request $request,string $code){
    $data=$request->validate(['paused'=>'required|boolean']);
    return triviaWithRoom($code,LOCK_EX,static function(array $room,string $file)use($request,$data){
        $secret=$request->bearerToken()??'';$isHost=hash_equals($room['host'],$secret);
        $owner=$room['game']['pauseOwner']??null;
        $ownsPause=is_string($owner)&&hash_equals($owner,$secret);
        abort_unless($isHost || ((bool)$data['paused']?isset($room['teams'][$secret]):$ownsPause),403,'Puede reanudar quien puso la pausa o el anfitrión.');
        abort_unless(isset($room['game']),409,'La partida aún no ha empezado.');
        $game=&$room['game'];$wall=(int)(microtime(true)*1000);
        if(triviaAdvanceClock($game,triviaGameNow($game,$wall),$room['teams']))triviaWriteRoom($file,$room);
        abort_if($game['phase']==='finished',409,'La partida ya terminó.');
        if((bool)$data['paused']&&!isset($game['pausedAt']))$game['pauseOwner']=$secret;
        triviaSetPaused($game,(bool)$data['paused'],$wall);triviaWriteRoom($file,$room);
        return response()->json(triviaRoomView($room,$request->bearerToken()));
    });
});
