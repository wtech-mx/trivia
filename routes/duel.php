<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

require __DIR__.'/duel-words.php';
require __DIR__.'/duel-jigsaw.php';
require __DIR__.'/duel-hangman.php';
require __DIR__.'/duel-simon.php';
require __DIR__.'/duel-rope.php';
require __DIR__.'/duel-maze.php';
require __DIR__.'/duel-runner.php';

const TRIVIA_PLANET_TIME = 15000;
const TRIVIA_PLANET_TARGET = 100;

function triviaDuelCells(int $size, array $mysteries, string $gameMode = 'normal'): array
{
    $count = max(1, intdiv($size, $gameMode === 'interactive' ? 6 : 12));
    $cells = [];
    for ($i = 1; $i <= $count; $i++) {
        $cell = (int) round($i * ($size - 1) / ($count + 1));
        while (in_array($cell, $mysteries, true)) {
            $cell++;
        }
        $cells[] = $cell;
    }
    return $cells;
}

function triviaDuelPuzzles(): array
{
    return require __DIR__.'/duel-puzzles.php';
}

function triviaPickDuel(array $puzzles, array $used): string
{
    $available = array_values(array_diff(array_keys($puzzles), $used));
    return $available ? $available[array_rand($available)] : array_rand($puzzles);
}

function triviaDuelHit(array $spots, float $tapX, float $tapY): ?int
{
    foreach ($spots as $index => [$x, $y, $w, $h]) {
        if ($tapX >= $x && $tapX <= $x + $w && $tapY >= $y && $tapY <= $y + $h) {
            return $index;
        }
    }
    return null;
}

function triviaOpenDuel(array &$game, string $challenger, int $now): void
{
    $position = $game['positions'][$challenger];
    $turn = $game['turn'];
    $rotation = array_merge(array_slice($game['order'], $turn + 1), array_slice($game['order'], 0, $turn));
    $ahead = $behind = $tied = [];
    foreach ($rotation as $team) {
        $other = $game['positions'][$team];
        if ($other > $position) {
            $ahead[$team] = $other;
        } elseif ($other < $position) {
            $behind[$team] = $other;
        } else {
            $tied[] = $team;
        }
    }
    $rival = $ahead ? array_search(min($ahead), $ahead, true)
        : ($behind ? array_search(max($behind), $behind, true) : $tied[0]);

    $types = ['differences', 'words', 'jigsaw', 'hangman', 'planet', 'simon', 'rope', 'maze', 'runner'];
    $last = array_search($game['lastDuelType'] ?? null, $types, true);
    $type = $last === false ? $types[array_rand($types)] : $types[($last + 1) % count($types)];
    $game['lastDuelType'] = $type;
    if ($type === 'runner') {
        $runner=triviaRunnerTrack($game['difficulty'] ?? 'Todos',$game['runnerMode'] ?? (random_int(0,1)?'race':'rift'));$puzzle=$runner['id'];
    } elseif ($type === 'maze') {
        $maze = triviaMaze($game['difficulty'] ?? 'Todos');
        $puzzle = $maze['id'];
    } elseif ($type === 'words') {
        $words = triviaWordPuzzle();
        $puzzle = $words['id'];
    } elseif ($type === 'jigsaw') {
        $jigsaw = triviaJigsaw();
        $puzzle = $jigsaw['id'];
    } elseif ($type === 'hangman') {
        $hangman = triviaHangman($game['usedHangman'] ?? []);
        $game['usedHangman'][] = $hangman['key'];
        $puzzle = $hangman['id'];
    } elseif (in_array($type, ['planet', 'simon', 'rope'], true)) {
        $puzzle = bin2hex(random_bytes(8));
    } else {
        $puzzles = triviaDuelPuzzles();
        if (count($game['usedDuels'] ?? []) >= count($puzzles)) {
            $game['usedDuels'] = [];
        }
        $puzzle = triviaPickDuel($puzzles, $game['usedDuels'] ?? []);
        $game['usedDuels'][] = $puzzle;
    }
    $game['duel'] = [
        'type' => $type, 'words' => $words ?? null,
        'puzzle' => $puzzle, 'teams' => [$challenger, $rival],
        'found' => array_fill_keys([$challenger, $rival], isset($jigsaw) ? triviaJigsawCorrect($jigsaw['pieces']) : []),
        'tapAfter' => [],
        'origin' => $game['movement']['from'] ?? $position,
    ];
    if(isset($runner))$game['duel']['runner']=['track'=>$runner,'start'=>null,'players'=>array_fill_keys([$challenger,$rival],triviaRunnerPlayer($now))];
    if (isset($maze)) {
        triviaMazeSetup($game['duel'], $maze);
    }
    if (isset($jigsaw)) {
        $game['duel']['jigsaw'] = $jigsaw;
        $game['duel']['boards'] = array_fill_keys([$challenger, $rival], $jigsaw['pieces']);
    }
    if (isset($hangman)) {
        $game['duel']['hangman'] = $hangman;
        $game['duel']['guessed'] = array_fill_keys([$challenger, $rival], []);
    }
    if ($type === 'planet') {
        $game['duel']['presses'] = array_fill_keys([$challenger, $rival], 0);
    }
    if ($type === 'simon') {
        $game['duel']['simon'] = triviaSimonSetup($game['difficulty'] ?? 'Todos');
    }
    $game['duel']['ready'] = array_fill_keys([$challenger,$rival], false);
    $game['duel']['instructionsAt'] = $now;
    triviaPhase($game, 'duel_instructions', null, 'duel');
}

