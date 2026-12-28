<?php

const TRIVIA_RUNNER_TIME = 45000;
const TRIVIA_RUNNER_SPEED = 24;
const TRIVIA_RUNNER_RIFT_TIME = 35000;
const TRIVIA_RUNNER_GRACE = 240;

function triviaRunnerTrack(string $difficulty, string $mode = 'race'): array
{
    $level = in_array($difficulty,['Fácil','Medio','Difícil'],true) ? $difficulty : ['Fácil','Medio','Difícil'][random_int(0,2)];
    $mode=$mode==='rift'?'rift':'race';
    $count = $mode==='rift' ? match($level){'Fácil'=>20,'Difícil'=>34,default=>28} : match($level) { 'Fácil'=>12,'Difícil'=>20,default=>16 };
    $patterns = [
        'dodge' => ['block','block',null],
        'double_jump' => ['jump','jump',null],
        'double_duck' => ['duck','duck',null],
        'all_jump' => ['jump','jump','jump'],
        'all_duck' => ['duck','duck','duck'],
        'mixed' => ['jump','duck','block'],
        'open' => ['block',null,null],
    ];
    $available = match ($level) {
        'Fácil' => ['dodge','double_jump','double_duck','all_jump','all_duck','open'],
        'Difícil' => ['mixed'],
        default => array_keys($patterns),
    };
    $rows=[];$bag=[];
    for($i=0;$i<$count;$i++) {
        if(!$bag){$bag=$available;shuffle($bag);}
        $pattern=array_pop($bag);
        $lanes=[0,1,2];shuffle($lanes);
        $obstacles=[];
        foreach($patterns[$pattern] as $j=>$type)if($type!==null)$obstacles[]=['lane'=>$lanes[$j],'type'=>$type];
        $rows[]=['at'=>60+$i*($mode==='rift'?780:480)/($count-1),'obstacles'=>$obstacles,'pattern'=>$pattern];
    }
    return ['id'=>bin2hex(random_bytes(8)),'difficulty'=>$level,'mode'=>$mode,'finish'=>$mode==='rift'?900:600,'speed'=>TRIVIA_RUNNER_SPEED,
        'theme'=>date('n')===12?'christmas':'classic','cameraSpeed'=>match($level){'Fácil'=>22,'Difícil'=>23.5,default=>23},'lead'=>match($level){'Fácil'=>72,'Difícil'=>42,default=>54},'rows'=>$rows];
}

function triviaRunnerPlayer(int $start): array
{
    return ['progress'=>0.0,'lane'=>1,'action'=>'run','actionAt'=>$start,'actionUntil'=>$start,'blockedUntil'=>$start,'last'=>$start,
        'start'=>$start,'eliminatedAt'=>null,'hits'=>0,'seen'=>[],'pending'=>[],'history'=>[['at'=>$start,'lane'=>1,'action'=>'run','until'=>$start]],'ack'=>0,'finishAt'=>null];
}

function triviaRunnerCommand(array &$player,string $button,int $at,int $now): void
{
    $at=max($now-TRIVIA_RUNNER_GRACE,min($now,$at));
    $history=$player['history'];$last=$history[count($history)-1]['at'];$at=max($last,$at);
    if($at<$player['blockedUntil'] || ($player['eliminatedAt'] ?? null)!==null)return;
    if($button==='left')$player['lane']=min(2,$player['lane']+1);
    elseif($button==='right')$player['lane']=max(0,$player['lane']-1);
    elseif($at >= $player['actionUntil']) {
        $player['action']=$button==='up'?'duck':'jump';
        $player['actionAt']=$at;$player['actionUntil']=$at+900;
    }
    $player['history'][]=['at'=>$at,'lane'=>$player['lane'],'action'=>$player['action'],'until'=>$player['actionUntil']];
}

