<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

require_once __DIR__.'/legacy-import.php';

Artisan::command('trivia:import-legacy {--path= : Carpeta storage/app de la copia anterior} {--dry-run : Solo revisar, sin escribir}', function () {
    $path = $this->option('path') ?: storage_path('app');
    $snapshot = triviaLegacySnapshot($path);
    $this->info('Origen: '.$path);
    $this->table(['Preguntas totales', 'Banco personalizado', 'Salas', 'Rotaciones'], [[
        count($snapshot['questions']), count(array_filter($snapshot['questions'], static fn ($q) => $q['source'] === 'custom')),
        count($snapshot['rooms']), count($snapshot['rotations']),
    ]]);
    if ($this->option('dry-run')) {
        $this->info('Revisión terminada. No se modificaron archivos ni MySQL.');
        return;
    }
    $result = triviaImportLegacy($snapshot);
    $this->info('Importación completada: '.json_encode($result, JSON_UNESCAPED_UNICODE));
    $this->info('Los registros existentes se conservaron. Los archivos originales no se modificaron.');
})->purpose('Importar todas las preguntas, salas y victorias anteriores a MySQL, sin sobrescribir datos existentes.');

Artisan::command('trivia:database-status', function () {
    DB::connection()->getPdo();
    $this->info('Conexión MySQL correcta. Almacenamiento del juego: '.config('trivia.storage'));
    foreach (['trivia_questions', 'trivia_rooms', 'trivia_wins', 'trivia_state'] as $table) {
        $this->line($table.': '.DB::table($table)->count());
    }
})->purpose('Comprobar conexión y conteos sin mostrar contraseñas.');

Artisan::command('trivia:export-sql {file : Ruta privada del archivo SQL para phpMyAdmin}', function () {
    $path = $this->argument('file');
    if (file_exists($path)) {
        $this->error('Ese archivo ya existe. Usa otro nombre para conservar el respaldo anterior.');
        return 1;
    }
    $tables = ['trivia_migrations', 'trivia_questions', 'trivia_rooms', 'trivia_wins', 'trivia_state'];
    $handle = fopen($path, 'x');
    if ($handle === false) throw new RuntimeException('No se pudo crear el SQL.');
    $write = static function (string $text) use ($handle) {
        if (fwrite($handle, $text) !== strlen($text)) throw new RuntimeException('No se pudo escribir el respaldo completo.');
    };
    try {
        $write("-- Trivia Rift: importar en una base exclusiva y vacía. Sin DROP ni CREATE DATABASE.\nSET NAMES utf8mb4;\nSET SESSION sql_mode='NO_AUTO_VALUE_ON_ZERO';\n");
        foreach ($tables as $table) {
            $definition = (array) DB::selectOne('SHOW CREATE TABLE `'.$table.'`');
            $sql = $definition['Create Table'];
            $write(preg_replace('/^CREATE TABLE /', 'CREATE TABLE IF NOT EXISTS ', $sql).";\n");
        }
        $write("START TRANSACTION;\n");
        DB::transaction(static function () use ($tables, $write) {
            $pdo = DB::connection()->getPdo();
            foreach ($tables as $table) {
                $order = match ($table) { 'trivia_rooms' => 'code', 'trivia_wins' => 'room_code', 'trivia_state' => 'key', default => 'id' };
                foreach (DB::table($table)->orderBy($order)->cursor() as $record) {
                    $row = (array) $record;
                    $columns = implode(',', array_map(static fn ($name) => '`'.$name.'`', array_keys($row)));
                    // MySQL quoting protects Unicode, quotes, backslashes and multiline question text.
                    $values = implode(',', array_map(static fn ($value) => $value === null ? 'NULL' : $pdo->quote((string) $value), array_values($row)));
                    $write('INSERT IGNORE INTO `'.$table.'` ('.$columns.') VALUES ('.$values.");\n");
                }
            }
        });
        $write("COMMIT;\n");
        fclose($handle);
        $this->info('SQL creado en '.$path.'. Incluye datos privados de partidas; no lo publiques ni lo subas a Git.');
    } catch (Throwable $error) {
        fclose($handle);
        @unlink($path);
        throw $error;
    }
})->purpose('Exportar estructura y datos para instalar en cPanel mediante phpMyAdmin.');
