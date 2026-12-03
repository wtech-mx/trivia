<?php

const TRIVIA_MAZE_TIME = 40000;
const TRIVIA_MAZE_LEVELS = ['Fácil' => 5, 'Medio' => 9, 'Difícil' => 11];

function triviaMazeStep(array $maze, int $cell, string $direction): int
{
    $size = $maze['size'];
    [$dx, $dy, $wall] = match ($direction) {
        'up' => [0, -1, 1], 'right' => [1, 0, 2], 'down' => [0, 1, 4], 'left' => [-1, 0, 8],
        default => [0, 0, 15],
    };
    $x = $cell % $size + $dx;
    $y = intdiv($cell, $size) + $dy;
    return $x < 0 || $x >= $size || $y < 0 || $y >= $size || ($maze['walls'][$cell] & $wall)
        ? $cell : $y * $size + $x;
}

function triviaMazeDistances(array $maze, int $start): array
{
    $distances = array_fill(0, $maze['size'] ** 2, -1);
    $distances[$start] = 0;
    $queue = [$start];
    for ($i = 0; $i < count($queue); $i++) {
        $cell = $queue[$i];
        foreach (['up', 'right', 'down', 'left'] as $direction) {
            $next = triviaMazeStep($maze, $cell, $direction);
            if ($distances[$next] !== -1) continue;
            $distances[$next] = $distances[$cell] + 1;
            $queue[] = $next;
        }
    }
    return $distances;
}

function triviaMaze(string $difficulty = 'Medio'): array
{
    $difficulty = isset(TRIVIA_MAZE_LEVELS[$difficulty]) ? $difficulty : array_rand(TRIVIA_MAZE_LEVELS);
    $size = TRIVIA_MAZE_LEVELS[$difficulty];
    $walls = array_fill(0, $size ** 2, 15);
    $visited = [0 => true];
    $stack = [0];
    while ($stack) {
        $branchChance = match ($difficulty) { 'Difícil' => 95, 'Medio' => 70, default => 0 };
        $stackIndex = random_int(1,100) <= $branchChance ? array_rand($stack) : count($stack)-1;
        $cell = $stack[$stackIndex];
        $x = $cell % $size; $y = intdiv($cell, $size);
        $choices = [];
        foreach ([[0,-1,1,4],[1,0,2,8],[0,1,4,1],[-1,0,8,2]] as [$dx,$dy,$wall,$opposite]) {
            $nx = $x + $dx; $ny = $y + $dy; $next = $ny * $size + $nx;
            if ($nx >= 0 && $nx < $size && $ny >= 0 && $ny < $size && !isset($visited[$next])) $choices[] = [$next,$wall,$opposite];
        }
        if (!$choices) { array_splice($stack,$stackIndex,1); continue; }
        [$next,$wall,$opposite] = $choices[array_rand($choices)];
        $walls[$cell] &= ~$wall; $walls[$next] &= ~$opposite;
        $visited[$next] = true; $stack[] = $next;
    }
    $maze = ['id' => bin2hex(random_bytes(8)), 'size' => $size, 'difficulty' => $difficulty, 'walls' => $walls, 'start' => 0];
    // Extra openings reduce wall density and dead ends at easier levels.
    $closed = [];
    foreach ($walls as $cell => $wall) {
        if ($cell % $size < $size-1 && ($wall & 2)) $closed[] = [$cell,$cell+1];
        if ($cell < $size*($size-1) && ($wall & 4)) $closed[] = [$cell,$cell+$size];
    }
    shuffle($closed);
    $openFraction = match ($difficulty) { 'Fácil' => .60, 'Medio' => .03, default => 0 };
    foreach (array_slice($closed,0,(int) round(count($closed)*$openFraction)) as [$a,$b]) triviaMazeWall($maze,$a,$b,false);
    $distances = triviaMazeDistances($maze, 0);
    $maze['goal'] = array_search(max($distances), $distances, true);
    return $maze;
}

function triviaMazeWinner(array $duel): ?string
{
    [$a,$b] = $duel['teams'];
    if (isset($duel['mazeMaps'])) {
        $pa = triviaMazeProgress($duel, $a);
        $pb = triviaMazeProgress($duel, $b);
        return abs($pa - $pb) < 0.000001 ? null : ($pa > $pb ? $a : $b);
    }
    $distances = triviaMazeDistances($duel['maze'], $duel['maze']['goal']);
    $da = $distances[$duel['mazePositions'][$a]];
    $db = $distances[$duel['mazePositions'][$b]];
    return $da === $db ? null : ($da < $db ? $a : $b);
}

function triviaMazePath(array $maze, int $from, int $to): array
{
    $distances = triviaMazeDistances($maze, $to);
    $path = [$from];
    while ($from !== $to) {
        foreach (['up','right','down','left'] as $direction) {
            $next = triviaMazeStep($maze, $from, $direction);
            if ($distances[$next] >= 0 && $distances[$next] < $distances[$from]) {
                $path[] = $from = $next;
                continue 2;
            }
        }
        throw new RuntimeException('No hay salida en el laberinto.');
    }
    return $path;
}

function triviaMazeWall(array &$maze, int $a, int $b, bool $closed): void
{
    [$wall,$opposite] = match ($b - $a) {
        1 => [2,8], -1 => [8,2], $maze['size'] => [4,1], default => [1,4],
    };
    if ($closed) { $maze['walls'][$a] |= $wall; $maze['walls'][$b] |= $opposite; }
    else { $maze['walls'][$a] &= ~$wall; $maze['walls'][$b] &= ~$opposite; }
}

