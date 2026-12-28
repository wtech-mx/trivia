<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

const TRIVIA_TOKENS = ['botita', 'baston', 'santa', 'reno', 'arbol', 'regalo', 'copo', 'campana', 'estrella', 'muñeco', 'duende', 'trineo', 'corona', 'vela', 'esfera', 'cascanueces', 'nova', 'volt', 'luna', 'pixel', 'cometa', 'prisma', 'orbit', 'glitch'];
const TRIVIA_CATEGORIES = ['Historia', 'Química', 'Matemáticas', 'Español', 'Música', 'Películas', 'Geografía', 'Ingenio', 'Deportes', '+18'];
const TRIVIA_LEVELS = ['Fácil', 'Medio', 'Difícil'];

require __DIR__.'/database.php';
require __DIR__.'/game.php';
require __DIR__.'/ranking.php';
require __DIR__.'/participation.php';

function triviaRoomView(array $room, ?string $secret): array
{
    $isHost = $secret !== null && hash_equals($room['host'], $secret);
    $member = $room['members'][$secret ?? ''] ?? null;
    $teamKey = isset($room['teams'][$secret ?? '']) ? $secret : ($member['team'] ?? null);
    $actor = isset($room['game']) ? (($room['game']['phase'] === 'steal_answer' ? $room['game']['thief'] : null) ?? $room['game']['order'][$room['game']['turn']]) : null;
    $canVote = !isset($room['game']['pausedAt']) && $member !== null && $teamKey === $actor && in_array($room['game']['phase'] ?? '', ['question', 'steal_answer'], true);
    $game = isset($room['game']) ? triviaGameView($room['game'], $secret, $isHost, $canVote) : null;
    if ($game !== null) {
        $game['canPause'] = $isHost || isset($room['teams'][$secret??'']);
        $pauseOwner=$room['game']['pauseOwner']??null;
        $game['canResume'] = $isHost || (isset($room['game']['pausedAt'])&&is_string($pauseOwner)&&hash_equals($pauseOwner,$secret??''));
        $game['pauseBy'] = $room['teams'][$pauseOwner??'']['name']??($pauseOwner!==null?'El anfitrión':null);
        $game['canVote'] = $canVote;
        $game['teamVotes'] = triviaTeamVotes($room, $teamKey, $secret);
    }
    return [
        'code' => $room['code'],
        'capacity' => $room['capacity'],
        'minutes' => $room['minutes'],
        'categories' => $room['categories'],
        'difficulty' => $room['difficulty'] ?? 'Todos',
        'gameMode' => $room['gameMode'] ?? 'normal',
        'timerMode' => $room['timerMode'] ?? 'timed',
        'participation' => $room['participation'] ?? 'classic',
        'role' => $isHost ? 'host' : ($member !== null ? 'member' : ($teamKey !== null ? 'captain' : 'guest')),
        'memberName' => $member['name'] ?? null,
        'started' => $room['started'],
        'game' => $game,
        'host' => $isHost,
        'teams' => array_values(array_map(static function (array $team, string $key) use ($room, $teamKey, $secret): array {
            $joinCode = $key === $secret ? ($team['joinCode'] ?? null) : null;
            unset($team['joinCode']);
            return $team + ['mine' => $key === $teamKey, 'joinCode' => $joinCode,
                'members' => count(array_filter($room['members'] ?? [], static fn ($member) => $member['team'] === $key))];
        }, $room['teams'], array_keys($room['teams']))),
    ];
}

function triviaRoomFile(string $code): string
{
    $dir = storage_path('app/trivia-rooms');
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No se pudo crear el directorio de salas.');
    }
    return $dir.'/'.$code.'.php';
}

