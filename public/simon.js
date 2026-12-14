'use strict';

// Recorded colors are preloaded and decoded before the sequence starts.
const simonColorNames=['azul','amarillo','rojo','verde'];
const simonRecordedBytes=Promise.all(['medio','dificil'].flatMap(level=>simonColorNames.map(async color=>{
  const key=color+'-'+level;
  try{const response=await fetch('media/simon/'+key+'.wav?v=2');if(!response.ok)return [key,null];return [key,await response.arrayBuffer()];}catch{return [key,null];}
}))).then(entries=>Object.fromEntries(entries));
const simonDecodedContexts=new WeakMap();
let simonPracticeContext;
function simonRecordedBuffers(context){
  if(!simonDecodedContexts.has(context))simonDecodedContexts.set(context,simonRecordedBytes.then(async bytes=>{
    const result={};await Promise.all(Object.entries(bytes).map(async([key,value])=>{if(value)try{result[key]=await context.decodeAudioData(value.slice(0));}catch{}}));return result;
  }));
  return simonDecodedContexts.get(context);
}
document.getElementById('lab-simon-start')?.addEventListener('click',()=>{
  const Engine=window.AudioContext??window.webkitAudioContext;if(!Engine)return;
  simonPracticeContext??=new Engine();simonPracticeContext.resume().catch(()=>{});
  simonRecordedBuffers(simonPracticeContext);
});



function createSimonBoard(onTap, tone = () => {}, canSpeak = () => true) {
  const node = document.createElement('div');
  node.className = 'simon-board';
  const status = document.createElement('p');
  status.className = 'simon-status';
  const grid = document.createElement('div');
  grid.className = 'simon-grid';
  let flash = -1;
  let flashUntil = 0;
  let lastNote;
  let round;
  const buttons = ['Azul', 'Amarillo', 'Rojo', 'Verde'].map((name, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => {
      if (onTap(index) === false) return;
      flash = index;
      flashUntil = performance.now() + 150;
      tone(index);
    });
    grid.append(button);
    return button;
  });
  const rule=document.createElement('p');rule.className='simon-rule';
  node.append(rule,status, grid);
  let destroyed=false, voiceSource=null, voiceUntil=0, voiceLight=-1, lightUntil=0, decoded=null, decodingContext=null;
  function duckMusic(value){
    if(typeof background!=='undefined')background.duck?.(value);
    else if(typeof labMinigameMusic!=='undefined')labMinigameMusic.duck(value);
  }
  function audioContext(){return typeof gameAudio!=='undefined'?gameAudio.context:simonPracticeContext;}
  function prepareVoice(){
    const context=audioContext();
    if(context&&context!==decodingContext){decodingContext=context;decoded=null;
      simonRecordedBuffers(context).then(buffers=>{if(!destroyed&&decodingContext===context)decoded=buffers;});
    }
  }
  function stopVoice(){
    if(voiceSource){try{voiceSource.stop();}catch{}voiceSource=null;}
    voiceUntil=0;voiceLight=-1;lightUntil=0;duckMusic(false);
  }
  function speak(color,profile,light,until){
    stopVoice();
    if(color===null||color===undefined||!canSpeak()||destroyed)return;
    const context=audioContext();
    const level=profile?.difficulty==='Difícil'?'dificil':'medio';
    const buffer=decoded?.[simonColorNames[color]+'-'+level];
    if(!buffer||context?.state!=='running')return;
    // A poll arriving late must never start a word over the next light.
    const available=(until-Date.now())/1000;
    if(available<buffer.duration)return;
    const source=context.createBufferSource();const gain=context.createGain();
    source.buffer=buffer;gain.gain.value=.95;source.connect(gain).connect(context.destination);
    voiceSource=source;voiceUntil=until;voiceLight=light;lightUntil=Date.now()+buffer.duration*1000;duckMusic(true);
    source.onended=()=>{source.disconnect();gain.disconnect();if(voiceSource===source){voiceSource=null;duckMusic(false);}};
    source.start(context.currentTime);
  }
  function tick() {
    if(window.triviaPauseActive)return;
    if (!round) return;
    const { lights, total, showAt, playAt, deadline, step, progress, failed, player } = round;
    const now = Date.now();
    prepareVoice();
    if(voiceSource&&(!canSpeak()||now>=voiceUntil))stopVoice();
    const slot = Math.floor((now - showAt) / step);
    const show = now >= showAt && now < playAt;
    const index = show && (now - showAt) % step < step * .72 ? lights[slot] : -1;
    const note = index >= 0 ? (round.sequenceId??showAt)+':'+slot : null;
    if (note !== null && note !== lastNote) {
      lastNote = note;
      tone(index);
      speak(round.voices?.[slot],round.profile,index,Math.min(playAt,showAt+(slot+1)*step));
    }
    const enabled = player && !failed && progress < total && now >= playAt && now < deadline;
    const active = show ? (now<lightUntil?voiceLight:index) : performance.now() < flashUntil ? flash : -1;
    buttons.forEach((button, i) => {
      const confusingLabels = ['Medio', 'Difícil'].includes(round.profile?.difficulty);
      button.textContent = (confusingLabels ? ['Rojo', 'Verde', 'Amarillo', 'Azul'] : ['Azul', 'Amarillo', 'Rojo', 'Verde'])[i];
      button.disabled = !enabled;
      button.classList.toggle('lit', i === active);
    });
    const left = Math.max(0, Math.ceil((deadline - now) / 1000));
    rule.textContent=(round.profile?.difficulty ?? 'Medio')+' · '+(round.profile?.voiceChance ? 'Sigue los COLORES del botón. La voz y los textos intentan confundirte.':'Mira las luces y repítelas en el mismo orden.');
    status.textContent = now < showAt ? `Ronda ${total - 1} · Prepárate`
      : show ? `Ronda ${total - 1} · Mira la secuencia`
      : failed ? 'Fallaste la secuencia'
      : player && progress === total ? '¡Secuencia correcta!'
      : `${player ? `Repite · ${progress}/${total}` : 'Los equipos están repitiendo'} · ${left} s`;
  }
  const timer = setInterval(tick, 40);
  return {
    node,
    update(next) {
      if(round&&round.sequenceId!==undefined&&round.sequenceId===next.sequenceId){
        const shift=next.showAt-round.showAt;if(voiceUntil)voiceUntil+=shift;if(lightUntil)lightUntil+=shift;
      }
      round=next;tick();
    },
    destroy() { destroyed=true;clearInterval(timer);stopVoice(); },
  };
}
