<?php

function triviaLegacyRead(string $file): array
{
    $lock = fopen($file.'.lock', 'c');
    if (!$lock) throw new RuntimeException('No se pudo abrir el bloqueo de '.$file);
    try {
        if (!flock($lock, LOCK_SH)) throw new RuntimeException('No se pudo leer '.$file);
        $contents = file_get_contents($file);
        if ($contents === false || !str_starts_with($contents, '<?php exit; ?>')) {
            throw new RuntimeException('Formato de respaldo inválido: '.$file);
        }
        return triviaDecode(substr($contents, strpos($contents, "\n") + 1));
    } finally { fclose($lock); }
}

function triviaLegacySnapshot(string $path): array
{
    $snapshot = ['questions' => [], 'rooms' => [], 'rotations' => []];
    $base = require __DIR__.'/questions.php';
    $levels = require __DIR__.'/preguntas-niveles.php';
    $add = static function (string $category, string $difficulty, string $source, string $key, array $entry) use (&$snapshot) {
        $id = 'seed-'.substr(hash('sha256', $source.'|'.$category.'|'.$key), 0, 48);
        $question = [
            'category' => $category, 'difficulty' => $difficulty, 'prompt' => $entry[0],
            'options' => array_slice($entry, 1, 4), 'correct' => 0,
            'optionImages' => $entry[6] ?? null, 'media' => $entry[5] ?? null, 'entry' => $entry,
        ];
        $snapshot['questions'][$id] = triviaDbQuestionRow($id, $question, $source, $key);
    };
    foreach ($base as $category => $entries) {
        foreach ($entries as $key => $entry) $add($category, 'Medio', 'base', (string) $key, $entry);
    }
    foreach ($levels as $difficulty => $bank) {
        foreach ($bank as $category => $entries) {
            foreach ($entries as $key => $entry) $add($category, $difficulty, 'level', $difficulty.'-'.$key, $entry);
        }
    }
    // Legacy optional song manifests are converted to regular database questions as well.
    $songFile = $path.'/trivia-musica.json';
    if (is_file($songFile)) {
        $songs = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', file_get_contents($songFile)), true, 512, JSON_THROW_ON_ERROR);
        $key = count($base['Música']);
        foreach ($songs as $song) {
            $filename = $song['archivo'] ?? '';
            $options = $song['opciones'] ?? [];
            $seconds = $song['segundos'] ?? 0;
            if (!preg_match('/^[a-z0-9_-]+\.(mp3|wav|ogg|m4a)$/iD', $filename)
                || !is_numeric($seconds) || $seconds < 1 || $seconds > 30 || count($options) !== 4
                || !is_file(public_path('media/musica/'.$filename))) {
                throw new RuntimeException('La lista de canciones contiene una pista inválida: '.$filename);
            }
            $add('Música', 'Medio', 'song', (string) $key++, [
                '¿Qué canción acabas de escuchar?', ...array_map('trim', $options),
                ['type' => 'audio', 'src' => 'media/musica/'.$filename, 'duration' => (int) ceil($seconds * 1000) + 250],
            ]);
        }
    }
    $catalogFile = $path.'/trivia-editor/questions.php';
    if (!is_file($catalogFile)) throw new RuntimeException('No se encontró el banco personalizado: '.$catalogFile);
    foreach (triviaLegacyRead($catalogFile) as $id => $question) {
        if (!preg_match('/^[a-f0-9]{24}$/D', $id) || ($question['id'] ?? null) !== $id
            || count($question['options'] ?? []) !== 4 || !in_array($question['correct'] ?? null, [0, 1, 2, 3], true)) {
            throw new RuntimeException('Pregunta inválida en el banco: '.$id);
        }
        $snapshot['questions'][$id] = triviaDbQuestionRow($id, $question, 'custom');
    }
    foreach (glob($path.'/trivia-rooms/*.php') ?: [] as $file) {
        $code = pathinfo($file, PATHINFO_FILENAME);
        if (!preg_match('/^[A-F0-9]{8}$/D', $code)) continue;
        $room = triviaLegacyRead($file);
        if (($room['code'] ?? null) !== $code) throw new RuntimeException('Código de sala inválido: '.$file);
        $snapshot['rooms'][$code] = ['room' => $room, 'updated_ms' => filemtime($file) * 1000];
    }
    foreach (glob($path.'/trivia-question-rotation/*.php') ?: [] as $file) {
        $key = pathinfo($file, PATHINFO_FILENAME);
        if (preg_match('/^[a-f0-9]{64}$/D', $key)) $snapshot['rotations'][$key] = triviaLegacyRead($file);
    }
    return $snapshot;
}

function triviaImportLegacy(array $snapshot): array
{
    return \Illuminate\Support\Facades\DB::transaction(static function () use ($snapshot) {
        triviaDbLock('legacy-import');
        triviaDbLock('catalog');
        $db = \Illuminate\Support\Facades\DB::class;
        $counts = ['questions' => 0, 'rooms' => 0, 'rotations' => 0];
        foreach (array_chunk(array_values($snapshot['questions']), 50) as $chunk) {
            $counts['questions'] += $db::table('trivia_questions')->insertOrIgnore($chunk);
        }
        foreach ($snapshot['rooms'] as $code => $item) {
            $room = $item['room'];
            $finished = ($room['game']['phase'] ?? null) === 'finished' ? (int) ($room['game']['finishedAt'] ?? $item['updated_ms']) : null;
            $inserted = $db::table('trivia_rooms')->insertOrIgnore([
                'code' => $code, 'payload' => triviaJson($room), 'updated_ms' => $item['updated_ms'], 'finished_ms' => $finished,
            ]);
            if ($inserted) { triviaDbSyncWins($room, $finished); $counts['rooms']++; }
        }
        foreach ($snapshot['rotations'] as $key => $rotation) {
            $counts['rotations'] += $db::table('trivia_state')->insertOrIgnore(['key' => $key, 'payload' => triviaJson($rotation)]);
        }
        return $counts;
    });
}
