<?php
// Run with: php tests/mysql-integration.php (against the imported, dedicated Trivia database).
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error) { fwrite(STDERR, $error."\n"); exit(1); });
require_once __DIR__.'/../routes/legacy-import.php';
$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    if (!$condition) throw new RuntimeException($message);
    $checks++;
}
function api(string $method, string $url, array $data = [], ?string $secret = null, int $expected = 200): array {
    global $app;
    $server = ['HTTP_ACCEPT' => 'application/json', 'REMOTE_ADDR' => '127.0.0.1', 'HTTP_HOST' => 'localhost', 'HTTP_X_TRIVIA_EDITOR' => '1'];
    if ($secret !== null) $server['HTTP_AUTHORIZATION'] = 'Bearer '.$secret;
    $response = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle(Request::create('http://localhost'.$url, $method, $data, [], [], $server));
    check($response->getStatusCode() === $expected, "$method $url: ".$response->getStatusCode().' '.substr($response->getContent(), 0, 350));
    return json_decode($response->getContent(), true) ?? [];
}
function changeRoom(string $code, callable $callback): array {
    return triviaWithRoom($code, LOCK_EX, static function ($room, $file) use ($callback) {
        $callback($room);
        triviaWriteRoom($file, $room);
        return $room;
    });
}

$catalogFile = triviaCatalogFile();
$hash = hash_file('sha256', $catalogFile);
$files = glob(storage_path('app/trivia-rooms/*.php')) ?: [];
$rotationFiles = glob(storage_path('app/trivia-question-rotation/*.php')) ?: [];
$originalMode = config('trivia.storage');
config(['trivia.storage' => 'files']);
$legacy = triviaCatalogSnapshot();
$pools = [];
foreach (TRIVIA_CATEGORIES as $category) foreach (['Todos', ...TRIVIA_LEVELS] as $difficulty) {
    $pools[$category][$difficulty] = triviaQuestionPool($category, $difficulty);
}
$oldRanking = api('GET', '/ranking?mes=2026-11');
$oldRanking2 = api('GET', '/ranking?mes=2026-12');
config(['trivia.storage' => 'mysql']);
$before = [];
foreach (['trivia_questions', 'trivia_rooms', 'trivia_wins', 'trivia_state'] as $table) $before[$table] = DB::table($table)->count();
DB::beginTransaction();
try {
    $catalog = triviaCatalogSnapshot();
    check(count($catalog) === count($legacy), 'All custom questions imported');
    foreach ($legacy as $id => $question) check(($catalog[$id] ?? null) == $question, 'Question roundtrip '.$id);
    foreach ($pools as $category => $difficulties) foreach ($difficulties as $difficulty => $pool) {
        $sql = triviaQuestionPool($category, $difficulty);
        check(count($sql) === count($pool), "Pool count $category $difficulty");
        foreach ($pool as $key => $entry) {
            check(isset($sql[$key]) && $sql[$key] == $entry, "Pool payload $category $difficulty $key");
            check(triviaQuestionIdentity($sql[$key]) === triviaQuestionIdentity($entry), 'Stable rotation identity');
        }
    }
    check(api('GET', '/ranking?mes=2026-11') == $oldRanking, 'November ranking parity');
    check(api('GET', '/ranking?mes=2026-12') == $oldRanking2, 'December ranking parity');
    foreach ($files as $file) {
        $code = pathinfo($file, PATHINFO_FILENAME);
        $row = DB::table('trivia_rooms')->where('code', $code)->first();
        check(triviaDecode($row->payload) === triviaLegacyRead($file), 'Room keys and registration order preserved '.$code);
    }
    $result = triviaImportLegacy(triviaLegacySnapshot(storage_path('app')));
    check(array_sum($result) === 0, 'Import can run twice without duplicates');
    $question = ['category' => 'Química', 'difficulty' => 'Medio', 'prompt' => 'Prueba SQL: ¿Árbol, ñ, "comillas" y \\?',
        'options' => ['A', 'B', 'C', 'D'], 'correct' => 2, 'type' => 'text'];
    $created = api('POST', '/banco/preguntas', $question, null, 201);
    check(triviaCatalogSnapshot()[$created['id']]['correct'] === 2, 'Correct option preserved on create');
    $question['prompt'] = 'Pregunta editada: áéíóú';
    api('POST', '/banco/preguntas/'.$created['id'], $question);
    check(triviaCatalogSnapshot()[$created['id']]['prompt'] === $question['prompt'], 'Question edited in database');
    api('DELETE', '/banco/preguntas/'.$created['id'], [], null, 204);
    check(!isset(triviaCatalogSnapshot()[$created['id']]), 'Question deleted from database');
    // The rotation remains shared between new games and all writes remain in MySQL.
    $ids = array_map(static fn ($i) => hash('sha256', (string) $i), range(0, 19));
    $drawn = [];
    for ($i = 0; $i < 20; $i++) $drawn[] = triviaQuestionChoice('TEST-SQL', $ids, []);
    check(count(array_unique($drawn)) === 20, 'No repeated questions across 20 fresh games');
    $hostData = api('POST', '/salas', ['capacity' => 2, 'minutes' => 15, 'categories' => ['Historia'], 'difficulty' => 'Medio'], null, 201);
    $code = $hostData['code']; $host = $hostData['hostKey'];
    $one = str_repeat('f', 64); $two = str_repeat('a', 64);
    api('PUT', '/salas/'.$code.'/ficha', ['name' => 'SQL Uno', 'piece' => 'luna'], $one);
    api('PUT', '/salas/'.$code.'/ficha', ['name' => 'SQL Dos', 'piece' => 'luna'], $two, 409);
    api('PUT', '/salas/'.$code.'/ficha', ['name' => 'SQL Dos', 'piece' => 'pixel'], $two);
    api('POST', '/salas/'.$code.'/listo', [], $one);
    $view = api('POST', '/salas/'.$code.'/listo', [], $two);
    check($view['started'], 'Automatic start after both teams ready');
    $room = changeRoom($code, static function (&$room) { $room['game']['phase'] = 'roll'; $room['game']['deadline'] = null; });
    check(array_keys($room['teams']) === [$one, $two], 'Registration order survives database writes');
    api('POST', '/salas/'.$code.'/pausa', ['paused' => true], $one);
    api('POST', '/salas/'.$code.'/pausa', ['paused' => false], $two, 403);
    api('POST', '/salas/'.$code.'/pausa', ['paused' => false], $one);
    $version = api('GET', '/salas/'.$code, [], $one)['game']['version'];
    api('POST', '/salas/'.$code.'/turno', ['action' => 'roll', 'version' => $version], $one);
    $room = triviaWithRoom($code, LOCK_SH, static fn ($room) => $room);
    check($room['game']['phase'] === 'moving', 'Dice action saved in MySQL');
    foreach ([true, false] as $correct) {
        $room = changeRoom($code, static function (&$room) use ($one) {
            $game = triviaNewGame($room, (int) (microtime(true) * 1000));
            $game['phase'] = 'question'; $game['deadline'] = (int) (microtime(true) * 1000) + 30000;
            $game['question'] = ['category' => 'Historia', 'prompt' => 'Prueba con imágenes', 'options' => ['A', 'B', 'C', 'D'],
                'answer' => 2, 'optionImages' => ['media/a.png', 'media/b.png', 'media/c.png', 'media/d.png']];
            $game['hiddenOption'] = null; $game['positions'][$one] = 3;
            $game['movement'] = ['from' => 0];
            $room['game'] = $game;
        });
        api('POST', '/salas/'.$code.'/turno', ['action' => 'answer', 'version' => $room['game']['version'], 'option' => $correct ? 2 : 1], $one);
        $saved = triviaWithRoom($code, LOCK_SH, static fn ($room) => $room);
        check($saved['game']['verdict'] === ($correct ? 'correct' : 'wrong'), 'Answer outcome preserved in SQL');
        check($saved['game']['positions'][$one] === ($correct ? 3 : 0), 'Movement/undo preserved in SQL');
        check($saved['game']['question']['optionImages'][2] === 'media/c.png', 'Answer image mapping preserved');
    }
    $types = ['differences', 'words', 'jigsaw', 'hangman', 'planet', 'simon', 'rope', 'maze', 'runner'];
    foreach ($types as $i => $type) {
        $room = changeRoom($code, static function (&$room) use ($types, $i, $one) {
            $game = triviaNewGame($room, (int) (microtime(true) * 1000));
            $game['movement'] = ['from' => 0];
            $game['lastDuelType'] = $types[($i + 8) % 9];
            triviaOpenDuel($game, $one, (int) (microtime(true) * 1000));
            $room['game'] = $game;
        });
        check($room['game']['duel']['type'] === $type, 'Duel type '.$type);
        $data = ['puzzle' => $room['game']['duel']['puzzle'], 'version' => $room['game']['version']];
        api('POST', '/salas/'.$code.'/duelo/listo', $data, $one);
        api('POST', '/salas/'.$code.'/duelo/listo', $data, $two);
        $saved = triviaWithRoom($code, LOCK_SH, static fn ($room) => $room);
        check($saved['game']['phase'] === 'duel_ready', 'Both duel ready persisted '.$type);
    }
    // Tied winners count once per name and room, practices never count.
    $finish = (new DateTimeImmutable('2026-12-15 12:00:00', new DateTimeZone('America/Mexico_City')))->getTimestamp() * 1000;
    $room = changeRoom($code, static function (&$room) use ($one, $two, $finish) {
        $room['teams'][$one]['name'] = ' SQL Ganador ';
        $room['teams'][$two]['name'] = 'sql ganador';
        $room['game']['phase'] = 'finished'; $room['game']['finishedAt'] = $finish;
        $room['game']['winners'] = [$one, $two];
    });
    changeRoom($code, static function (&$room) {});
    check(DB::table('trivia_wins')->where('room_code', $code)->count() === 1, 'Winner recorded exactly once despite tie name and repeated save');
    $ranking = api('GET', '/ranking?mes=2026-12');
    $team = array_values(array_filter($ranking['teams'], static fn ($entry) => mb_strtolower($entry['name']) === 'sql ganador'));
    check(count($team) === 1 && $team[0]['wins'] === 1, 'Monthly ranking reads SQL');
    changeRoom($code, static function (&$room) { $room['practiceMaze'] = true; });
    check(DB::table('trivia_wins')->where('room_code', $code)->count() === 0, 'Practice excluded from ranking');
    // A failed operation rolls all room state changes back.
    $saved = DB::table('trivia_rooms')->where('code', $code)->value('payload');
    try { changeRoom($code, static function (&$room) { $room['capacity'] = 8; throw new RuntimeException('TEST rollback'); }); } catch (RuntimeException $e) { check($e->getMessage() === 'TEST rollback', 'Expected rollback exception'); }
    check(DB::table('trivia_rooms')->where('code', $code)->value('payload') === $saved, 'Atomic room transaction');
    echo "PASS: $checks checks against MySQL.\n";
} finally {
    while (DB::transactionLevel() > 0) DB::rollBack();
    config(['trivia.storage' => $originalMode]);
}
check(hash_file('sha256', $catalogFile) === $hash, 'Legacy catalog unchanged');
check((glob(storage_path('app/trivia-rooms/*.php')) ?: []) === $files, 'No room files created');
check((glob(storage_path('app/trivia-question-rotation/*.php')) ?: []) === $rotationFiles, 'No rotation files created');
foreach ($before as $table => $count) check(DB::table($table)->count() === $count, 'Test data rolled back '.$table);
echo "All temporary SQL test data rolled back; $checks total checks.\n";
