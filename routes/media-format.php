<?php

function triviaMp4AudioOnly(string $file): bool
{
    $stream = fopen($file, 'rb');
    if (!$stream) return false;
    $size = filesize($file);
    $audio = $video = false;
    $boxes = 0;
    $walk = static function (int $start, int $end, int $depth = 0) use (&$walk, $stream, &$audio, &$video, &$boxes): bool {
        if ($depth > 4) return false;
        for ($position = $start; $position < $end;) {
            if (++$boxes > 4096 || $end - $position < 8 || fseek($stream, $position) !== 0) return false;
            $header = fread($stream, 8);
            if (strlen($header) !== 8) return false;
            $length = unpack('N', substr($header, 0, 4))[1];
            $type = substr($header, 4, 4);
            $headerSize = 8;
            if ($length === 1) {
                $extended = fread($stream, 8);
                if (strlen($extended) !== 8) return false;
                $parts = unpack('Nhigh/Nlow', $extended);
                if ($parts['high'] !== 0) return false; // Uploads are limited to 15 MB.
                $length = $parts['low']; $headerSize = 16;
            } elseif ($length === 0) $length = $end - $position;
            if ($length < $headerSize || $length > $end - $position) return false;
            if (in_array($type, ['moov', 'trak', 'mdia'], true)) {
                if (!$walk($position + $headerSize, $position + $length, $depth + 1)) return false;
            } elseif ($type === 'hdlr') {
                if ($length < $headerSize + 12 || fseek($stream, $position + $headerSize + 8) !== 0) return false;
                $handler = fread($stream, 4);
                $audio = $audio || $handler === 'soun';
                $video = $video || $handler === 'vide';
            }
            $position += $length;
        }
        return true;
    };
    try { return $walk(0, $size) && $audio && !$video; }
    finally { fclose($stream); }
}

function triviaEditorMediaExtension(string $file, string $type, ?string $mime = null): ?string
{
    $mime ??= (new finfo(FILEINFO_MIME_TYPE))->file($file);
    $formats = [
        'image' => ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'],
        'audio' => [
            'audio/mpeg' => 'mp3', 'audio/mp3' => 'mp3', 'audio/x-mpeg' => 'mp3',
            'audio/wav' => 'wav', 'audio/x-wav' => 'wav', 'audio/vnd.wave' => 'wav', 'audio/wave' => 'wav',
            'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a',
            'audio/aac' => 'aac', 'audio/x-aac' => 'aac', 'audio/x-hx-aac-adts' => 'aac', 'audio/vnd.dlna.adts' => 'aac',
            'audio/ogg' => 'ogg', 'application/ogg' => 'ogg', 'audio/opus' => 'opus',
            'audio/webm' => 'webm', 'video/webm' => 'webm',
        ],
        'video' => ['video/mp4' => 'mp4', 'video/webm' => 'webm'],
    ];
    // MP4/3GP share the ISO-BMFF track structure. Some phone recorders use
    // a 3GP brand even when the filename ends in .m4a.
    // Verify its actual tracks instead of trusting the filename or client MIME.
    if ($type === 'audio' && in_array($mime, ['video/mp4', 'application/mp4',
        'audio/3gpp', 'video/3gpp', 'application/3gpp', 'audio/3gpp2', 'video/3gpp2'], true)) {
        return triviaMp4AudioOnly($file) ? 'm4a' : null;
    }
    return $formats[$type][$mime] ?? null;
}
