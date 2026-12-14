'use strict';

function minigameInstructions(type, context={}) {
  const rules={
    differences:['Encuentra las diferencias',['Compara las dos imágenes y encuentra las cinco diferencias.','Toca cada diferencia en cualquiera de las imágenes desde tu teléfono.','Gana quien encuentre las cinco primero; si se acaba el tiempo, gana quien lleve más.']],
    words:['Sopa de letras',['Busca las cinco palabras de la lista.','Toca la primera y la última letra de cada palabra. Pueden estar en horizontal, vertical o diagonal, en ambos sentidos.','Gana quien encuentre todas primero o lleve más cuando termine el tiempo.']],
    jigsaw:['Rompecabezas',['Reconstruye la imagen intercambiando las piezas.','Toca dos piezas para cambiarlas de lugar. El borde verde indica que una pieza está bien colocada.','Gana quien complete la imagen primero o tenga más piezas correctas al terminar el tiempo.']],
    hangman:['Ahorcado',['Descubre la palabra secreta usando la pista.','Toca las letras en tu teléfono. Cada letra incorrecta consume un intento.','Gana quien complete la palabra primero. Si nadie la completa, cuenta el avance de cada equipo.']],
    planet:['Estalla el planeta',['Toca el botón ¡Inflar! tantas veces como puedas.','Necesitas 100 pulsaciones antes de que se acaben los 15 segundos.','El primer equipo que haga estallar su planeta gana.']],
    simon:['Simón',['Mira cómo se encienden los colores y repite la secuencia en tu teléfono.','Cada ronda agrega un color. Tienes 5 segundos para repetir la secuencia.','Sigue siempre el COLOR del botón: en medio y difícil la voz y los textos dicen otros colores. Gana quien mantenga la secuencia cuando el rival falle.']],
    rope:['Salta la cuerda',['Observa la cuerda y salta cuando vaya a pasar por los pies de tu personaje.','Pulsa el botón de saltar en tu teléfono. El borde iluminado te ayuda a encontrar el momento.','La cuerda cambia de velocidad. El primer equipo que la toque pierde.']],
    maze:['Escape del Rift',['Llega al portal azul usando los cuatro botones de dirección.','Pisa una casilla ⚡ para cambiar las paredes del laberinto rival. El marco amarillo avisa cuando cambia tu mapa.','Gana quien llegue primero. Si se acaba el tiempo, gana el mayor porcentaje de avance.']],
    runner:['Carrera al Revés',[
      context.mode==='rift'?'Resiste 35 segundos. La cámara avanza y el Rift te elimina si te quedas atrás.':'Llega primero a la meta. Los choques te frenan.',
      '¡CONTROLES INVERTIDOS! ↑ Agacharse · ↓ Brincar · ← Ir a la derecha · → Ir a la izquierda.',
      'Brinca las vallas amarillas, agáchate bajo los arcos azules y esquiva los barriles rosas. Un carril libre se puede atravesar sin hacer nada.',
    ]],
  };
  const [title,steps]=rules[type]??rules.differences;
  return {title,steps};
}

function createMinigameBriefing(type,context,onReady,players=[]) {
  const content=minigameInstructions(type,context);
  const node=document.createElement('section');node.className='minigame-briefing';
  const eyebrow=document.createElement('p');eyebrow.className='briefing-eyebrow';eyebrow.textContent='INSTRUCCIONES';
  const title=document.createElement('h3');title.textContent=content.title;
  const list=document.createElement('ol');
  content.steps.forEach(text=>{const li=document.createElement('li');li.textContent=text;list.append(li);});
  const roster=document.createElement('div');roster.className='briefing-roster';roster.setAttribute('aria-live','polite');
  const rows=players.map(name=>{const row=document.createElement('p'),label=document.createElement('strong'),state=document.createElement('span');label.textContent=name;row.append(label,state);roster.append(row);return {row,state};});
  const button=document.createElement('button');button.type='button';button.className='start briefing-ready';button.textContent='✓ Listo';button.addEventListener('click',onReady);
  const hint=document.createElement('p');hint.className='briefing-status';hint.setAttribute('role','status');
  node.append(eyebrow,title,list,roster,button,hint);
  return {node,button,update({ready=[],canReady=false,own=null,pending=false}={}){
    rows.forEach(({row,state},i)=>{const text=ready[i]?'✓ Listo':'Leyendo instrucciones';if(state.textContent!==text)state.textContent=text;row.classList.toggle('is-ready',Boolean(ready[i]));});
    button.hidden=own===null;button.disabled=!canReady||pending;button.textContent=pending?'Confirmando…':ready[own]?'✓ Ya estás listo':'✓ Listo';
    hint.textContent=own===null?'Esperando a que los capitanes de ambos equipos pulsen Listo.':ready[own]?'¡Listo! Esperando al otro equipo…':'Lee las instrucciones y pulsa Listo. El conteo empieza cuando ambos estén listos.';
  }};
}

