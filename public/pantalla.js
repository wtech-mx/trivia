'use strict';

// Some TV browsers clip the document itself in fullscreen. Scroll a child instead.
const screenScroll = document.createElement('div');
screenScroll.className = 'trivia-screen-scroll';
screenScroll.tabIndex = -1;
screenScroll.setAttribute('role', 'region');
screenScroll.setAttribute('aria-label', 'Pantalla del juego');
const screenContent = document.createElement('div');
screenContent.className = 'trivia-screen-content';
Array.from(document.body.children).forEach((child) => {
  if (!['SCRIPT', 'STYLE', 'DIALOG'].includes(child.tagName)) screenContent.append(child);
});
screenScroll.append(screenContent);
document.body.prepend(screenScroll);
document.documentElement.classList.add('trivia-scroll-root');

const scrollControls = document.createElement('nav');
scrollControls.className = 'screen-scroll-controls';
scrollControls.setAttribute('aria-label', 'Desplazamiento de pantalla');
scrollControls.hidden = true;
const scrollUp = document.createElement('button');
const scrollDown = document.createElement('button');
scrollUp.type = scrollDown.type = 'button';
scrollUp.textContent = '↑ Subir';
scrollDown.textContent = '↓ Ver más';
scrollControls.append(scrollUp, scrollDown);
document.body.append(scrollControls);

function syncScreenScroll() {
  const overflow = screenScroll.scrollHeight > screenScroll.clientHeight + 8;
  const wideScreen = window.innerWidth >= 900 || Boolean(document.fullscreenElement);
  scrollControls.hidden = !overflow || !wideScreen;
  scrollUp.hidden = screenScroll.scrollTop <= 4;
  scrollDown.hidden = screenScroll.scrollTop + screenScroll.clientHeight >= screenScroll.scrollHeight - 4;
}

function sizeScreenScroll() {
  screenScroll.style.setProperty('--trivia-screen-height', `${window.innerHeight}px`);
  syncScreenScroll();
}

function moveScreenScroll(direction) {
  const distance = direction * Math.max(180, Math.round(screenScroll.clientHeight * .65));
  // Numeric arguments work in older TV browsers, too.
  screenScroll.scrollTop = Math.max(0, screenScroll.scrollTop + distance);
  syncScreenScroll();
}

scrollUp.addEventListener('click', () => moveScreenScroll(-1));
scrollDown.addEventListener('click', () => moveScreenScroll(1));
screenScroll.addEventListener('scroll', syncScreenScroll, { passive: true });
window.addEventListener('resize', sizeScreenScroll);
window.addEventListener('orientationchange', sizeScreenScroll);
document.addEventListener('fullscreenchange', sizeScreenScroll);
document.addEventListener('load', syncScreenScroll, true);
document.addEventListener('focusin', (event) => {
  if (screenContent.contains(event.target) && typeof event.target.scrollIntoView === 'function') {
    event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
});
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target.closest && event.target.closest('input,textarea,select,button,a,[contenteditable],canvas,dialog')) return;
  if (document.querySelector('dialog[open]')) return;
  const menu = document.getElementById('setup');
  const direction = event.key === 'PageDown' || (menu && event.key === 'ArrowDown') ? 1
    : event.key === 'PageUp' || (menu && event.key === 'ArrowUp') ? -1 : 0;
  if (direction && screenScroll.scrollHeight > screenScroll.clientHeight) {
    event.preventDefault();
    moveScreenScroll(direction);
  }
});
if ('ResizeObserver' in window) new ResizeObserver(syncScreenScroll).observe(screenContent);
else window.setInterval(syncScreenScroll, 1000);
sizeScreenScroll();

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
