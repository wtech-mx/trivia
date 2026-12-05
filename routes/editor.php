<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

require_once __DIR__.'/editor-auth.php';

function triviaEditorOnly(Request $request): void
{
    triviaEditorAuthorize($request);
}

function triviaCatalogFile(): string
{
    return storage_path('app/trivia-editor/questions.php');
}

function triviaReadCatalog(): array
{
    if (triviaDatabaseEnabled()) return triviaDbCatalog();
    $file = triviaCatalogFile();
    if (!is_file($file)) {
        return [];
    }
    $contents = file_get_contents($file);
    return json_decode(explode("\n", $contents, 2)[1], true, 512, JSON_THROW_ON_ERROR);
}

function triviaCatalogSnapshot(): array
{
    if (triviaDatabaseEnabled()) return triviaDbCatalog();
    $file = triviaCatalogFile();
    if (!is_file($file)) {
        return [];
    }
    $lock = fopen($file.'.lock', 'r');
    if ($lock === false) {
        throw new RuntimeException('No se pudo abrir el banco.');
    }
    try {
        if (!flock($lock, LOCK_SH)) {
            throw new RuntimeException('No se pudo leer el banco.');
        }
        return triviaReadCatalog();
    } finally {
        fclose($lock);
    }
}

function triviaEditCatalog(callable $operation)
{
    if (triviaDatabaseEnabled()) {
        return \Illuminate\Support\Facades\DB::transaction(static function () use ($operation) {
            triviaDbLock('catalog');
            return $operation(triviaDbCatalog(), triviaCatalogFile());
        });
    }
    $file = triviaCatalogFile();
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No se pudo crear el directorio del banco.');
    }
    $lock = fopen($file.'.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('No se pudo abrir el bloqueo del banco.');
    }
    try {
        if (!flock($lock, LOCK_EX)) {
            throw new RuntimeException('No se pudo bloquear el banco.');
        }
        return $operation(triviaReadCatalog(), $file);
    } finally {
        fclose($lock);
    }
}

function triviaCustomPool(string $category, string $difficulty = 'Todos'): array
{
    $pool = [];
    foreach (triviaCatalogSnapshot() as $id => $question) {
        if (isset($question['media']) && empty($question['media']['src'])) continue;
        if ($question['category'] !== $category || ($difficulty !== 'Todos' && ($question['difficulty'] ?? 'Medio') !== $difficulty)) {
            continue;
        }
        $order = [$question['correct'], ...array_diff([0, 1, 2, 3], [$question['correct']])];
        $entry = [
            $question['prompt'],
            ...array_map(static fn (int $index) => $question['options'][$index], $order),
            $question['media'],
            array_map(static fn (int $index) => $question['optionImages'][$index] ?? null, $order),
        ];
        $pool['custom-'.$id] = $entry;
    }
    return $pool;
}

function triviaMediaSeconds(string $value): ?float
{
    if (!preg_match('/^(?:(\d{1,4}):([0-5]?\d(?:\.\d{1,3})?)|(\d{1,6}(?:\.\d{1,3})?))$/D', trim($value), $parts, PREG_UNMATCHED_AS_NULL)) {
        return null;
    }
    return $parts[3] !== null ? (float) $parts[3] : (float) $parts[1] * 60 + (float) $parts[2];
}

function triviaStoreEditorAsset(\Illuminate\Http\UploadedFile $upload, string $type): string
{
    require_once __DIR__.'/media-format.php';
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname());
    $ext = triviaEditorMediaExtension($upload->getPathname(), $type, $mime);
    $message = match ($type) {
        'image' => 'Usa una imagen JPG, PNG o WebP.',
        'audio' => 'No se reconoció una pista de solo audio compatible (formato detectado: '.$mime.'). Usa MP3, M4A, AAC, WAV, OGG/Opus, WebM o una grabación 3GP de solo audio. La extensión puede diferir del contenedor real; si contiene video, exporta solo el audio.',
        default => 'Usa un video MP4 o WebM.',
    };
    abort_if($ext === null, 422, $message);
    $asset = 'media/editor/'.bin2hex(random_bytes(16)).'.'.$ext;
    $dir = public_path('media/editor');
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No se pudo crear la carpeta de archivos del banco.');
    }
    if (!@copy($upload->getPathname(), public_path($asset))) {
        @unlink(public_path($asset));
        throw new RuntimeException('No se pudo guardar el archivo.');
    }
    return $asset;
}

