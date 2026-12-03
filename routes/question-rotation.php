<?php

function triviaQuestionIdentity(array $entry): string
{
    $media=$entry[5]??null;
    // Rewording the same audio/clip must not make that clip appear twice in a cycle.
    if(is_array($media)&&in_array($media['type']??null,['audio','video'],true)&&!empty($media['src'])){
        $identity=['clip',$media['type'],$media['src'],$media['start']??0,$media['end']??null,$media['duration']??null];
    }else{
        $options=array_map(static fn($text)=>mb_strtolower(trim((string)$text)),array_slice($entry,1,4));sort($options);
        $identity=['question',mb_strtolower(trim((string)$entry[0])),$options,$media,$entry[6]??null];
    }
    return hash('sha256',json_encode($identity,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
}

function triviaNextQuestionId(array $allIds,array $usedIds,array &$rotation): string
{
    $allIds=array_values(array_unique($allIds));
    $eligible=array_values(array_diff($allIds,$usedIds));
    if(!$eligible)$eligible=$allIds;
    if(!$eligible)throw new RuntimeException('No hay preguntas disponibles para esta categoría.');
    $known=$rotation['known']??[];
    $remaining=array_values(array_unique(array_merge($rotation['remaining']??[],array_diff($allIds,$known))));
    $available=array_values(array_intersect($remaining,$eligible));
    if(!$available){
        // The selected pool completed a cycle. Other difficulty pools keep their places.
        $remaining=array_values(array_unique(array_merge($remaining,$allIds)));
        $available=$eligible;
    }
    if(count($available)>1)$available=array_values(array_diff($available,[$rotation['last']??'']));
    $chosen=$available[random_int(0,count($available)-1)];
    $rotation=['known'=>array_values(array_unique(array_merge($known,$allIds))),
        'remaining'=>array_values(array_diff($remaining,[$chosen])),'last'=>$chosen];
    return $chosen;
}

function triviaQuestionChoice(string $category,array $allIds,array $usedIds,?string $directory=null): string
{
    if ($directory === null && triviaDatabaseEnabled()) return triviaDbQuestionChoice($category, $allIds, $usedIds);
    $directory??=storage_path('app/trivia-question-rotation');
    if(!is_dir($directory)&&!@mkdir($directory,0775,true)&&!is_dir($directory))throw new RuntimeException('No se pudo preparar la rotación de preguntas.');
    $file=$directory.'/'.hash('sha256',$category).'.php';
    $lock=fopen($file.'.lock','c');
    if($lock===false)throw new RuntimeException('No se pudo abrir la rotación de preguntas.');
    try{
        if(!flock($lock,LOCK_EX))throw new RuntimeException('No se pudo bloquear la rotación de preguntas.');
        $rotation=[];
        if(is_file($file)){
            $contents=file_get_contents($file);
            $decoded=json_decode(substr($contents,strpos($contents,"\n")+1),true);
            if(is_array($decoded))$rotation=$decoded;
        }
        $chosen=triviaNextQuestionId($allIds,$usedIds,$rotation);
        triviaWriteRoom($file,$rotation);
        return $chosen;
    }finally{fclose($lock);}
}
