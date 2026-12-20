'use strict';

window.triviaPauseActive=false;
window.triviaPauseAudioSuspended=false;
let pauseStarted=0,pauseElapsed=0,pauseAnimations=[],pauseMedia=[],pauseFocus;
const pauseJobs=new Set();
function triviaAnimationTime(){return (window.triviaPauseActive?pauseStarted:performance.now())-pauseElapsed;}
function triviaPauseTimeout(callback,delay){
  const job={callback,at:triviaAnimationTime()+delay,timer:null};pauseJobs.add(job);
  const arm=()=>{job.timer=setTimeout(()=>{job.timer=null;if(window.triviaPauseActive)return;pauseJobs.delete(job);callback();},Math.max(0,job.at-triviaAnimationTime()));};
  job.arm=arm;if(!window.triviaPauseActive)arm();return job;
}

const pauseOverlay=document.createElement('div');pauseOverlay.className='trivia-pause-overlay';pauseOverlay.hidden=true;
pauseOverlay.setAttribute('role','dialog');pauseOverlay.setAttribute('aria-modal','true');pauseOverlay.setAttribute('aria-labelledby','pause-heading');pauseOverlay.tabIndex=-1;
const pauseCard=document.createElement('section');pauseCard.className='trivia-pause-card';
const pauseIcon=document.createElement('span');pauseIcon.className='pause-icon';pauseIcon.textContent='Ⅱ';pauseIcon.setAttribute('aria-hidden','true');
const pauseTitle=document.createElement('h2');pauseTitle.id='pause-heading';pauseTitle.textContent='Partida en pausa';
const pauseText=document.createElement('p');
const resumeButton=document.createElement('button');resumeButton.className='start';resumeButton.type='button';resumeButton.textContent='▶ Reanudar partida';
resumeButton.addEventListener('click',()=>{if(room?.game?.canResume&&!busy)void mutate('pausa','POST',{paused:false});});
pauseCard.append(pauseIcon,pauseTitle,pauseText,resumeButton);pauseOverlay.append(pauseCard);document.body.append(pauseOverlay);
document.addEventListener('keydown',event=>{
  if(!window.triviaPauseActive)return;
  if(!pauseOverlay.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();}
  else if(event.key==='Tab'){event.preventDefault();(resumeButton.hidden?pauseOverlay:resumeButton).focus({preventScroll:true});}
},true);

function renderGamePause(state){
  const game=state.game,paused=Boolean(game?.paused),control=document.getElementById('game-pause');
  control.hidden=!game?.canPause||game.phase==='finished';control.disabled=typeof busy!=='undefined'&&busy;
  control.textContent=paused?'▶ Reanudar':'Ⅱ Pausar partida';
  resumeButton.hidden=!game?.canResume;resumeButton.disabled=control.disabled;
  pauseText.textContent=game?.canResume?'Los tiempos y las acciones están detenidos. Reanuda cuando todos estén preparados.':(game?.pauseBy?game.pauseBy+' puso la pausa. ':'')+'Puede reanudar quien puso la pausa o el anfitrión.';
  pauseOverlay.hidden=!paused;
  if(paused!==window.triviaPauseActive){
    if(paused){
      pauseFocus=document.activeElement;pauseStarted=performance.now();window.triviaPauseActive=true;
      pauseAnimations=(document.getAnimations?.()??[]).filter(animation=>animation.playState==='running');pauseAnimations.forEach(animation=>animation.pause());
      for(const job of pauseJobs){clearTimeout(job.timer);job.timer=null;}
      pauseMedia=[...document.querySelectorAll('audio,video')].filter(media=>!media.paused&&!media.ended);pauseMedia.forEach(media=>media.pause());
      for(const button of document.querySelectorAll('[data-direction]'))button.dispatchEvent(new Event('pointercancel'));
      if(typeof gameAudio!=='undefined'&&gameAudio.context?.state==='running'){
        window.triviaPauseAudioSuspended=true;void gameAudio.context.suspend().catch(()=>{});
      }
      (game?.canResume?resumeButton:pauseOverlay).focus({preventScroll:true});
    }else{
      pauseElapsed+=Math.max(0,performance.now()-pauseStarted);window.triviaPauseActive=false;
      pauseAnimations.forEach(animation=>{if(animation.playState==='paused'&&animation.effect?.target?.isConnected)animation.play();});pauseAnimations=[];
      for(const job of pauseJobs)job.arm();
      pauseMedia.forEach(media=>{if(media.isConnected)void media.play().catch(()=>{});});pauseMedia=[];
      if(window.triviaPauseAudioSuspended&&typeof gameAudio!=='undefined'){
        const resume=gameAudio.enabled?gameAudio.context.resume():Promise.resolve();
        void resume.catch(()=>{}).finally(()=>{window.triviaPauseAudioSuspended=false;if(typeof syncGameBackground==='function')syncGameBackground();});
      }
      if(pauseFocus?.isConnected)pauseFocus.focus({preventScroll:true});
    }
  }
  if(paused){
    const seconds=Math.max(0,Math.ceil((game.ends-game.serverTime)/1000));
    document.getElementById('game-clock').textContent=game.timerMode==='map'?'Sin límite':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  return paused;
}
document.getElementById('game-pause').addEventListener('click',()=>{if(room?.game?.canPause&&!busy&&(!room.game.paused||room.game.canResume))void mutate('pausa','POST',{paused:!room.game.paused});});