function triviaSaveQuestion(Request $request, ?string $id = null)
{
    triviaEditorOnly($request);
    $data = $request->validate([
        'category' => ['required', \Illuminate\Validation\Rule::in(TRIVIA_CATEGORIES)],
        'difficulty' => ['sometimes', 'required', \Illuminate\Validation\Rule::in(TRIVIA_LEVELS)],
        'prompt' => 'required|string|max:250',
        'options' => 'required|array|list|size:4',
        'options.*' => 'nullable|string|max:125',
        'optionImages' => 'nullable|array:0,1,2,3',
        'optionImages.*' => 'nullable|file|max:10240',
        'removeImages' => 'nullable|array:0,1,2,3',
        'removeImages.*' => 'in:1',
        'correct' => 'required|integer|between:0,3',
        'type' => 'required|in:text,image,audio,video',
        'seconds' => 'required_if:type,image,video|nullable|numeric|between:2,30',
        'start' => 'required_if:type,audio|nullable|string|max:12',
        'end' => 'required_if:type,audio|nullable|string|max:12',
        'asset' => 'nullable|file|max:15360',
    ]);
    $data['difficulty'] ??= 'Medio';
    abort_if($data['category'] === '+18' && $data['difficulty'] === 'Fácil', 422, 'Usa Medio o Difícil para +18.');

    $offset = null;
    if ($data['type'] === 'audio') {
        $start = triviaMediaSeconds($data['start']);
        $end = triviaMediaSeconds($data['end']);
        $duration = $start !== null && $end !== null ? (int) round(($end - $start) * 1000) : 0;
        abort_if($duration < 1000 || $duration > 30000, 422,
            'Usa tiempos como 1:20 y 1:25. El fragmento debe durar entre 1 y 30 segundos.');
        $offset = (int) round($start * 1000);
    } else {
        $duration = (int) round(($data['seconds'] ?? 0) * 1000);
    }

    return triviaEditCatalog(static function (array $catalog, string $file) use ($request, $id, $data, $offset, $duration) {
        abort_if($id !== null && !isset($catalog[$id]), 404, 'Esa pregunta ya no existe.');
        $previous = $catalog[$id] ?? [];
        $options = array_map(static fn ($value): string => trim($value ?? ''), $data['options']);
        $labels = array_filter($options, static fn (string $value): bool => $value !== '');
        abort_unless(count(array_unique(array_map('mb_strtolower', $labels))) === count($labels), 422, 'Los textos de las opciones deben ser distintos.');
        $newAssets = [];
        try {
            $images = [];
            foreach ($options as $index => $label) {
                $image = isset($data['removeImages'][$index]) ? null : ($previous['optionImages'][$index] ?? null);
                if ($upload = $request->file('optionImages.'.$index)) {
                    $newAssets[] = $image = triviaStoreEditorAsset($upload, 'image');
                }
                abort_if($label === '' && $image === null, 422, 'Cada opción necesita texto o una imagen.');
                $images[] = $image;
            }
            $media = null;
            if ($data['type'] !== 'text') {
                $priorMedia = $previous['media'] ?? null;
                if ($upload = $request->file('asset')) {
                    $newAssets[] = $source = triviaStoreEditorAsset($upload, $data['type']);
                } else {
                    abort_unless($priorMedia !== null && $priorMedia['type'] === $data['type'] && !empty($priorMedia['src']), 422, 'Adjunta un archivo para esta pista.');
                    $source = $priorMedia['src'];
                }
                $media = ['type' => $data['type'], 'src' => $source, 'duration' => $duration];
                if ($data['type'] === 'image' && !empty($priorMedia['withQuestion'])) {
                    $media['withQuestion'] = true;
                }
                if ($offset !== null) {
                    $media['offset'] = $offset;
                }
            }
            $key = $id ?? bin2hex(random_bytes(12));
            $catalog[$key] = [
                'id' => $key, 'category' => $data['category'], 'difficulty' => $data['difficulty'], 'prompt' => $data['prompt'],
                'options' => $options, 'optionImages' => $images, 'correct' => (int) $data['correct'], 'media' => $media,
                'importId' => $previous['importId'] ?? '', 'reference' => $previous['reference'] ?? '',
            ];
            triviaWriteRoom($file, $catalog);
        } catch (Throwable $error) {
            foreach ($newAssets as $asset) {
                @unlink(public_path($asset));
            }
            throw $error;
        }
        return response()->json(triviaEditorQuestionView($catalog[$key]), $id === null ? 201 : 200);
    });
}

