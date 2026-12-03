<?php

const TRIVIA_JIGSAW_SIZE = 3;
const TRIVIA_JIGSAW_TIME = 45000;

function triviaJigsaw(): array
{
    $puzzles = triviaDuelPuzzles();
    $image = $puzzles[array_rand($puzzles)]['images'][0];
    do {
        $pieces = range(0, TRIVIA_JIGSAW_SIZE ** 2 - 1);
        shuffle($pieces);
    } while (count(triviaJigsawCorrect($pieces)) > 2);

    return ['id' => bin2hex(random_bytes(8)), 'image' => $image, 'size' => TRIVIA_JIGSAW_SIZE, 'pieces' => $pieces];
}

function triviaJigsawCorrect(array $pieces): array
{
    return array_keys(array_filter($pieces, static fn (int $piece, int $slot): bool => $piece === $slot, ARRAY_FILTER_USE_BOTH));
}
