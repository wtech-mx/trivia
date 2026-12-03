'use strict';
(() => {
  let latestRoom, pending = false, lastPhase = '', lastVersion = null;
  const game = document.getElementById('game');
  if (!game) return;
  function prepare(room) {
    latestRoom = room;
    const enabled = Boolean(room.host && room.game && window.innerWidth >= 900);
    document.documentElement.classList.toggle('trivia-tv', enabled);
    game.classList.toggle('tv-stage', enabled);
    game.dataset.phase = room.game.phase;
    game.style.setProperty('--tv-available', `${Math.max(240, window.innerHeight - 80)}px`);
    const reserve = 330 + (room.teams.length > 4 ? 32 : 0) + (room.game.verdict ? 56 : 0)
      + ((room.game.message || '').length > 100 ? 30 : 0);
    game.style.setProperty('--tv-board-reserve', `${reserve}px`);
    if (lastVersion !== room.game.version) game.style.setProperty('--tv-scale', '1');
    if (enabled && lastPhase !== room.game.phase) {
      const viewport = document.querySelector('.trivia-screen-scroll');
      if (viewport) viewport.scrollTop = 0;
    }
    lastPhase = room.game.phase;
    lastVersion = room.game.version;
  }
  function fit() {
    pending = false;
    if (!game.classList.contains('tv-stage') || game.hidden || game.classList.contains('board-focus')) return;
    const available = Math.max(200, window.innerHeight - game.getBoundingClientRect().top - 16);
    let scale = parseFloat(game.style.getPropertyValue('--tv-scale')) || 1;
    for (let attempt = 0; attempt < 8; attempt++) {
      const height = game.getBoundingClientRect().height;
      if (height <= available + 1 || scale <= .55) break;
      scale = Math.max(.55, Math.min(scale - .04, scale * available / height * .97));
      game.style.setProperty('--tv-scale', scale.toFixed(3));
    }
  }
  function schedule() {
    if (!pending) { pending = true; requestAnimationFrame(fit); }
  }
  window.triviaScreenPrepare = prepare;
  window.triviaScreenFit = fit;
  game.addEventListener('load', fit, true);
  // Media and minigame panels can acquire their final height after renderGame returns.
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.getElementById('game-panel'));
  else new MutationObserver(schedule).observe(game, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', () => {
    if (!latestRoom) return;
    prepare(latestRoom);
    window.dispatchEvent(new Event('trivia:tv-resize'));
    schedule();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
