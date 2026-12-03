<?php

const TRIVIA_SIMON_STEP = 650;
const TRIVIA_SIMON_TIME = 5000;

function triviaSimonProfile(string $difficulty): array
{
    $levels=['Fácil'=>['step'=>1100,'voiceChance'=>0,'voiceRate'=>1.3],
        'Medio'=>['step'=>850,'voiceChance'=>.65,'voiceRate'=>1.7],
        'Difícil'=>['step'=>650,'voiceChance'=>1,'voiceRate'=>2.1]];
    $level=isset($levels[$difficulty])?$difficulty:array_rand($levels);
    return $levels[$level]+['difficulty'=>$level,'answerMs'=>TRIVIA_SIMON_TIME];
}

function triviaSimonVoice(int $light,array $profile): ?int
{
    if($profile['voiceChance']===0)return null;
    if(random_int(1,100)>$profile['voiceChance']*100)return $light;
    return ($light+random_int(1,3))%4;
}

function triviaSimonSetup(string $difficulty): array
{
    $profile=triviaSimonProfile($difficulty);$light=random_int(0,3);
    return ['lights'=>[$light],'profile'=>$profile,'voices'=>[triviaSimonVoice($light,$profile)]];
}

function triviaSimonRound(array &$game, int $now): void
{
    $duel = &$game['duel'];
    $profile=$duel['simon']['profile'] ?? triviaSimonProfile($game['difficulty'] ?? 'Todos');
    $duel['simon']['profile']=$profile;
    if(!isset($duel['simon']['voices']))$duel['simon']['voices']=array_map(static fn($light)=>triviaSimonVoice($light,$profile),$duel['simon']['lights']);
    $light=random_int(0,3);$duel['simon']['lights'][]=$light;
    $duel['simon']['voices'][]=triviaSimonVoice($light,$profile);
    $duel['simon']['showAt'] = $now + 900;
    $duel['simon']['playAt'] = $duel['simon']['showAt'] + count($duel['simon']['lights']) * $profile['step'];
    $duel['simon']['progress'] = array_fill_keys($duel['teams'], 0);
    $duel['simon']['failed'] = [];
    triviaPhase($game, 'duel', $duel['simon']['playAt'] + TRIVIA_SIMON_TIME, 'start');
}

function triviaSimonResolve(array &$game, array $teams, int $now): void
{
    $duel = $game['duel'];
    $length = count($duel['simon']['lights']);
    $passed = array_keys(array_filter($duel['simon']['progress'], static fn ($count) => $count === $length));
    if (count($passed) === 2) {
        triviaSimonRound($game, $now);
    } else {
        triviaFinishDuel($game, $teams, $now, $passed[0] ?? null);
    }
}