function triviaEditorMediaStatus(array $question): ?string
{
    if (!in_array($question['media']['type'] ?? null, ['audio', 'video', 'image'], true)) return null;
    $source = $question['media']['src'] ?? '';
    if (!is_string($source) || trim($source) === '') return 'missing';
    if (preg_match('~^https?://~i', $source)) return 'external';
    $root = realpath(public_path());
    $file = realpath(public_path($source));
    if ($root === false || $file === false || !is_file($file)) return 'missing';
    $root = str_replace('\\', '/', $root).'/';
    $file = str_replace('\\', '/', $file);
    return str_starts_with($file, $root) ? 'available' : 'missing';
}

function triviaEditorQuestionView(array $question): array
{
    $state = triviaEditorMediaStatus($question);
    if ($state !== null) $question['mediaStatus'] = $state;
    return $question;
}

Route::get('/banco', static function (Request $request) {
    triviaEditorOnly($request);
    return response(file_get_contents(base_path('resources/banco.html')))
        ->header('Content-Type', 'text/html; charset=UTF-8')
        ->header('Cache-Control', 'no-store, private')
        ->header('X-Robots-Tag', 'noindex, nofollow');
});

Route::get('/banco/datos', static function (Request $request) {
    triviaEditorOnly($request);
    $base = require __DIR__.'/questions.php';
    $starter = require __DIR__.'/preguntas-niveles.php';
    $counts = array_map(static fn (string $category): int => count($base[$category])
        + count($starter['Fácil'][$category] ?? []) + count($starter['Difícil'][$category] ?? []),
        array_combine(TRIVIA_CATEGORIES, TRIVIA_CATEGORIES));
    if (triviaDatabaseEnabled()) $counts = triviaDbBaseCounts();
    return response()->json([
        'categories' => TRIVIA_CATEGORIES,
        'levels' => TRIVIA_LEVELS,
        'questions' => array_values(array_map('triviaEditorQuestionView', triviaCatalogSnapshot())),
        'baseCounts' => $counts,
    ])->header('Cache-Control', 'no-store, private');
});

Route::post('/banco/preguntas', static fn (Request $request) => triviaSaveQuestion($request));

Route::post('/banco/preguntas/{id}', static fn (Request $request, string $id) => triviaSaveQuestion($request, $id))
    ->where('id', '[a-f0-9]{24}');

Route::delete('/banco/preguntas/{id}', static function (Request $request, string $id) {
    triviaEditorOnly($request);
    return triviaEditCatalog(static function (array $catalog, string $file) use ($id) {
        abort_unless(isset($catalog[$id]), 404, 'Esa pregunta ya no existe.');
        unset($catalog[$id]);
        triviaWriteRoom($file, $catalog);
        return response()->noContent();
    });
})->where('id', '[a-f0-9]{24}');

require __DIR__.'/import.php';

