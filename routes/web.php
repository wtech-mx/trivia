<?php

use Illuminate\Support\Facades\Route;

Route::get('/', static fn () => response()->file(public_path('vista.html')));

require __DIR__.'/rooms.php';
require __DIR__.'/laboratorio.php';
require __DIR__.'/editor.php';
