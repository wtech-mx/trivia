<?php

use Illuminate\Support\Facades\DB;

function triviaDatabaseEnabled(): bool
{
    return config('trivia.storage', 'files') === 'mysql';
}

function triviaJson(array $value): string
{
    return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
}

function triviaDecode(string $value): array
{
    return json_decode($value, true, 512, JSON_THROW_ON_ERROR);
}

function triviaDbLock(string $key): void
{
    DB::table('trivia_state')->insertOrIgnore(['key' => $key, 'payload' => '{}']);
    DB::table('trivia_state')->where('key', $key)->lockForUpdate()->first();
}

function triviaDbCatalog(): array
{
    $catalog = [];
    foreach (DB::table('trivia_questions')->where('source', 'custom')->orderBy('created_at')->orderBy('id')->get(['id', 'payload']) as $row) {
        $catalog[$row->id] = triviaDecode($row->payload);
    }
    return $catalog;
}

function triviaDbQuestionRow(string $id, array $question, string $source, ?string $poolKey = null): array
{
    return [
        'id' => $id, 'source' => $source, 'pool_key' => $poolKey,
        'category' => $question['category'], 'difficulty' => $question['difficulty'] ?? 'Medio',
        'prompt' => $question['prompt'], 'options' => triviaJson($question['options']),
        'correct' => $question['correct'],
        'option_images' => isset($question['optionImages']) ? triviaJson($question['optionImages']) : null,
        'media' => isset($question['media']) ? triviaJson($question['media']) : null,
        'payload' => triviaJson($question), 'created_at' => now(), 'updated_at' => now(),
    ];
}

function triviaDbSaveCatalog(array $catalog): void
{
    // Called under the shared catalog row lock by the editor/importer.
    $previous = triviaDbCatalog();
    $removed = array_diff(array_keys($previous), array_keys($catalog));
    if ($removed) DB::table('trivia_questions')->where('source', 'custom')->whereIn('id', $removed)->delete();
    foreach ($catalog as $id => $question) {
        if (isset($previous[$id]) && $previous[$id] == $question) continue;
        $row = triviaDbQuestionRow($id, $question, 'custom');
        DB::table('trivia_questions')->upsert([$row], ['id'], array_diff(array_keys($row), ['id', 'created_at']));
    }
}

function triviaDbPool(string $category, string $difficulty = 'Todos'): array
{
    $query = DB::table('trivia_questions')->where('category', $category);
    if ($difficulty !== 'Todos') $query->where('difficulty', $difficulty);
    $pool = [];
    foreach ($query->orderBy('source')->orderBy('id')->get(['id', 'source', 'pool_key', 'payload']) as $row) {
        $question = triviaDecode($row->payload);
        if (isset($question['media']) && empty($question['media']['src'])) continue;
        if ($row->source === 'custom') {
            $correct = $question['correct'];
            $order = [$correct, ...array_diff([0, 1, 2, 3], [$correct])];
            $pool['custom-'.$row->id] = [
                $question['prompt'], ...array_map(static fn ($i) => $question['options'][$i], $order),
                $question['media'] ?? null,
                array_map(static fn ($i) => $question['optionImages'][$i] ?? null, $order),
            ];
        } else {
            $key = ctype_digit($row->pool_key) ? (int) $row->pool_key : $row->pool_key;
            $pool[$key] = $question['entry'];
        }
    }
    return $pool;
}

function triviaDbBaseCounts(): array
{
    $counts = array_fill_keys(TRIVIA_CATEGORIES, 0);
    foreach (DB::table('trivia_questions')->where('source', '!=', 'custom')->groupBy('category')->selectRaw('category, COUNT(*) AS total')->get() as $row) {
        $counts[$row->category] = (int) $row->total;
    }
    return $counts;
}

function triviaDbSaveRoom(array $room, ?int $updatedMs = null): void
{
    $updatedMs ??= (int) (microtime(true) * 1000);
    $finished = ($room['game']['phase'] ?? null) === 'finished'
        ? (int) ($room['game']['finishedAt'] ?? $updatedMs) : null;
    $row = ['code' => $room['code'], 'payload' => triviaJson($room), 'updated_ms' => $updatedMs, 'finished_ms' => $finished];
    DB::table('trivia_rooms')->upsert([$row], ['code'], ['payload', 'updated_ms', 'finished_ms']);
    triviaDbSyncWins($room, $finished);
}

function triviaDbSyncWins(array $room, ?int $finished): void
{
    DB::table('trivia_wins')->where('room_code', $room['code'])->delete();
    if ($finished === null || !empty($room['practiceMaze'])) return;
    $seen = [];
    foreach ($room['game']['winners'] ?? [] as $team) {
        $display = preg_replace('/\s+/u', ' ', trim($room['teams'][$team]['name']));
        $key = mb_strtolower($display);
        if (isset($seen[$key])) continue;
        $seen[$key] = true;
        DB::table('trivia_wins')->insert([
            'room_code' => $room['code'], 'team_key' => hash('sha256', $key),
            'team_name' => $display, 'finished_ms' => $finished,
        ]);
    }
}

function triviaDbWithRoom(string $code, callable $operation)
{
    return DB::transaction(static function () use ($code, $operation) {
        $row = DB::table('trivia_rooms')->where('code', $code)->lockForUpdate()->first();
        abort_if($row === null, 404, 'No encontramos esa sala.');
        return $operation(triviaDecode($row->payload), storage_path('app/trivia-rooms/'.$code.'.php'));
    });
}

function triviaDbCreateRoom(array $room): array
{
    // The primary key, rather than a check followed by a write, reserves the code.
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $room['code'] = strtoupper(bin2hex(random_bytes(4)));
        try {
            DB::table('trivia_rooms')->insert([
                'code' => $room['code'], 'payload' => triviaJson($room),
                'updated_ms' => (int) (microtime(true) * 1000), 'finished_ms' => null,
            ]);
            return $room;
        } catch (\Illuminate\Database\QueryException $error) {
            if (($error->errorInfo[1] ?? null) !== 1062) throw $error;
        }
    }
    throw new RuntimeException('No se pudo reservar un código de sala.');
}

function triviaDbQuestionChoice(string $category, array $allIds, array $usedIds): string
{
    return DB::transaction(static function () use ($category, $allIds, $usedIds) {
        $key = hash('sha256', $category);
        triviaDbLock($key);
        $rotation = triviaDecode(DB::table('trivia_state')->where('key', $key)->value('payload'));
        $chosen = triviaNextQuestionId($allIds, $usedIds, $rotation);
        DB::table('trivia_state')->where('key', $key)->update(['payload' => triviaJson($rotation)]);
        return $chosen;
    });
}

function triviaDbRanking(int $startMs, int $endMs): array
{
    // Names are grouped by the same PHP-normalized hash used in the file version.
    return DB::table('trivia_wins')->where('finished_ms', '>=', $startMs)->where('finished_ms', '<', $endMs)
        ->groupBy('team_key')->selectRaw('MIN(team_name) AS name, COUNT(*) AS wins')
        ->get()->map(static fn ($row) => ['name' => $row->name, 'wins' => (int) $row->wins])->all();
}
