<?php

return [
    // Switch only after migrations and the legacy import have completed.
    'storage' => env('TRIVIA_STORAGE', 'files'),
    'editor_username' => env('TRIVIA_EDITOR_USERNAME', 'admin'),
    'editor_password_hash' => env('TRIVIA_EDITOR_PASSWORD_HASH', ''),
];
