<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/laboratorio', static fn () => response()->file(public_path('laboratorio.html')));

Route::get('/laboratorio/duelo', static function (Request $request) {
    $data = $request->validate([
        'used' => 'sometimes|array|max:100',
        'used.*' => 'string|max:32',
    ]);
    $puzzles = triviaDuelPuzzles();
    $used = $data['used'] ?? [];
    $cycle = !array_diff(array_keys($puzzles), $used);
    $id = triviaPickDuel($puzzles, $cycle ? array_slice($used, -1) : $used);
    return response()->json([
        'id' => $id,
        'images' => $puzzles[$id]['images'],
        'total' => count($puzzles[$id]['spots']),
        'cycle' => $cycle,
    ])->header('Cache-Control', 'no-store');
});

Route::post('/laboratorio/duelo', static function (Request $request) {
    $data = $request->validate([
        'id' => 'required|string|max:32',
        'x' => 'required|numeric|between:0,1000',
        'y' => 'required|numeric|between:0,600',
    ]);
    $puzzle = triviaDuelPuzzles()[$data['id']] ?? null;
    abort_if($puzzle === null, 404);
    $index = triviaDuelHit($puzzle['spots'], (float) $data['x'], (float) $data['y']);
    $mark = null;
    if ($index !== null) {
        [$x, $y, $width, $height] = $puzzle['spots'][$index];
        $mark = [$x + $width / 2, $y + $height / 2];
    }
    return response()->json(['index' => $index, 'mark' => $mark]);
});

Route::get('/laboratorio/sopa', static fn () =>
    response()->json(triviaWordPuzzle() + ['seconds' => intdiv(TRIVIA_WORD_TIME, 1000)])->header('Cache-Control', 'no-store'));

Route::get('/laboratorio/rompecabezas', static fn () =>
    response()->json(triviaJigsaw() + ['seconds' => intdiv(TRIVIA_JIGSAW_TIME, 1000)])->header('Cache-Control', 'no-store'));

Route::get('/laboratorio/ahorcado', static function (Request $request) {
    $data = $request->validate(['used' => 'sometimes|array|max:32', 'used.*' => 'string|max:24']);
    $used = $data['used'] ?? [];
    $puzzle = triviaHangman($used);
    return response()->json($puzzle + [
        'seconds' => intdiv(TRIVIA_HANGMAN_TIME, 1000),
        'limit' => TRIVIA_HANGMAN_LIMIT,
        'cycle' => in_array($puzzle['key'], $used, true),
    ])->header('Cache-Control', 'no-store');
});

Route::get('/laboratorio/planeta', static fn () => response()->json([
    'seconds' => intdiv(TRIVIA_PLANET_TIME, 1000),
    'target' => TRIVIA_PLANET_TARGET,
]));

Route::get('/laboratorio/laberinto', static function (Request $request) {
    $data = $request->validate(['difficulty' => ['sometimes', 'required', \Illuminate\Validation\Rule::in(array_keys(TRIVIA_MAZE_LEVELS))]]);
    return response()->json(triviaMaze($data['difficulty'] ?? 'Medio') + ['seconds' => intdiv(TRIVIA_MAZE_TIME, 1000)])->header('Cache-Control', 'no-store');
});

Route::get('/laboratorio/carrera',static function(Request $request) {
    $data=$request->validate(['difficulty'=>['sometimes','required',\Illuminate\Validation\Rule::in(['Fácil','Medio','Difícil'])],'mode'=>'sometimes|required|in:race,rift']);
    return response()->json(['track'=>triviaRunnerTrack($data['difficulty'] ?? 'Medio',$data['mode'] ?? 'race'),'seconds'=>intdiv(($data['mode'] ?? 'race')==='rift'?TRIVIA_RUNNER_RIFT_TIME:TRIVIA_RUNNER_TIME,1000)])->header('Cache-Control','no-store');
});

Route::get('/laboratorio/simon',static function(Request $request) {
    $data=$request->validate(['difficulty'=>['sometimes','required',\Illuminate\Validation\Rule::in(['Fácil','Medio','Difícil'])]]);
    return response()->json(triviaSimonProfile($data['difficulty'] ?? 'Medio'))->header('Cache-Control','no-store');
});
