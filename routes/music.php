<?php

function triviaLocalSongs(): array
{
    $catalog = storage_path('app/trivia-musica.json');
    if (!is_file($catalog)) {
        return [];
    }
    $contents = file_get_contents($catalog);
    $entries = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $contents ?: ''), true);
    if (!is_array($entries)) {
        return [];
    }

    $songs = [];
    foreach ($entries as $entry) {
        $file = $entry['archivo'] ?? null;
        $seconds = $entry['segundos'] ?? null;
        $options = $entry['opciones'] ?? null;
        if (!is_string($file) || !preg_match('/^[a-z0-9_-]+\.(mp3|wav|ogg|m4a)$/iD', $file)
            || !is_numeric($seconds) || $seconds < 1 || $seconds > 30
            || !is_array($options) || !array_is_list($options) || count($options) !== 4
            || !is_file(public_path('media/musica/'.$file))) {
            continue;
        }
        if (count(array_filter($options, static fn ($option) => is_string($option) && trim($option) !== '')) !== 4) {
            continue;
        }
        $options = array_map('trim', $options);
        if (count(array_unique(array_map('mb_strtolower', $options))) !== 4) {
            continue;
        }
        $songs[] = [
            '¿Qué canción acabas de escuchar?',
            ...$options,
            ['type' => 'audio', 'src' => 'media/musica/'.$file, 'duration' => (int) ceil($seconds * 1000) + 250],
        ];
    }

    return $songs;
}
