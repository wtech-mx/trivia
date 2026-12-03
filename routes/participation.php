<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

function triviaTeamCode(array $room): string
{
    do {
        $code = strtoupper(bin2hex(random_bytes(3)));
    } while (in_array($code, array_column($room['teams'], 'joinCode'), true));
    return $code;
}

function triviaTeamVotes(array $room, ?string $teamKey, ?string $secret): ?array
{
    $game = $room['game'] ?? null;
    if (($room['participation'] ?? 'classic') !== 'captain' || $game === null || $teamKey === null
        || !in_array($game['phase'], ['question', 'steal_answer'], true)) {
        return null;
    }
    $actor = $game['phase'] === 'steal_answer' ? $game['thief'] : $game['order'][$game['turn']];
    if ($teamKey !== $actor) return null;
    $counts = [0, 0, 0, 0];
    $mine = null;
    foreach ($room['votes'] ?? [] as $key => $vote) {
        if ($vote['version'] !== $game['version'] || ($room['members'][$key]['team'] ?? null) !== $teamKey) continue;
        $counts[$vote['option']]++;
        if ($key === $secret) $mine = $vote['option'];
    }
    return ['counts' => $counts, 'total' => array_sum($counts), 'mine' => $mine,
        'members' => count(array_filter($room['members'] ?? [], static fn ($member) => $member['team'] === $teamKey))];
}

Route::post('/salas/{code}/integrantes', static function (Request $request, string $code) {
    $request->merge(['name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name')]);
    $data = $request->validate(['name' => 'required|string|max:24', 'teamCode' => 'required|string|regex:/^[A-F0-9]{6}$/D']);
    $secret = $request->bearerToken() ?? '';
    abort_unless(preg_match('/^[a-f0-9]{64}$/D', $secret), 403, 'No se pudo identificar este teléfono.');
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($data, $secret) {
        abort_unless(($room['participation'] ?? 'classic') === 'captain', 409, 'Esta sala está en modo clásico.');
        abort_if(isset($room['teams'][$secret]) || hash_equals($room['host'], $secret), 403, 'Este dispositivo ya tiene otro rol.');
        abort_if(isset($room['game']) && $room['game']['phase'] === 'finished', 409, 'La partida ya terminó.');
        $teamKey = null;
        foreach ($room['teams'] as $key => $team) {
            if (isset($team['joinCode']) && hash_equals($team['joinCode'], $data['teamCode'])) $teamKey = $key;
        }
        abort_if($teamKey === null, 422, 'Código de equipo incorrecto. Pídeselo a tu capitán.');
        $existing = $room['members'][$secret] ?? null;
        abort_if($existing !== null && $existing['team'] !== $teamKey, 409, 'Ya perteneces a otro equipo de esta sala.');
        $room['members'][$secret] = ['team' => $teamKey, 'name' => $data['name']];
        triviaWriteRoom($file, $room);
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');

Route::post('/salas/{code}/voto', static function (Request $request, string $code) {
    $data = $request->validate(['version' => 'required|integer|min:1', 'option' => 'required|integer|between:0,3']);
    $secret = $request->bearerToken() ?? '';
    return triviaWithRoom($code, LOCK_EX, static function (array $room, string $file) use ($data, $secret) {
        abort_unless(($room['participation'] ?? 'classic') === 'captain' && isset($room['members'][$secret], $room['game']), 403, 'Entra como compañero para opinar.');
        $game = &$room['game'];
        abort_if(isset($game['pausedAt']),409,'La partida está en pausa.');
        if (triviaAdvanceClock($game, triviaGameNow($game,(int)(microtime(true)*1000)), $room['teams'])) triviaWriteRoom($file, $room);
        abort_unless($game['version'] === (int) $data['version'] && in_array($game['phase'], ['question', 'steal_answer'], true), 409, 'La pregunta ya cambió o terminó.');
        $actor = $game['phase'] === 'steal_answer' ? $game['thief'] : $game['order'][$game['turn']];
        abort_unless($room['members'][$secret]['team'] === $actor, 403, 'Todavía no responde tu equipo.');
        $option = (int) $data['option'];
        abort_if($game['phase'] === 'question' && $option === $game['hiddenOption'], 422, 'Esa opción está descartada.');
        $room['votes'][$secret] = ['version' => $game['version'], 'option' => $option];
        triviaWriteRoom($file, $room);
        return response()->json(triviaRoomView($room, $secret));
    });
})->where('code', '[A-F0-9]{8}');
