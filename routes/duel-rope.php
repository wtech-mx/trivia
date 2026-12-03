<?php

const TRIVIA_ROPE_WINDOW = 430;
const TRIVIA_ROPE_GRACE = 220;

function triviaRopeStart(array &$game, int $now): void
{
    $duel = &$game['duel'];
    $start = $now + 1200;
    $crossings = [];
    $at = $start;
    foreach ([1800, 1500, 1120, 980, 1600, 1350, 900, 820, 1470, 940, 770, 1180, 750, 690, 1000, 650] as $period) {
        $at += $period + random_int(-45, 45);
        $crossings[] = $at;
    }
    $duel['rope'] = ['start' => $start, 'crossings' => $crossings, 'checked' => 0, 'jumps' => []];
    triviaPhase($game, 'duel', $at + TRIVIA_ROPE_GRACE, 'start');
}

function triviaRopeCheck(array &$game, array $teams, int $now): bool
{
    $duel = &$game['duel'];
    $rope = &$duel['rope'];
    $changed = false;
    while (isset($rope['crossings'][$rope['checked']])) {
        $index = $rope['checked'];
        $crossing = $rope['crossings'][$index];
        if ($now < $crossing + TRIVIA_ROPE_GRACE) {
            break;
        }
        $safe = [];
        foreach ($duel['teams'] as $team) {
            foreach ($rope['jumps'][$team] ?? [] as $jump) {
                if ($jump >= $crossing - TRIVIA_ROPE_WINDOW && $jump < $crossing - 80) {
                    $safe[] = $team;
                    $duel['found'][$team][] = $index;
                    break;
                }
            }
        }
        $rope['checked']++;
        $changed = true;
        if (count($safe) < 2 || $rope['checked'] === count($rope['crossings'])) {
            $rope['hit'] = array_values(array_diff($duel['teams'], $safe));
            triviaFinishDuel($game, $teams, $now, count($safe) === 1 ? $safe[0] : null);
            break;
        }
    }
    return $changed;
}