function triviaMazeSetup(array &$duel, array $maze): void
{
    $path = triviaMazePath($maze, $maze['start'], $maze['goal']);
    $cells = [];
    foreach ([.32,.65] as $fraction) {
        $offset = count($path) >= 12 ? random_int(-1,1) : 0;
        $index = max(1, min(count($path)-2, (int) round((count($path)-1)*$fraction) + $offset));
        $cells[] = $path[$index];
    }
    $maze['sabotageCells'] = array_values(array_unique($cells));
    $duel['maze'] = $maze;
    $duel['mazeMaps'] = array_fill_keys($duel['teams'], $maze);
    $duel['mazePositions'] = array_fill_keys($duel['teams'], $maze['start']);
    $duel['mazeUsed'] = array_fill_keys($duel['teams'], []);
    $duel['mazeAnchors'] = array_fill_keys($duel['teams'], ['base'=>0.0,'distance'=>count($path)-1]);
    $duel['mazeEvents'] = [];
}

function triviaMazeProgress(array $duel, string $team): float
{
    $maze = $duel['mazeMaps'][$team];
    $distance = triviaMazeDistances($maze, $maze['goal'])[$duel['mazePositions'][$team]];
    $anchor = $duel['mazeAnchors'][$team];
    return max(0, min(1, $anchor['base'] + (1-$anchor['base']) * (1-$distance/max(1,$anchor['distance']))));
}

function triviaMazeSabotage(array $maze, int $position): array
{
    $path = triviaMazePath($maze,$position,$maze['goal']);
    // Remove one route edge, then reconnect both components through a different wall.
    // The resulting maze stays connected and retains a single valid route.
    for ($i=0;$i<count($path)-1;$i++) {
        [$a,$b] = [$path[$i],$path[$i+1]];
        $changed = $maze;
        triviaMazeWall($changed,$a,$b,true);
        $component = triviaMazeDistances($changed,$position);
        if (!in_array(-1,$component,true)) {
            $changed['id']=bin2hex(random_bytes(8));
            return $changed;
        }
        $bridges = [];
        foreach ($component as $cell=>$distance) {
            if ($distance < 0) continue;
            foreach ([1,$maze['size']] as $offset) {
                $next = $cell+$offset;
                if ($next >= count($component) || ($offset===1 && $cell%$maze['size']===$maze['size']-1)) continue;
                if ($component[$next] === -1 && !in_array([$cell,$next],[[$a,$b],[$b,$a]],true)) $bridges[]=[$cell,$next];
            }
            foreach ([-1,-$maze['size']] as $offset) {
                $next=$cell+$offset;
                if ($next<0 || ($offset===-1 && $cell%$maze['size']===0)) continue;
                if ($component[$next]===-1 && !in_array([$cell,$next],[[$a,$b],[$b,$a]],true)) $bridges[]=[$cell,$next];
            }
        }
        shuffle($bridges);
        foreach ($bridges as [$c,$d]) {
            $candidate=$changed;
            triviaMazeWall($candidate,$c,$d,false);
            $newDistance=triviaMazeDistances($candidate,$maze['goal'])[$position];
            if ($newDistance < count($path)-1) continue;
            $candidate['id']=bin2hex(random_bytes(8));
            return $candidate;
        }
    }
    return $maze;
}

function triviaMazeMove(array &$duel, string $team, string $direction, int $now): bool
{
    // Older rooms keep working without sabotage.
    $maze = $duel['mazeMaps'][$team] ?? $duel['maze'];
    $from = $duel['mazePositions'][$team];
    $next = triviaMazeStep($maze,$from,$direction);
    if ($next===$from) return false;
    $duel['mazePositions'][$team]=$next;
    if (!isset($duel['mazeMaps']) || !in_array($next,$maze['sabotageCells'] ?? [],true) || in_array($next,$duel['mazeUsed'][$team],true)) return true;
    $duel['mazeUsed'][$team][]=$next;
    $rival=$duel['teams'][0]===$team ? $duel['teams'][1] : $duel['teams'][0];
    $progress=triviaMazeProgress($duel,$rival);
    $oldId=$duel['mazeMaps'][$rival]['id'];
    $changed=triviaMazeSabotage($duel['mazeMaps'][$rival],$duel['mazePositions'][$rival]);
    $duel['mazeMaps'][$rival]=$changed;
    $duel['mazeAnchors'][$rival]=['base'=>$progress,'distance'=>triviaMazeDistances($changed,$changed['goal'])[$duel['mazePositions'][$rival]]];
    $duel['mazeEvents'][]=['id'=>count($duel['mazeEvents'])+1,'actor'=>array_search($team,$duel['teams'],true),'target'=>array_search($rival,$duel['teams'],true),'at'=>$now,'changed'=>$changed['id']!==$oldId];
    return true;
}

function triviaStartRoomGame(array $room, int $now): array
{
    $game=triviaNewGame($room,$now);
    if (empty($room['practiceMaze'])) return $game;
    $game['practiceMaze']=true;
    $game['runnerMode']=$room['practiceRunnerMode'] ?? 'race';
    $game['lastDuelType']=($room['practiceDuel'] ?? 'maze')==='runner'?'maze':'rope';
    $game['movement']=['from'=>0];
    triviaOpenDuel($game,$game['order'][0],$now);
    return $game;
}
