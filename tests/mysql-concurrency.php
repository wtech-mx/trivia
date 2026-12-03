<?php
use Illuminate\Support\Facades\DB;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error) { fwrite(STDERR, $error."\n"); exit(1); });
config(['trivia.storage' => 'mysql']);
if (($argv[1] ?? '') === 'worker') {
    $code = $argv[2]; $category = $argv[3];
    $ids = array_map(static fn ($i) => hash('sha256', (string) $i), range(0, 19));
    $choices = [];
    for ($i = 0; $i < 5; $i++) {
        triviaWithRoom($code, LOCK_EX, static function ($room, $file) {
            $room['counter']++;
            usleep(15000);
            triviaWriteRoom($file, $room);
        });
        $choices[] = triviaQuestionChoice($category, $ids, []);
    }
    echo json_encode($choices);
    exit;
}
$category = 'TEST-CONCURRENCY-'.bin2hex(random_bytes(8));
$room = triviaDbCreateRoom(['counter' => 0, 'teams' => [], 'started' => false]);
$code = $room['code'];
$processes = [];
try {
    for ($i = 0; $i < 4; $i++) {
        $pipes = [];
        $process = proc_open([PHP_BINARY, __FILE__, 'worker', $code, $category], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($process)) throw new RuntimeException('No se pudo iniciar un participante de prueba.');
        $processes[] = [$process, $pipes];
    }
    $choices = [];
    foreach ($processes as [$process, $pipes]) {
        $stdout = stream_get_contents($pipes[1]); $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]); fclose($pipes[2]);
        if (proc_close($process) !== 0) throw new RuntimeException($stderr);
        $choices = [...$choices, ...json_decode($stdout, true, 512, JSON_THROW_ON_ERROR)];
    }
    $saved = triviaWithRoom($code, LOCK_SH, static fn ($room) => $room);
    if ($saved['counter'] !== 20) throw new RuntimeException('Se perdió una actualización concurrente.');
    if (count(array_unique($choices)) !== 20) throw new RuntimeException('Se repitió una pregunta concurrente.');
    echo "PASS: 4 concurrent clients, 20 room updates, 20 unique question draws.\n";
} finally {
    foreach ($processes as [$process, $pipes]) {
        if (is_resource($process)) { proc_terminate($process); proc_close($process); }
        foreach ($pipes as $pipe) if (is_resource($pipe)) fclose($pipe);
    }
    DB::table('trivia_rooms')->where('code', $code)->delete();
    DB::table('trivia_state')->where('key', hash('sha256', $category))->delete();
}