function triviaDuelScores(array $duel): array
{
    return array_map(static fn ($team): int => $duel['presses'][$team] ?? count($duel['found'][$team]), $duel['teams']);
}

function triviaFinishDuel(array &$game, array $teams, int $now, ?string $winner = null): void
{
    $duel = $game['duel'];
    [$a, $b] = $duel['teams'];
    [$countA, $countB] = triviaDuelScores($duel);
    $planet = ($duel['type'] ?? null) === 'planet';
    if (($duel['type'] ?? null) === 'runner') $winner ??= triviaRunnerWinner($duel);
    if (($duel['type'] ?? null) === 'maze') $winner ??= triviaMazeWinner($duel);
    if (!$planet && !in_array($duel['type'] ?? null, ['simon', 'maze', 'runner'], true)) {
        $winner ??= $countA === $countB ? null : ($countA > $countB ? $a : $b);
    }
    $before = $game['positions'];
    if ($winner !== null) {
        $loser = $winner === $a ? $b : $a;
        $game['positions'][$winner] = max($before[$a], $before[$b]);
        $game['positions'][$loser] = $duel['origin'];
        $message = $teams[$winner]['name'].match ($duel['type'] ?? null) {
            'planet' => ' hizo estallar su planeta.',
            'rope' => ' esquivó la cuerda y ganó.',
            'maze' => ' ganó Escape del Rift.',
            'runner' => ($duel['runner']['track']['mode'] ?? 'race')==='rift'?' sobrevivió al Rift.':' ganó Carrera al Revés.',
            default => ' ganó el duelo.',
        };
    } else {
        $message = match ($duel['type'] ?? null) {
            'planet' => 'Se acabó el tiempo. Ningún planeta estalló.',
            'rope' => empty($duel['rope']['hit']) ? '¡Ambos superaron todas las vueltas!' : '¡Los dos tocaron la cuerda! Empate.',
            default => 'Empate. Ambos equipos conservan su posición.',
        };
    }
    $game['duel']['winner'] = $winner;
    triviaResult($game, $message, $now, $winner === null ? null : ($planet ? 'planet_pop' : 'duel_win'), $before);
}

