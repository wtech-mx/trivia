'use strict';
const labMinigameMusic=(()=>{
  const audio=new Audio('media/fondo/minijuegos.mp3');audio.loop=true;audio.preload='auto';audio.volume=.3;
  let active=false;
  const stop=()=>{active=false;audio.pause();audio.volume=.3;};
  window.addEventListener('pagehide',stop);
  document.getElementById('lab-duel-game')?.addEventListener('change',stop);
  for(const id of ['lab-simon-level','lab-maze-level','lab-runner-level','lab-runner-mode'])document.getElementById(id)?.addEventListener('change',stop);
  return {start(){active=true;audio.volume=.3;audio.play().catch(()=>{});},stop,duck(value){if(active)audio.volume=value?.108:.3;}};
})();