function triviaRunnerAdvancePlayer(array &$player,array $track,int $now): void
{
    while($player['last']<$now && $player['finishAt']===null && ($player['eliminatedAt'] ?? null)===null) {
        $at=min($now,$player['last']+20);$previous=$player['progress'];
        $elapsed=max(0,$at-max($player['last'],$player['blockedUntil']));
        $player['progress']=min($track['finish'],$previous+$elapsed*$track['speed']/1000);
        foreach($track['rows'] as $i=>$row) {
            if(isset($player['seen'][$i]) || $player['progress']<$row['at'])continue;
            $cross=$at-($player['progress']-$row['at'])/$track['speed']*1000;
            $player['seen'][$i]=true;$player['pending'][]=['index'=>$i,'at'=>$cross];
        }
        foreach($player['pending'] as $i=>$pending) {
            if($at<$pending['at']+TRIVIA_RUNNER_GRACE)continue;
            $state=$player['history'][0];
            foreach($player['history'] as $entry){if($entry['at']>$pending['at'])break;$state=$entry;}
            $action=$state['until']>=$pending['at']?$state['action']:'run';
            foreach($track['rows'][$pending['index']]['obstacles'] as $obstacle) {
                if($obstacle['lane']!==$state['lane'])continue;
                if($obstacle['type']==='block' || $action!==$obstacle['type']) {
                    $player['hits']++;$player['blockedUntil']=$at+900;
                    $player['action']='run';$player['actionUntil']=$at;
                }
            }
            unset($player['pending'][$i]);
        }
        $player['pending']=array_values($player['pending']);
        $player['last']=$at;
        if(($track['mode'] ?? 'race')==='rift') {
            if(triviaRunnerGap($player,$track,$at)<=0)$player['eliminatedAt']=$at;
        } elseif($player['progress'] >= $track['finish'])$player['finishAt']=$at;
    }
}

function triviaRunnerStart(array &$game,int $now): void
{
    $game['duel']['runner']['start']=$now;
    $game['duel']['runner']['players']=array_fill_keys($game['duel']['teams'],triviaRunnerPlayer($now));
    triviaPhase($game,'duel',$now+(($game['duel']['runner']['track']['mode'] ?? 'race')==='rift'?TRIVIA_RUNNER_RIFT_TIME:TRIVIA_RUNNER_TIME),'start');
}

function triviaRunnerWinner(array $duel): ?string
{
    [$a,$b]=$duel['teams'];$players=$duel['runner']['players'];
    $ea=$players[$a]['eliminatedAt'] ?? null;$eb=$players[$b]['eliminatedAt'] ?? null;
    if($ea!==null||$eb!==null){if($ea===$eb)return null;return $ea===null||($eb!==null&&$ea>$eb)?$a:$b;}
    $fa=$players[$a]['finishAt'];$fb=$players[$b]['finishAt'];
    if($fa!==null || $fb!==null) {
        if($fa===$fb)return null;
        return $fb===null || ($fa!==null && $fa<$fb)?$a:$b;
    }
    $difference=$players[$a]['progress']-$players[$b]['progress'];
    return abs($difference)<.001?null:($difference>0?$a:$b);
}

function triviaRunnerCheck(array &$game,array $teams,int $now): bool
{
    $at=min($now,$game['deadline']);
    foreach($game['duel']['teams'] as $team)triviaRunnerAdvancePlayer($game['duel']['runner']['players'][$team],$game['duel']['runner']['track'],$at);
    $finished=array_filter($game['duel']['runner']['players'],static fn($player)=>$player['finishAt']!==null);
    if($finished || array_filter($game['duel']['runner']['players'],static fn($player)=>($player['eliminatedAt'] ?? null)!==null) || $now >= $game['deadline'])triviaFinishDuel($game,$teams,$now,triviaRunnerWinner($game['duel']));
    return true;
}

function triviaRunnerGap(array $player,array $track,int $now): float {
    $elapsed=max(0,$now-$player['start'])/1000;
    $camera=$elapsed*$track['cameraSpeed']+max(0,$elapsed-8)*($track['speed']-$track['cameraSpeed']);
    return max(0,$track['lead']+$player['progress']-$camera);
}
