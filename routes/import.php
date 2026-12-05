<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

const TRIVIA_IMPORT_HEADERS = ['categoria', 'dificultad', 'pregunta', 'opcion_a', 'opcion_b', 'opcion_c', 'opcion_d', 'correcta'];
const TRIVIA_IMPORT_IMAGES = ['imagen_pista', 'imagen_a', 'imagen_b', 'imagen_c', 'imagen_d'];

function triviaImportXml(ZipArchive $zip, string $file, bool $optional = false): ?SimpleXMLElement
{
    $entry = $zip->statName($file);
    if ($optional && $entry === false) {
        return null;
    }
    abort_if($entry === false || $entry['size'] > 18000000, 422, 'La hoja Excel está incompleta o supera el tamaño admitido.');
    $xml = @simplexml_load_string($zip->getFromName($file), SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
    abort_if($xml === false, 422, 'No se pudo leer una sección del Excel.');
    return $xml;
}

function triviaReadImportRows(string $path, string $extension): iterable
{
    if ($extension === 'csv') {
        $file = fopen($path, 'rb');
        try {
            $first = fgets($file);
            abort_if($first === false, 422, 'El archivo está vacío.');
            $separator = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
            rewind($file);
            $index = 0;
            while (($cells = fgetcsv($file, null, $separator, '"', '')) !== false) {
                yield ++$index => $cells;
            }
        } finally {
            fclose($file);
        }
        return;
    }

    $zip = new ZipArchive();
    abort_unless($zip->open($path) === true, 422, 'El archivo no es un Excel .xlsx válido.');
    try {
        $workbook = triviaImportXml($zip, 'xl/workbook.xml');
        $relationships = triviaImportXml($zip, 'xl/_rels/workbook.xml.rels');
        $sheets = $workbook->xpath('//*[local-name()="sheets"]/*[local-name()="sheet"]');
        abort_if(!$sheets, 422, 'El Excel no tiene hojas.');
        $attributes = $sheets[0]->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships');
        $relationshipId = (string) ($attributes['id'] ?? '');
        $sheetPath = '';
        foreach ($relationships->xpath('//*[local-name()="Relationship"]') as $relationship) {
            if ((string) $relationship['Id'] === $relationshipId) {
                $target = (string) $relationship['Target'];
                $sheetPath = str_starts_with($target, '/') ? ltrim($target, '/') : 'xl/'.$target;
                break;
            }
        }
        abort_unless(preg_match('~^xl/worksheets/[^/]+\.xml$~D', $sheetPath), 422, 'No se encontró la primera hoja del Excel.');
        $shared = triviaImportXml($zip, 'xl/sharedStrings.xml', true);
        $strings = [];
        if ($shared !== null) {
            foreach ($shared->xpath('/*[local-name()="sst"]/*[local-name()="si"]') as $item) {
                $strings[] = implode('', array_map('strval', $item->xpath('.//*[local-name()="t"]')));
            }
        }
        $sheet = triviaImportXml($zip, $sheetPath);
        foreach ($sheet->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') as $row) {
            $cells = [];
            foreach ($row->xpath('./*[local-name()="c"]') as $cell) {
                if (!preg_match('/^([A-Z]{1,3})\d+$/D', (string) $cell['r'], $match)) {
                    continue;
                }
                $column = 0;
                foreach (str_split($match[1]) as $letter) {
                    $column = $column * 26 + ord($letter) - 64;
                }
                $value = (string) (($cell->xpath('./*[local-name()="v"]'))[0] ?? '');
                $cells[$column - 1] = match ((string) $cell['t']) {
                    's' => $strings[(int) $value] ?? '',
                    'inlineStr' => implode('', array_map('strval', $cell->xpath('./*[local-name()="is"]//*[local-name()="t"]'))),
                    default => $value,
                };
            }
            yield (int) $row['r'] => $cells;
        }
    } finally {
        $zip->close();
    }
}

function triviaImportKey(string $text): string
{
    return mb_strtolower(preg_replace('/\s+/u', ' ', trim($text)) ?? '');
}

function triviaImportMatch(string $text, array $values): ?string
{
    $key = strtr(triviaImportKey($text), ['á'=>'a', 'é'=>'e', 'í'=>'i', 'ó'=>'o', 'ú'=>'u']);
    foreach ($values as $value) {
        if (strtr(triviaImportKey($value), ['á'=>'a', 'é'=>'e', 'í'=>'i', 'ó'=>'o', 'ú'=>'u']) === $key) {
            return $value;
        }
    }
    return null;
}

function triviaValidateImport(iterable $rows): array
{
    $columns = null;
    $questions = [];
    $errors = [];
    $count = 0;
    foreach ($rows as $rowNumber => $cells) {
        $cells = array_map(static fn ($value) => trim((string) $value), $cells);
        if (!array_filter($cells, static fn ($value) => $value !== '')) {
            continue;
        }
        if ($columns === null) {
            $headers = array_map(static fn ($value) => triviaImportKey(preg_replace('/^\xEF\xBB\xBF/', '', $value)), $cells);
            $columns = array_flip($headers);
            abort_if(array_diff(TRIVIA_IMPORT_HEADERS, $headers), 422, 'Faltan encabezados. Descarga la plantilla y conserva la primera fila.');
            continue;
        }
        abort_if(++$count > 6000, 422, 'El archivo admite hasta 6,000 preguntas.');
        $get = static fn (string $key) => isset($columns[$key]) ? ($cells[$columns[$key]] ?? '') : '';
        $category = triviaImportMatch($get('categoria'), TRIVIA_CATEGORIES);
        $level = triviaImportMatch($get('dificultad'), TRIVIA_LEVELS);
        $prompt = $get('pregunta');
        $labels = array_map($get, ['opcion_a', 'opcion_b', 'opcion_c', 'opcion_d']);
        $pictures = array_map($get, array_slice(TRIVIA_IMPORT_IMAGES, 1));
        $clue = $get('imagen_pista');
        $type = triviaImportMatch($get('tipo_pista'), ['texto', 'imagen', 'audio', 'video']);
        if ($get('tipo_pista') === '') $type = $clue === '' ? 'texto' : 'imagen';
        $importId = $get('id_importacion');
        $reference = $get('referencia');
        $correct = strpos('ABCD', strtoupper($get('correcta')));
        $seconds = $get('segundos_imagen') === '' ? 5 : $get('segundos_imagen');
        $reason = null;
        if (!$type || ($clue !== '' && $type !== 'imagen')) {
            $reason = 'tipo_pista debe ser texto, imagen, audio o video. imagen_pista solo se admite con imagen.';
        } elseif (($importId !== '' && !preg_match('/^[a-zA-Z0-9_-]{1,80}$/D', $importId)) || mb_strlen($reference) > 250) {
            $reason = 'id_importacion admite hasta 80 letras, números, guiones o guiones bajos; referencia hasta 250 caracteres.';
        } elseif (in_array($type, ['audio', 'video'], true) && ($importId === '' || $reference === '')) {
            $reason = 'Las pistas de audio o video pendientes necesitan id_importacion y referencia para identificar el archivo que cargarás.';
        } elseif (!$category || !$level || ($category === '+18' && $level === 'Fácil')) {
            $reason = 'Categoría o dificultad inválida. +18 solo admite Medio o Difícil.';
        } elseif ($prompt === '' || mb_strlen($prompt) > 250 || $correct === false || strlen($get('correcta')) !== 1) {
            $reason = 'Escribe una pregunta de hasta 250 caracteres y marca la correcta con A, B, C o D.';
        } else {
            $seen = [];
            foreach ($labels as $i => $label) {
                $key = triviaImportKey($label);
                if (($label === '' && $pictures[$i] === '') || mb_strlen($label) > 125 || ($key !== '' && isset($seen[$key]))) {
                    $reason = 'Cada opción requiere texto o imagen. Los textos deben ser distintos y de hasta 125 caracteres.';
                    break;
                }
                $seen[$key] = true;
            }
        }
        foreach ([$clue, ...$pictures] as $image) {
            if ($image !== '' && !preg_match('/^[\pL\pN _.-]+\.(jpg|jpeg|png|webp)$/iuD', $image)) {
                $reason = 'Escribe solo el nombre de un archivo JPG, PNG o WebP, sin ruta.';
            }
        }
        if ($clue !== '' && (!is_numeric($seconds) || $seconds < 2 || $seconds > 30)) {
            $reason = 'La duración de la imagen debe estar entre 2 y 30 segundos.';
        }
        if ($reason) {
            $errors[] = "Fila $rowNumber. $reason";
            continue;
        }
        $questions[] = [
            'category' => $category, 'difficulty' => $level, 'prompt' => $prompt, 'options' => $labels, 'correct' => $correct,
            'images' => $pictures, 'clue' => $clue, 'seconds' => (float) $seconds, 'row' => $rowNumber,
            'type' => $type, 'importId' => $importId, 'reference' => $reference,
        ];
    }
    abort_if($columns === null || $count === 0, 422, 'Agrega al menos una pregunta debajo de los encabezados.');
    return [$questions, $errors];
}

Route::post('/banco/importar', static function (Request $request) {
    triviaEditorOnly($request);
    $request->validate(['sheet' => 'required|file|max:20480', 'images' => 'nullable|file|max:102400']);
    $sheet = $request->file('sheet');
    $extension = strtolower($sheet->getClientOriginalExtension());
    abort_unless(in_array($extension, ['xlsx', 'csv'], true), 422, 'Usa un archivo Excel .xlsx o CSV UTF-8.');
    [$questions, $errors] = triviaValidateImport(triviaReadImportRows($sheet->getPathname(), $extension));
    if ($errors) {
        return response()->json(['message' => 'Corrige las filas antes de importar.', 'errors' => array_slice($errors, 0, 30)], 422);
    }

    $archive = null;
    if ($images = $request->file('images')) {
        $archive = new ZipArchive();
        abort_unless($archive->open($images->getPathname()) === true, 422, 'No se pudo abrir el ZIP de imágenes.');
    }
    try {
        return triviaEditCatalog(static function (array $catalog, string $file) use ($questions, $archive) {
            $existing = [];
            $base = require __DIR__.'/questions.php';
            $starter = require __DIR__.'/preguntas-niveles.php';
            foreach ([$base, ...array_values($starter)] as $bank) {
                foreach ($bank as $category => $entries) {
                    foreach ($entries as $entry) {
                        $existing[$category.'|'.triviaImportKey($entry[0])] = true;
                    }
                }
            }
            if (triviaDatabaseEnabled()) {
                $existing = [];
                foreach (\Illuminate\Support\Facades\DB::table('trivia_questions')->get(['category', 'prompt']) as $item) {
                    $existing[$item->category.'|'.triviaImportKey($item->prompt)] = true;
                }
            }
            foreach ($catalog as $item) {
                $existing[$item['category'].'|'.triviaImportKey($item['prompt'])] = true;
                if (!empty($item['importId'])) $existing['import|'.$item['category'].'|'.$item['importId']] = true;
            }
            $imported = $duplicates = 0;
            $importedIds = [];
            $pending = 0;
            $assets = [];
            $savedBytes = 0;
            try {
                foreach ($questions as $question) {
                    $key = $question['importId'] !== ''
                        ? 'import|'.$question['category'].'|'.$question['importId']
                        : $question['category'].'|'.triviaImportKey($question['prompt']);
                    if (isset($existing[$key])) {
                        $duplicates++;
                        continue;
                    }
                    foreach ([$question['clue'], ...$question['images']] as $name) {
                        if ($name === '' || isset($assets[$name])) {
                            continue;
                        }
                        $entry = $archive?->statName($name);
                        abort_if(!$entry, 422, "Fila {$question['row']}. Falta $name en la raíz del ZIP.");
                        abort_if($entry['size'] > 5 * 1024 * 1024 || $savedBytes + $entry['size'] > 150 * 1024 * 1024, 422,
                            'Cada imagen admite 5 MB y el total descomprimido 150 MB.');
                        $bytes = $archive->getFromName($name);
                        abort_if($bytes === false, 422, "Fila {$question['row']}. No se pudo leer $name.");
                        $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
                        $extension = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime] ?? null;
                        abort_if($extension === null, 422, "Fila {$question['row']}. $name no es una imagen válida.");
                        $dir = public_path('media/editor');
                        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
                            throw new RuntimeException('No se pudo crear la carpeta de imágenes.');
                        }
                        $path = 'media/editor/'.bin2hex(random_bytes(16)).'.'.$extension;
                        $assets[$name] = $path;
                        if (file_put_contents(public_path($path), $bytes) !== strlen($bytes)) {
                            throw new RuntimeException('No se pudo guardar una imagen.');
                        }
                        $savedBytes += strlen($bytes);
                    }
                    $id = bin2hex(random_bytes(12));
                    $catalog[$id] = [
                        'id' => $id, 'category' => $question['category'], 'difficulty' => $question['difficulty'],
                        'prompt' => $question['prompt'], 'options' => $question['options'], 'correct' => $question['correct'],
                        'optionImages' => array_map(static fn ($name) => $assets[$name] ?? null, $question['images']),
                        'importId' => $question['importId'], 'reference' => $question['reference'],
                        'media' => $question['type'] === 'texto' ? null : [
                            'type' => ['imagen' => 'image', 'audio' => 'audio', 'video' => 'video'][$question['type']],
                            'src' => $assets[$question['clue']] ?? '',
                            'duration' => $question['type'] === 'imagen' ? (int) round($question['seconds'] * 1000) : 5000,
                        ],
                    ];
                    $existing[$key] = true;
                    $importedIds[] = $id;
                    if ($question['type'] !== 'texto' && $question['clue'] === '') $pending++;
                    $imported++;
                }
                if ($imported) {
                    triviaWriteRoom($file, $catalog);
                }
            } catch (Throwable $error) {
                foreach ($assets as $asset) {
                    @unlink(public_path($asset));
                }
                throw $error;
            }
            return response()->json(['imported' => $imported, 'duplicates' => $duplicates, 'pending' => $pending, 'importedIds' => $importedIds]);
        });
    } finally {
        $archive?->close();
    }
});
