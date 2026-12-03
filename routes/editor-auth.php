<?php

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

function triviaEditorAuthResponse(Request $request, string $message, int $status, array $headers = []): never
{
    $headers += ['Cache-Control' => 'no-store, private', 'X-Robots-Tag' => 'noindex, nofollow'];
    $response = $request->expectsJson()
        ? response()->json(['message' => $message], $status, $headers)
        : response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banco de preguntas · Trivia Rift</title><body style="margin:0;background:#100e18;color:#f7f3ff;font:18px system-ui;min-height:100vh;display:grid;place-items:center"><main style="max-width:620px;padding:30px"><h1 style="color:#d5ff71">Banco de preguntas</h1><p>'.htmlspecialchars($message, ENT_QUOTES, 'UTF-8').'</p><a style="color:#d5ff71" href="./">Volver al juego</a></main></body></html>', $status, $headers + ['Content-Type' => 'text/html; charset=UTF-8']);
    throw new HttpResponseException($response);
}

function triviaEditorAuthorize(Request $request): void
{
    $local = in_array($request->server('REMOTE_ADDR'), ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true)
        && in_array($request->getHost(), ['localhost', '127.0.0.1', '[::1]', '::1'], true);
    if (!$local) {
        if (!$request->isSecure()) triviaEditorAuthResponse($request, 'Abre el banco usando HTTPS para iniciar sesión.', 403);
        $username = (string) config('trivia.editor_username', 'admin');
        $hash = (string) config('trivia.editor_password_hash', '');
        if ($hash === '') {
            triviaEditorAuthResponse($request, 'Falta activar el acceso del administrador. Configura TRIVIA_EDITOR_USERNAME y TRIVIA_EDITOR_PASSWORD_HASH en el archivo .env del juego. También puedes ejecutar php artisan trivia:editor-password desde la terminal del servidor.', 503);
        }
        $key = 'trivia-editor-login:'.hash('sha256', $request->ip());
        if (RateLimiter::tooManyAttempts($key, 10)) {
            triviaEditorAuthResponse($request, 'Demasiados intentos. Espera unos minutos y vuelve a entrar.', 429, ['Retry-After' => (string) RateLimiter::availableIn($key)]);
        }
        $validPassword = password_verify((string) $request->getPassword(), $hash);
        if (!hash_equals($username, (string) $request->getUser()) || !$validPassword) {
            if ($request->getUser() !== null || $request->getPassword() !== null) RateLimiter::hit($key, 600);
            triviaEditorAuthResponse($request, 'Introduce el usuario y la contraseña del banco de preguntas.', 401, ['WWW-Authenticate' => 'Basic realm="Trivia Rift - Banco", charset="UTF-8"']);
        }
        RateLimiter::clear($key);
    }
    abort_unless($request->isMethodSafe() || $request->header('X-Trivia-Editor') === '1', 403);
}
