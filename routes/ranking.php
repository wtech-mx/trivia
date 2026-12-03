<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/ranking', static function (Request $request) {
    $zone = new DateTimeZone('America/Mexico_City');
    $month = $request->query('mes', (new DateTimeImmutable('now', $zone))->format('Y-m'));
    abort_unless(is_string($month) && preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $month), 422, 'El mes no es válido.');
    $start = new DateTimeImmutable($month.'-01 00:00:00', $zone);
    $end = $start->modify('first day of next month');
    $ranking = [];

    if (triviaDatabaseEnabled()) {
        $ranking = triviaDbRanking($start->getTimestamp() * 1000, $end->getTimestamp() * 1000);
    } else {
    foreach (glob(storage_path('app/trivia-rooms/*.php')) ?: [] as $file) {
        $code = pathinfo($file, PATHINFO_FILENAME);
        if (!preg_match('/^[A-F0-9]{8}$/D', $code)) {
            continue;
        }
        $names = triviaWithRoom($code, LOCK_SH, static function (array $room, string $roomFile) use ($start, $end): array {
            $game = $room['game'] ?? [];
            if (!empty($room['practiceMaze']) || ($game['phase'] ?? null) !== 'finished') {
                return [];
            }
            // Rooms finished before the ranking was added were last written at the end of play.
            $finished = isset($game['finishedAt']) ? intdiv($game['finishedAt'], 1000) : filemtime($roomFile);
            if ($finished < $start->getTimestamp() || $finished >= $end->getTimestamp()) {
                return [];
            }
            return array_map(static fn (string $key): string => $room['teams'][$key]['name'], $game['winners']);
        });

        $seen = [];
        foreach ($names as $name) {
            $display = preg_replace('/\s+/u', ' ', trim($name));
            $key = mb_strtolower($display);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $ranking[$key] ??= ['name' => $display, 'wins' => 0];
            $ranking[$key]['wins']++;
        }
    }
    }
    usort($ranking, static fn (array $a, array $b): int => ($b['wins'] <=> $a['wins']) ?: strcasecmp($a['name'], $b['name']));

    return response()->json(['month' => $month, 'teams' => $ranking])->header('Cache-Control', 'no-store');
});
