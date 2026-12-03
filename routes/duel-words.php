<?php

const TRIVIA_WORD_SIZE = 10;
const TRIVIA_WORD_TIME = 45000;

function triviaWordLine(int $from, int $to): array
{
    $size = TRIVIA_WORD_SIZE;
    $column = $from % $size;
    $row = intdiv($from, $size);
    $dx = $to % $size - $column;
    $dy = intdiv($to, $size) - $row;
    if ($dx !== 0 && $dy !== 0 && abs($dx) !== abs($dy)) {
        return [];
    }
    $step = ($dy <=> 0) * $size + ($dx <=> 0);
    return array_map(static fn (int $i): int => $from + $i * $step, range(0, max(abs($dx), abs($dy))));
}

function triviaWordPuzzle(): array
{
    $groups = [
        ['TACO', 'ELOTE', 'SALSA', 'LIMON', 'CHURRO', 'TAMAL', 'NOPAL', 'TOSTADA'],
        ['TIGRE', 'PANDA', 'CONEJO', 'BUHO', 'ZORRO', 'PUMA', 'JAGUAR', 'BALLENA'],
        ['LUNA', 'MARTE', 'COMETA', 'COHETE', 'ORBITA', 'NEBULA', 'SATURNO', 'GALAXIA'],
        ['PIANO', 'TAMBOR', 'FLAUTA', 'GUITARRA', 'ARPA', 'RITMO', 'CANTO', 'VIOLIN'],
        ['PLAYA', 'BOSQUE', 'VOLCAN', 'LAGUNA', 'CERRO', 'ISLA', 'CASCADA', 'SELVA'],
        ['DADOS', 'FICHA', 'TABLERO', 'RETO', 'TURNO', 'PREMIO', 'EQUIPO', 'PUNTOS'],
    ];
    $pool = $groups[array_rand($groups)];
    shuffle($pool);
    $words = array_slice($pool, 0, 5);
    $size = TRIVIA_WORD_SIZE;
    $letters = array_fill(0, $size * $size, '');
    foreach ($words as $word) {
        $placements = [];
        $length = strlen($word);
        for ($start = 0; $start < count($letters); $start++) {
            foreach ([-1, 0, 1] as $dy) {
                foreach ([-1, 0, 1] as $dx) {
                    $col = $start % $size + $dx * ($length - 1);
                    $row = intdiv($start, $size) + $dy * ($length - 1);
                    if (($dx === 0 && $dy === 0) || min($col, $row) < 0 || max($col, $row) >= $size) {
                        continue;
                    }
                    $line = triviaWordLine($start, $row * $size + $col);
                    foreach ($line as $i => $cell) {
                        if ($letters[$cell] !== '' && $letters[$cell] !== $word[$i]) {
                            continue 2;
                        }
                    }
                    $placements[] = $line;
                }
            }
        }
        if (!$placements) {
            return triviaWordPuzzle();
        }
        foreach ($placements[array_rand($placements)] as $i => $cell) {
            $letters[$cell] = $word[$i];
        }
    }
    $alphabet = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
    $alphabet = preg_split('//u', $alphabet, -1, PREG_SPLIT_NO_EMPTY);
    foreach ($letters as &$letter) {
        if ($letter === '') {
            $letter = $alphabet[array_rand($alphabet)];
        }
    }
    return ['id' => bin2hex(random_bytes(8)), 'size' => $size, 'letters' => $letters, 'words' => $words];
}