let duelBriefing,duelBriefingId,duelSharedCountdown;
function renderDuelBriefing(state) {
  const {game}=state,duel=game.duel,target=document.getElementById('duel-briefing');
  const showing=Boolean(duel&&game.phase==='duel_instructions');
  target.hidden=!showing;
  if(showing){
    if(duelBriefingId!==duel.puzzle){
      duelBriefingId=duel.puzzle;
      duelBriefing=createMinigameBriefing(duel.type,duel.briefing,()=>{
        if(!room.game.duel?.briefing?.canReady)return;
        void mutate('duelo/listo','POST',{puzzle:room.game.duel.puzzle,version:room.game.version});
      },duel.teams.map(index=>state.teams[index].name));
      target.replaceChildren(duelBriefing.node);
    }
    duelBriefing.update({...duel.briefing,pending:typeof busy!=='undefined'&&busy});
  }else{duelBriefingId=null;duelBriefing=null;}
  if(duel&&game.phase==='duel_ready'){
    if(!duelSharedCountdown){duelSharedCountdown=createMazeCountdown();document.body.append(duelSharedCountdown.node);}
    duelSharedCountdown.update(game.deadline,Date.now()-game.serverTime);
  }else if(duelSharedCountdown){duelSharedCountdown.destroy();duelSharedCountdown=null;}
  return showing;
}

// Individual laboratory runs use the same rules. Two-player test rooms use server readiness.
if(document.getElementById('lab-duel-game')){
  const types={'lab-start':'differences','lab-retry':'differences','lab-word-start':'words','lab-jigsaw-start':'jigsaw','lab-hangman-start':'hangman','lab-planet-start':'planet','lab-simon-start':'simon','lab-rope-start':'rope','lab-maze-start':'maze','lab-runner-start':'runner'};
  let replayButton=null,activePrompt=null;
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('button'),type=types[button?.id];
    if(!type||button.disabled)return;
    if(button===replayButton){replayButton=null;return;}
    event.preventDefault();event.stopImmediatePropagation();
    if(activePrompt)return;
    window.triviaStopLabGames?.();
    const backdrop=document.createElement('div');backdrop.className='briefing-backdrop';backdrop.setAttribute('role','dialog');backdrop.setAttribute('aria-modal','true');backdrop.setAttribute('aria-label','Instrucciones del minijuego');
    let countdown,timer;
    const close=()=>{clearTimeout(timer);countdown?.destroy();backdrop.remove();activePrompt=null;};
    activePrompt=close;
    const card=createMinigameBriefing(type,{mode:document.getElementById('lab-runner-mode')?.value},()=>{
      card.button.disabled=true;backdrop.remove();
      if(type==='simon'&&typeof simonPracticeContext!=='undefined'){
        const Engine=window.AudioContext??window.webkitAudioContext;
        if(Engine){simonPracticeContext??=new Engine();simonPracticeContext.resume().catch(()=>{});simonRecordedBuffers(simonPracticeContext);}
      }
      const launch=()=>{activePrompt=null;replayButton=button;button.click();};
      if(type==='runner'||type==='maze'){launch();return;}
      countdown=createMazeCountdown();document.body.append(countdown.node);countdown.update(Date.now()+3000,0);
      timer=setTimeout(()=>{launch();setTimeout(()=>countdown.destroy(),350);},3000);
    });
    card.button.textContent='✓ Listo, comenzar';
    const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='Volver';cancel.addEventListener('click',()=>{close();button.focus({preventScroll:true});});
    card.node.append(cancel);backdrop.append(card.node);document.body.append(backdrop);card.button.focus({preventScroll:true});
    backdrop.addEventListener('keydown',e=>{
      if(e.key==='Escape'){close();button.focus({preventScroll:true});}
      if(e.key==='Tab'){e.preventDefault();(document.activeElement===card.button?cancel:card.button).focus({preventScroll:true});}
    });
  },true);
  window.addEventListener('pagehide',()=>activePrompt?.());
}
