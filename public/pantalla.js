'use strict';

const fullscreenButton = document.getElementById('fullscreen-button');
const fullscreenLabel = document.getElementById('fullscreen-label');
const fullscreenStatus = document.getElementById('fullscreen-status');

function syncFullscreen() {
  const active = Boolean(document.fullscreenElement);
  fullscreenLabel.textContent = active ? 'Salir de pantalla completa' : 'Pantalla completa';
  fullscreenButton.setAttribute('aria-pressed', String(active));
  fullscreenStatus.hidden = true;
}

fullscreenButton.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    fullscreenStatus.textContent = 'En Windows, también puedes usar F11 para cambiar la vista del navegador.';
    fullscreenStatus.hidden = false;
  }
});

document.addEventListener('fullscreenchange', syncFullscreen);
syncFullscreen();