function triviaWriteRoom(string $file, array $room): void
{
    if (triviaDatabaseEnabled()) {
        if (basename(dirname($file)) === 'trivia-rooms') {
            triviaDbSaveRoom($room);
            return;
        }
        if (basename(dirname($file)) === 'trivia-editor') {
            triviaDbSaveCatalog($room);
            return;
        }
    }
    $temp = tempnam(dirname($file), '.room-');
    if ($temp === false) {
        throw new RuntimeException('No se pudo preparar el archivo de la sala.');
    }
    try {
        $contents = "<?php exit; ?>\n".json_encode($room, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        if (file_put_contents($temp, $contents) !== strlen($contents) || !rename($temp, $file)) {
            throw new RuntimeException('No se pudo guardar la sala.');
        }
    } finally {
        if (is_file($temp)) {
            unlink($temp);
        }
    }
}

function triviaWithRoom(string $code, int $mode, callable $operation)
{
    if (triviaDatabaseEnabled()) return triviaDbWithRoom($code, $operation);
    $file = triviaRoomFile($code);
    if (!is_file($file)) {
        abort(404, 'No encontramos esa sala.');
    }
    $lock = fopen($file.'.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('No se pudo abrir el bloqueo de la sala.');
    }
    try {
        if (!flock($lock, $mode)) {
            throw new RuntimeException('No se pudo bloquear la sala.');
        }
        $contents = file_get_contents($file);
        $room = json_decode(substr($contents, strpos($contents, "\n") + 1), true, 512, JSON_THROW_ON_ERROR);
        return $operation($room, $file);
    } finally {
        fclose($lock);
    }
}

Route::post('/salas', static function (Request $request) {
    $data = $request->validate([
        'capacity' => 'required|integer|between:2,10',
        'participation' => 'sometimes|required|in:classic,captain',
        'practice' => 'sometimes|required|in:maze,runner',
        'runnerMode' => 'sometimes|required|in:race,rift',
        'minutes' => 'required|integer|between:5,180',
        'categories' => 'required|array|min:1|max:'.count(TRIVIA_CATEGORIES),
        'categories.*' => ['required', 'distinct', \Illuminate\Validation\Rule::in(TRIVIA_CATEGORIES)],
        'difficulty' => ['sometimes', 'required', \Illuminate\Validation\Rule::in(['Todos', ...TRIVIA_LEVELS])],
        'timerMode' => 'sometimes|required|in:timed,map',
        'gameMode' => 'sometimes|required|in:normal,interactive',
        'layout' => 'sometimes|required|in:classic,random',
        'layoutSeed' => 'sometimes|required|integer|between:1,2147483647',
    ]);
    $difficulty = $data['difficulty'] ?? 'Todos';
    $layoutSeed = ($data['layout'] ?? 'classic') === 'random'
        ? (int) ($data['layoutSeed'] ?? random_int(1, 2147483647))
        : null;
    abort_if($difficulty === 'Fácil' && in_array('+18', $data['categories'], true), 422, '+18 no está disponible en Fácil.');
    if (triviaDatabaseEnabled()) {
        $room = triviaDbCreateRoom([
            'capacity' => (int) $data['capacity'], 'minutes' => (int) $data['minutes'],
            'categories' => $data['categories'], 'difficulty' => $difficulty, 'layoutSeed' => $layoutSeed,
            'gameMode' => $data['gameMode'] ?? 'normal',
            'timerMode' => $data['timerMode'] ?? 'timed',
            'host' => bin2hex(random_bytes(32)), 'participation' => $data['participation'] ?? 'classic',
            'members' => [], 'teams' => [], 'started' => false,
            'practiceMaze' => isset($data['practice']), 'practiceDuel' => $data['practice'] ?? null,
            'practiceRunnerMode' => $data['runnerMode'] ?? 'race',
        ]);
        return response()->json(['code' => $room['code'], 'hostKey' => $room['host']], 201);
    }
    // Exclusive creation reserves a code atomically even when two hosts create rooms at once.
    do {
        $code = strtoupper(bin2hex(random_bytes(4)));
        $file = triviaRoomFile($code);
        $reservation = $file.'.lock';
        $lock = @fopen($reservation, 'x');
    } while ($lock === false && is_file($reservation));
    if ($lock === false) {
        throw new RuntimeException('No se pudo reservar el código de la sala.');
    }

    $host = bin2hex(random_bytes(32));
    try {
        triviaWriteRoom($file, [
            'code' => $code,
            'capacity' => (int) $data['capacity'],
            'minutes' => (int) $data['minutes'],
            'categories' => $data['categories'],
            'difficulty' => $difficulty,
            'gameMode' => $data['gameMode'] ?? 'normal',
            'timerMode' => $data['timerMode'] ?? 'timed',
            'layoutSeed' => $layoutSeed,
            'host' => $host,
            'participation' => $data['participation'] ?? 'classic',
            'members' => [],
            'practiceMaze' => isset($data['practice']),
            'practiceDuel' => $data['practice'] ?? null,
            'practiceRunnerMode' => $data['runnerMode'] ?? 'race',
            'teams' => [],
            'started' => false,
        ]);
    } finally {
        fclose($lock);
    }
    return response()->json(['code' => $code, 'hostKey' => $host], 201);
});

Route::get('/red-local', static function () {
    $addresses = gethostbynamel(gethostname()) ?: [];
    $socket = @stream_socket_client('udp://1.1.1.1:53', $error, $message, 0.2);
    if ($socket !== false) {
        // Connecting a UDP socket selects the interface without sending a request.
        $source = explode(':', stream_socket_get_name($socket, false) ?: '')[0];
        fclose($socket);
        if (filter_var($source, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            array_unshift($addresses, $source);
        }
    }
    return response()->json(array_values(array_unique($addresses)));
});

Route::get('/salas/{code}', static function (Request $request, string $code) {
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($request) {
        if (isset($room['game']) && triviaAdvanceClock($room['game'], triviaGameNow($room['game'],(int)(microtime(true)*1000)), $room['teams'])) {
            triviaWriteRoom($file, $room);
        }
        return response()->json(triviaRoomView($room, $request->bearerToken()))->header('Cache-Control', 'no-store');
    });
})->where('code', '[A-F0-9]{8}');

Route::put('/salas/{code}/ficha', static function (Request $request, string $code) {
    $secret = $request->bearerToken() ?? '';
    abort_unless(preg_match('/^[a-f0-9]{64}$/D', $secret), 403, 'No se pudo identificar este dispositivo.');
    $name = $request->input('name');
    if (is_string($name)) {
        $request->merge(['name' => trim($name)]);
    }
    $data = $request->validate([
        'name' => 'required|string|max:24',
        'piece' => ['required', \Illuminate\Validation\Rule::in(TRIVIA_TOKENS)],
    ]);

    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($secret, $data) {
        abort_if($room['started'], 409, 'La partida ya empezó.');
        abort_if(hash_equals($room['host'], $secret), 403, 'Entra como equipo desde el enlace de invitación.');
        abort_if(isset($room['members'][$secret]), 403, 'Ya estás vinculado como compañero.');
        $own = $room['teams'][$secret] ?? null;
        abort_if($own !== null && $own['ready'], 409, 'Tu equipo ya confirmó su ficha.');
        abort_if($own === null && count($room['teams']) >= $room['capacity'], 409, 'La sala ya está llena.');

        foreach ($room['teams'] as $key => $team) {
            if ($key === $secret) {
                continue;
            }
            abort_if($team['piece'] === $data['piece'], 409, 'Otro equipo acaba de tomar esa ficha. Elige otra.');
            abort_if(mb_strtolower($team['name']) === mb_strtolower($data['name']), 409, 'Ese nombre ya está en uso.');
        }

        $room['teams'][$secret] = ['name' => $data['name'], 'piece' => $data['piece'], 'ready' => false, 'joinCode' => $own['joinCode'] ?? triviaTeamCode($room)];
        triviaWriteRoom($file, $room);
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');

Route::post('/salas/{code}/listo', static function (Request $request, string $code) {
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($request) {
        $secret = $request->bearerToken() ?? '';
        abort_unless(isset($room['teams'][$secret]), 403, 'Primero elige tu ficha.');
        if (!$room['started'] && !$room['teams'][$secret]['ready']) {
            $room['teams'][$secret]['ready'] = true;
            $ready = array_filter($room['teams'], static fn (array $team): bool => $team['ready']);
            if (count($ready) === $room['capacity']) {
                $room['started'] = true;
                $room['game'] = triviaStartRoomGame($room, (int) (microtime(true) * 1000));
            }
            triviaWriteRoom($file, $room);
        }
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');

Route::post('/salas/{code}/iniciar', static function (Request $request, string $code) {
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($request) {
        $secret = $request->bearerToken();
        abort_unless($secret !== null && hash_equals($room['host'], $secret), 403, 'Solo el anfitrión puede iniciar.');
        $ready = array_filter($room['teams'], static fn (array $team): bool => $team['ready']);
        abort_unless(count($ready) === $room['capacity'], 409, 'Todavía faltan equipos por confirmar.');
        if (!$room['started']) {
            $room['started'] = true;
            $room['game'] = triviaStartRoomGame($room, (int) (microtime(true) * 1000));
            triviaWriteRoom($file, $room);
        }
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');