function triviaDuelView(array $game, ?string $secret): ?array
{
    $duel = $game['duel'] ?? null;
    if ($duel === null) {
        return null;
    }
    $player = $secret !== null && in_array($secret, $duel['teams'], true);
    $found = $player ? $duel['found'][$secret] : [];
    $view = [
        'type' => $duel['type'] ?? 'differences',
        'puzzle' => $duel['puzzle'],
        'teams' => array_map(static fn ($team) => array_search($team, $game['order'], true), $duel['teams']),
        'scores' => triviaDuelScores($duel),
        'canTap' => !isset($game['pausedAt']) && $player && $game['phase'] === 'duel',
    ];
    if ($game['phase'] === 'duel_instructions') {
        return $view + ['briefing'=>[
            'ready'=>array_map(static fn($team)=>(bool)($duel['ready'][$team]??false),$duel['teams']),
            'own'=>$player?array_search($secret,$duel['teams'],true):null,
            'canReady'=>!isset($game['pausedAt']) && $player && empty($duel['ready'][$secret]),
            'mode'=>$duel['runner']['track']['mode']??null,
            'difficulty'=>$duel['simon']['profile']['difficulty']??$game['difficulty']??'Todos',
        ]];
    }
    // Read-only boards for the shared screen and spectators, never full solutions.
    if (!$player && $game['phase'] === 'duel') {
        $view['spectatorBoards'] = array_map(static function ($team) use ($duel, $view): array {
            return match ($view['type']) {
                'hangman' => ['hangman' => triviaHangmanView($duel['hangman'], $duel['guessed'][$team])],
                'jigsaw' => ['jigsaw' => array_replace($duel['jigsaw'], ['pieces' => $duel['boards'][$team]])],
                'words' => ['words' => $duel['words'], 'foundWords' => $duel['found'][$team], 'lines' => $duel['lines'][$team] ?? []],
                'differences' => ['marks' => array_map(static function ($index) use ($duel): array {
                    [$x, $y, $w, $h] = triviaDuelPuzzles()[$duel['puzzle']]['spots'][$index];
                    return [$x + $w / 2, $y + $h / 2];
                }, $duel['found'][$team])],
                default => [],
            };
        }, $duel['teams']);
    }
    if ($view['type'] === 'runner') {
        return $view + ['runner'=>['track'=>$duel['runner']['track'],'start'=>$duel['runner']['start'],
            'players'=>array_values($duel['runner']['players']),'own'=>$player?array_search($secret,$duel['teams'],true):null],
            'total'=>100];
    }
    if ($view['type'] === 'maze') {
        $maps = $duel['mazeMaps'] ?? array_fill_keys($duel['teams'], $duel['maze']);
        $distances = triviaMazeDistances($duel['maze'], $duel['maze']['goal']);
        return $view + ['maze' => $duel['maze'], 'mazeMaps' => array_values($maps),
            'mazeAck' => $player ? ($duel['mazeAck'][$secret] ?? 0) : 0,
            'mazeUsed' => array_values($duel['mazeUsed'] ?? array_fill_keys($duel['teams'], [])),
            'mazeEvents' => $duel['mazeEvents'] ?? [],
            'progress' => isset($duel['mazeMaps']) ? array_map(static fn ($team) => round(triviaMazeProgress($duel,$team)*100,1),$duel['teams']) : null,
            'mazePositions' => array_values($duel['mazePositions']),
            'remaining' => array_map(static fn ($team) => triviaMazeDistances($maps[$team],$maps[$team]['goal'])[$duel['mazePositions'][$team]], $duel['teams']),
            'own' => $player ? array_search($secret, $duel['teams'], true) : null,
            'total' => $distances[$duel['maze']['start']]];
    }
    if ($view['type'] === 'rope') {
        $rope = $duel['rope'] ?? null;
        return $view + [
            'total' => count($rope['crossings'] ?? []),
            'rope' => $rope === null ? null : [
                'start' => $rope['start'], 'crossings' => $rope['crossings'],
                'jumps' => array_map(static fn ($team) => ($rope['jumps'][$team] ?? []) ? max($rope['jumps'][$team]) : null, $duel['teams']),
                'hit' => array_map(static fn ($team) => in_array($team, $rope['hit'] ?? [], true), $duel['teams']),
            ],
        ];
    }
    if ($view['type'] === 'simon') {
        $simon = $duel['simon'];
        $view['scores'] = array_values($simon['progress'] ?? array_fill_keys($duel['teams'], 0));
        return $view + [
            'total' => count($simon['lights']),
            'simon' => $game['phase'] === 'duel' ? [
                'lights' => ($player || $secret === null || !in_array($secret, $game['order'], true)) ? $simon['lights'] : [],
                'showAt' => $simon['showAt'], 'playAt' => $simon['playAt'], 'step' => $simon['profile']['step'] ?? TRIVIA_SIMON_STEP,
                'profile' => $simon['profile'] ?? ['difficulty'=>'Medio','step'=>TRIVIA_SIMON_STEP,'voiceChance'=>0,'voiceRate'=>1.7],
                'voices' => $simon['voices'] ?? [],
                'progress' => array_values($simon['progress']),
                'failed' => array_map(static fn ($team) => isset($simon['failed'][$team]), $duel['teams']),
            ] : null,
        ];
    }
    if ($view['type'] === 'planet') {
        return $view + ['total' => TRIVIA_PLANET_TARGET];
    }
    if ($view['type'] === 'hangman') {
        $puzzle = $duel['hangman'];
        return $view + [
            'total' => count($puzzle['letters']),
            'hangman' => $view['canTap'] ? triviaHangmanView($puzzle, $duel['guessed'][$secret]) : null,
            'solution' => in_array($game['phase'], ['result', 'result_move'], true) ? $puzzle['key'] : null,
        ];
    }
    if ($view['type'] === 'jigsaw') {
        return $view + [
            'total' => TRIVIA_JIGSAW_SIZE ** 2,
            'jigsaw' => $view['canTap']
                ? array_replace($duel['jigsaw'], ['pieces' => $duel['boards'][$secret]])
                : null,
        ];
    }
    if ($view['type'] === 'words') {
        return $view + [
            'words' => $player && $game['phase'] === 'duel' ? $duel['words'] : null,
            'total' => count($duel['words']['words']),
            'foundWords' => $found,
            'lines' => $player ? ($duel['lines'][$secret] ?? []) : [],
        ];
    }
    $puzzle = triviaDuelPuzzles()[$duel['puzzle']];
    return $view + [
        'images' => $puzzle['images'],
        'total' => count($puzzle['spots']),
        'marks' => array_map(static function (int $index) use ($puzzle): array {
            [$x, $y, $w, $h] = $puzzle['spots'][$index];
            return [$x + $w / 2, $y + $h / 2];
        }, $found),
    ];
}

