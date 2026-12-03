<?php
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error) { fwrite(STDERR, $error."\n"); exit(1); });
$checks = 0;
$ip = '203.0.113.57';
$rateKey = 'trivia-editor-login:'.hash('sha256', $ip);
function accessCheck(bool $condition, string $message): void {
    global $checks;
    if (!$condition) throw new RuntimeException($message);
    $checks++;
}
function accessRequest(string $method, string $path, int $expected, ?array $auth = null, array $data = [], bool $editorHeader = true, string $base = 'https://juega.forjalab.com.mx', string $ip = '203.0.113.57') {
    global $app;
    $server = ['REMOTE_ADDR' => $ip, 'HTTP_ACCEPT' => 'application/json'];
    if ($editorHeader) $server['HTTP_X_TRIVIA_EDITOR'] = '1';
    if ($auth) $server['HTTP_AUTHORIZATION'] = 'Basic '.base64_encode($auth[0].':'.$auth[1]);
    $request = Request::create($base.$path, $method, $data, [], [], $server);
    $response = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($request);
    accessCheck($response->getStatusCode() === $expected, "$method $path expected $expected, got ".$response->getStatusCode().' '.substr($response->getContent(), 0, 200));
    return $response;
}
RateLimiter::clear($rateKey);
$count = DB::table('trivia_questions')->count();
DB::beginTransaction();
try {
    config(['trivia.storage' => 'mysql', 'trivia.editor_username' => 'editor', 'trivia.editor_password_hash' => '']);
    accessRequest('GET', '/banco', 503);
    accessRequest('GET', '/banco/datos', 503);
    config(['trivia.editor_password_hash' => password_hash('TEST-password-12345', PASSWORD_BCRYPT, ['cost' => 4])]);
    $challenge = accessRequest('GET', '/banco', 401);
    accessCheck(str_contains($challenge->headers->get('WWW-Authenticate'), 'Basic realm='), 'Browser login challenge');
    accessCheck(str_contains($challenge->headers->get('Cache-Control'), 'no-store'), 'Private login response');
    accessRequest('GET', '/banco/datos', 401);
    accessRequest('POST', '/banco/preguntas', 401);
    accessRequest('POST', '/banco/importar', 401);
    accessRequest('DELETE', '/banco/preguntas/'.str_repeat('0', 24), 401);
    accessRequest('GET', '/banco', 401, ['editor', 'wrong']);
    accessRequest('GET', '/banco', 401, ['wrong', 'TEST-password-12345']);
    $auth = ['editor', 'TEST-password-12345'];
    accessRequest('GET', '/banco', 200, $auth);
    $response = accessRequest('GET', '/banco/datos', 200, $auth);
    $data = json_decode($response->getContent(), true);
    accessCheck(count($data['questions']) > 1000, 'Remote editor reads SQL question bank');
    accessCheck(!str_contains($response->getContent(), 'password_hash'), 'No configuration secret in response');
    accessRequest('POST', '/banco/preguntas', 403, $auth, [], false);
    accessRequest('GET', '/banco', 403, $auth, [], true, 'http://juega.forjalab.com.mx');
    // Local access still works, but a forged localhost Host from a remote address does not bypass auth.
    accessRequest('GET', '/banco/datos', 200, null, [], true, 'http://localhost', '127.0.0.1');
    accessRequest('GET', '/banco/datos', 401, null, [], true, 'https://localhost');
    $question = ['category' => 'Química', 'difficulty' => 'Medio', 'prompt' => 'Prueba de editor remoto', 'options' => ['A', 'B', 'C', 'D'], 'correct' => 1, 'type' => 'text'];
    $created = json_decode(accessRequest('POST', '/banco/preguntas', 201, $auth, $question)->getContent(), true);
    accessCheck(DB::table('trivia_questions')->where('id', $created['id'])->exists(), 'Remote create persists in MySQL');
    $question['prompt'] = 'Pregunta remota editada';
    accessRequest('POST', '/banco/preguntas/'.$created['id'], 200, $auth, $question);
    accessCheck(DB::table('trivia_questions')->where('id', $created['id'])->value('prompt') === $question['prompt'], 'Remote editing persists');
    accessRequest('DELETE', '/banco/preguntas/'.$created['id'], 204, $auth);
    accessCheck(!DB::table('trivia_questions')->where('id', $created['id'])->exists(), 'Remote delete persists');
    // Native HTTP authentication remains compatible with Bearer-authenticated game endpoints.
    accessRequest('GET', '/ranking', 200);
    RateLimiter::clear($rateKey);
    for ($i = 0; $i < 10; $i++) accessRequest('GET', '/banco', 401, ['editor', 'wrong']);
    $limited = accessRequest('GET', '/banco', 429, $auth);
    accessCheck((int) $limited->headers->get('Retry-After') > 0, 'Brute-force cooldown');
    echo "PASS: $checks remote editor access checks.\n";
} finally {
    while (DB::transactionLevel() > 0) DB::rollBack();
    RateLimiter::clear($rateKey);
}
accessCheck(DB::table('trivia_questions')->count() === $count, 'Temporary questions rolled back');
echo "All test questions rolled back.\n";