Route::post('/salas/{code}/duelo', static function (Request $request, string $code) {
    $data = $request->validate([
        'version' => 'required|integer|min:1',
        'jumpAt' => 'integer|min:0',
        'runnerButton' => 'string|in:up,down,left,right',
        'inputAt' => 'integer|min:0',
        'seq' => 'integer|min:1',
        'direction' => 'string|in:up,right,down,left',
        'moves' => 'sometimes|array|min:1|max:16',
        'moves.*.direction' => 'required_with:moves|string|in:up,right,down,left',
        'moves.*.from' => 'required_with:moves|integer|between:0,'.(max(TRIVIA_MAZE_LEVELS) ** 2 - 1),
        'moves.*.seq' => 'required_with:moves|integer|min:1',
        'light' => 'integer|between:0,3',
        'presses' => 'integer|between:1,'.TRIVIA_PLANET_TARGET,
        'letter' => ['string', 'regex:/^[A-ZÑ]$/uD'],
        'x' => 'numeric|between:0,1000',
        'y' => 'numeric|between:0,600',
        'from' => 'integer|between:0,'.(max(TRIVIA_WORD_SIZE, max(TRIVIA_MAZE_LEVELS)) ** 2 - 1),
        'to' => 'integer|between:0,'.(TRIVIA_WORD_SIZE ** 2 - 1),
    ]);
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($request, $data) {
        $game = &$room['game'];
        $secret = $request->bearerToken() ?? '';
        abort_unless(isset($game['duel']) && in_array($secret, $game['duel']['teams'], true), 403, 'Este equipo no está en el duelo.');
        abort_if(isset($game['pausedAt']),409,'La partida está en pausa.');
        $now = triviaGameNow($game,(int)(microtime(true)*1000));
        if (triviaAdvanceClock($game, $now, $room['teams'])) {
            triviaWriteRoom($file, $room);
        }
        abort_unless($game['phase'] === 'duel' && $game['version'] === (int) $data['version'], 409, 'El duelo terminó.');
        $duel = &$game['duel'];
        if (($duel['type'] ?? null) === 'runner') {
            abort_unless(isset($data['runnerButton'],$data['seq'],$data['inputAt']),422);
            $player=&$duel['runner']['players'][$secret];
            if((int)$data['seq']>$player['ack']) {
                abort_unless((int)$data['seq']===$player['ack']+1,409,'Actualiza la carrera.');
                triviaRunnerCommand($player,$data['runnerButton'],(int)$data['inputAt'],$now);
                $player['ack']=(int)$data['seq'];triviaWriteRoom($file,$room);
            }
            return response()->json(triviaRoomView($room,$secret));
        }
        if (($duel['type'] ?? null) === 'maze') {
            if (isset($data['moves'])) {
                $ack = $duel['mazeAck'][$secret] ?? 0;
                $elapsed = max(0,$now-($game['deadline']-TRIVIA_MAZE_TIME));
                $limit = 4+intdiv($elapsed,65);
                foreach ($data['moves'] as $move) {
                    $seq=(int)$move['seq'];
                    if ($seq <= $ack) continue;
                    if ($seq !== $ack+1) break;
                    $ack=$seq;
                    if ((int)$move['from'] !== $duel['mazePositions'][$secret] || ($duel['mazeMoveCount'][$secret] ?? 0) >= $limit) continue;
                    if (triviaMazeMove($duel,$secret,$move['direction'],$now)) $duel['mazeMoveCount'][$secret]=($duel['mazeMoveCount'][$secret] ?? 0)+1;
                    if ($duel['mazePositions'][$secret] === $duel['maze']['goal']) {
                        triviaFinishDuel($game,$room['teams'],$now,$secret);
                        break;
                    }
                }
                $duel['mazeAck'][$secret]=$ack;
                triviaWriteRoom($file,$room);
                return response()->json(triviaRoomView($room,$secret));
            }
            abort_unless(isset($data['direction'], $data['from']), 422);
            $from = $duel['mazePositions'][$secret];
            if ($from !== (int) $data['from'] || $now < ($duel['tapAfter'][$secret] ?? 0)) {
                return response()->json(triviaRoomView($room, $secret));
            }
            $moved = triviaMazeMove($duel, $secret, $data['direction'], $now);
            $next = $duel['mazePositions'][$secret];
            if ($moved) {
                $duel['tapAfter'][$secret] = $now + 70;
                if ($next === $duel['maze']['goal']) triviaFinishDuel($game, $room['teams'], $now, $secret);
                triviaWriteRoom($file, $room);
            }
            return response()->json(triviaRoomView($room, $secret) + ['duelTap' => $next === $from ? 'wall' : 'step']);
        }
        if (($duel['type'] ?? null) === 'rope') {
            abort_unless(isset($data['jumpAt']), 422);
            $rope = &$duel['rope'];
            $jump = max($now - TRIVIA_ROPE_GRACE, min($now, (int) $data['jumpAt']));
            $last = $rope['jumps'][$secret] ?? [];
            if ($jump >= $rope['start'] && (!$last || $jump - end($last) >= 500)) {
                $rope['jumps'][$secret][] = $jump;
                triviaWriteRoom($file, $room);
            }
            return response()->json(triviaRoomView($room, $secret));
        }
        if (($duel['type'] ?? null) === 'simon') {
            $simon = &$duel['simon'];
            $length = count($simon['lights']);
            $index = $simon['progress'][$secret];
            abort_unless(isset($data['light']), 422);
            abort_if($now < $simon['playAt'] || isset($simon['failed'][$secret]) || $index >= $length, 409);
            if ($simon['lights'][$index] === (int) $data['light']) {
                $simon['progress'][$secret]++;
            } else {
                $simon['failed'][$secret] = true;
            }
            $waiting = array_filter($duel['teams'], static fn ($team) =>
                !isset($simon['failed'][$team]) && $simon['progress'][$team] < $length);
            if (!$waiting) {
                triviaSimonResolve($game, $room['teams'], $now);
            }
            triviaWriteRoom($file, $room);
            return response()->json(triviaRoomView($room, $secret));
        }
        if (($duel['type'] ?? 'differences') === 'planet') {
            abort_unless(isset($data['presses']), 422);
            $previous = $duel['presses'][$secret];
            // Cumulative counts let the phone retry without awarding the same presses twice.
            $elapsed = max(0, $now - ($game['deadline'] - TRIVIA_PLANET_TIME));
            $plausible = 4 + intdiv($elapsed * 22, 1000);
            $presses = max($previous, min((int) $data['presses'], $plausible));
            if ($presses !== $previous) {
                $duel['presses'][$secret] = $presses;
                if ($presses === TRIVIA_PLANET_TARGET) {
                    triviaFinishDuel($game, $room['teams'], $now, $secret);
                }
                triviaWriteRoom($file, $room);
            }
            return response()->json(triviaRoomView($room, $secret));
        }
        if (($duel['type'] ?? 'differences') === 'hangman') {
            abort_unless(isset($data['letter']), 422);
            $puzzle = $duel['hangman'];
            $guessed = &$duel['guessed'][$secret];
            $tap = 'repeat';
            if (!in_array($data['letter'], $guessed, true)) {
                abort_if(count(array_diff($guessed, $puzzle['letters'])) >= TRIVIA_HANGMAN_LIMIT, 409, 'Agotaste tus intentos.');
                $guessed[] = $data['letter'];
                $state = triviaHangmanView($puzzle, $guessed);
                $duel['found'][$secret] = array_filter($state['slots'], static fn ($letter) => $letter !== null);
                $tap = in_array($data['letter'], $puzzle['letters'], true) ? 'hit' : 'miss';
                if (count($duel['found'][$secret]) === count($puzzle['letters'])) {
                    triviaFinishDuel($game, $room['teams'], $now, $secret);
                } elseif (count(array_diff($duel['guessed'][$duel['teams'][0]], $puzzle['letters'])) >= TRIVIA_HANGMAN_LIMIT
                    && count(array_diff($duel['guessed'][$duel['teams'][1]], $puzzle['letters'])) >= TRIVIA_HANGMAN_LIMIT) {
                    triviaFinishDuel($game, $room['teams'], $now);
                }
                triviaWriteRoom($file, $room);
            }
            return response()->json(triviaRoomView($room, $secret) + ['duelTap' => $tap]);
        }
        if (($duel['type'] ?? 'differences') === 'jigsaw') {
            $total = TRIVIA_JIGSAW_SIZE ** 2;
            abort_unless(isset($data['from'], $data['to']), 422);
            $from = (int) $data['from'];
            $to = (int) $data['to'];
            abort_if($from >= $total || $to >= $total || $from === $to, 422);
            $pieces = &$duel['boards'][$secret];
            [$pieces[$from], $pieces[$to]] = [$pieces[$to], $pieces[$from]];
            $duel['found'][$secret] = triviaJigsawCorrect($pieces);
            if (count($duel['found'][$secret]) === $total) {
                triviaFinishDuel($game, $room['teams'], $now, $secret);
            }
            triviaWriteRoom($file, $room);
            return response()->json(triviaRoomView($room, $secret) + ['duelTap' => 'swap']);
        }
        $tap = 'cooldown';
        if ($now >= ($duel['tapAfter'][$secret] ?? 0)) {
            $tap = 'miss';
            if (($duel['type'] ?? 'differences') === 'words') {
                abort_unless(isset($data['from'], $data['to']), 422);
                $puzzle = $duel['words'];
                abort_if((int) $data['from'] >= TRIVIA_WORD_SIZE ** 2, 422);
                $line = triviaWordLine((int) $data['from'], (int) $data['to']);
                $word = implode('', array_map(static fn ($cell) => $puzzle['letters'][$cell], $line));
                $found = array_search($word, $puzzle['words'], true);
                if ($found === false) {
                    $found = array_search(strrev($word), $puzzle['words'], true);
                }
                $index = $found === false ? null : $found;
                $total = count($puzzle['words']);
            } else {
                abort_unless(isset($data['x'], $data['y']), 422);
                $spots = triviaDuelPuzzles()[$duel['puzzle']]['spots'];
                $index = triviaDuelHit($spots, (float) $data['x'], (float) $data['y']);
                $total = count($spots);
            }
            if ($index !== null) {
                $tap = in_array($index, $duel['found'][$secret], true) ? 'repeat' : 'hit';
                if ($tap === 'hit') {
                    $duel['found'][$secret][] = $index;
                    if (isset($line)) {
                        $duel['lines'][$secret][] = $line;
                    }
                }
            }
            $duel['tapAfter'][$secret] = $now + ($tap === 'miss' ? 700 : 120);
            if (count($duel['found'][$secret]) === $total) {
                triviaFinishDuel($game, $room['teams'], $now, $secret);
            }
            triviaWriteRoom($file, $room);
        }
        return response()->json(triviaRoomView($room, $secret) + ['duelTap' => $tap]);
    });
})->where('code', '[A-F0-9]{8}');




// Each captain acknowledges the instructions for this exact puzzle. Votes do not count.
Route::post('/salas/{code}/duelo/listo', static function(Request $request,string $code){
    $data=$request->validate(['puzzle'=>'required|string|max:100','version'=>'required|integer|min:1']);
    return triviaWithRoom($code,LOCK_EX,static function(array $room,string $file)use($request,$data){
        $game=&$room['game'];$secret=$request->bearerToken()??'';
        abort_unless(isset($game['duel'])&&in_array($secret,$game['duel']['teams'],true),403,'Solo los capitanes del duelo pueden confirmar.');
        abort_if(isset($game['pausedAt']),409,'La partida está en pausa.');
        $duel=&$game['duel'];
        abort_unless(hash_equals($duel['puzzle'],$data['puzzle']),409,'Este duelo ya cambió.');
        if(!empty($duel['ready'][$secret]))return response()->json(triviaRoomView($room,$secret));
        abort_unless($game['phase']==='duel_instructions'&&$game['version']===(int)$data['version'],409,'Las instrucciones ya terminaron.');
        $duel['ready'][$secret]=true;
        if(count(array_filter($duel['ready']))===count($duel['teams'])){
            $now=triviaGameNow($game,(int)(microtime(true)*1000));
            $game['ends']+=max(0,$now-($duel['instructionsAt']??$now));
            triviaPhase($game,'duel_ready',$now+3000);
        }
        triviaWriteRoom($file,$room);
        return response()->json(triviaRoomView($room,$secret));
    });
});
