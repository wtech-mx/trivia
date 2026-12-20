'use strict';

const categories = [
  { name: 'Historia', icon: '⌛', color: '#ffc36b' },
  { name: 'Química', icon: '⚗', color: '#78e5b7' },
  { name: 'Matemáticas', icon: 'π', color: '#a993ff' },
  { name: 'Español', icon: 'Ñ', color: '#ff9b99' },
  { name: 'Música', icon: '♫', color: '#ff91dc' },
  { name: 'Películas', icon: '▷', color: '#ffdb7d' },
  { name: 'Geografía', icon: '◎', color: '#7dd9ff' },
  { name: 'Ingenio', icon: '✧', color: '#ffd2ee' },
  { name: 'Deportes', icon: '⚑', color: '#92e9d6' },
  { name: '+18', icon: '18', color: '#ff899e', adult: true },
];

const byId = (id) => document.getElementById(id);
const categoryList = byId('categories');
const board = byId('board');
const setup = byId('setup');
const sound = byId('sound');
const roll = byId('roll');
const die = byId('die');
const pips = die.querySelectorAll('i');
const diceFaces = [[2], [0, 4], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 3, 4, 5, 6]];
let teams = 2;
let creatingRoom = false;

const categoryInputs = categories.map((category) => {
  const label = document.createElement('label');
  label.className = 'category';
  label.style.setProperty('--category', category.color);
  label.innerHTML = `<input type="checkbox"${category.adult ? '' : ' checked'}><span class="category-content">
    <span class="category-icon" aria-hidden="true">${category.icon}</span>
    <span>${category.name}</span><span class="category-check" aria-hidden="true">✓</span></span>`;
  categoryList.append(label);
  return label.querySelector('input');
});

let tiles = [];
let previewMysteries = [];
let previewDuels = [];
let randomLayoutSeed;
let previewSeed;
let previewGameMode;
let previewShape = '';

function shuffleBoardPreview() {
  const duration = setup.elements.duration.value;
  const minutes = Number(duration === 'custom' ? byId('minutes').value : duration);
  const size = Number.isInteger(minutes) && minutes >= 5 && minutes <= 180 ? triviaBoardSize(minutes) : 20;
  for (let attempt = 0; attempt < 12; attempt++) {
    const seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483647);
    randomLayoutSeed = seed;
    if (JSON.stringify(triviaBoardLayout(size, seed).cells) !== previewShape) break;
  }
  updateBoardPreview();
}

function updateBoardPreview() {
  const random = setup.elements.layout.value === 'random';
  byId('shuffle-board').hidden = !random;
  if (random && randomLayoutSeed === undefined) {
    shuffleBoardPreview();
    return;
  }
  const duration = setup.elements.duration.value;
  const minutes = Number(duration === 'custom' ? byId('minutes').value : duration);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 180) return;
  const size = triviaBoardSize(minutes);
  const seed = random ? randomLayoutSeed : null;
  const gameMode = setup.elements.gameMode.value;
  if (tiles.length === size && previewSeed === seed && previewGameMode === gameMode) return;
  previewGameMode = gameMode;
  const layout = triviaBoardLayout(size, seed);
  const { cells, heights, tileWidth, tileWidths } = layout;
  byId('board-size').textContent = `${size} casillas · ${layout.name}`;
  previewSeed = seed;
  previewShape = JSON.stringify(cells);
  board.style.setProperty('--circuit-tile', `${tileWidth}%`);
  board.style.setProperty('--tile-icon-scale', Math.min(1, tileWidth / 6));
  previewMysteries = triviaMysteryCells(size);
  const duelCount = Math.max(1, Math.floor(size / (gameMode === 'interactive' ? 6 : 12)));
  previewDuels = Array.from({ length: duelCount }, (_, i) => {
    let cell = Math.round((i + 1) * (size - 1) / (duelCount + 1));
    while (previewMysteries.includes(cell)) cell++;
    return cell;
  });
  tiles = cells.map(([x, y], index) => {
    const tile = document.createElement('span');
    tile.className = 'tile';
    tile.style.left = `${100 * x / circuitWidth}%`;
    tile.style.top = `${100 * y / circuitHeight}%`;
    const width = tileWidths?.[index] ?? tileWidth;
    tile.style.setProperty('--circuit-tile', `${width}%`);
    tile.style.setProperty('--tile-icon-scale', Math.min(1, width / 6));
    tile.style.setProperty('--platform-height', `${100 * heights[index] / (width * 10)}%`);
    tile.style.zIndex = Math.round(y);
    tile.classList.toggle('goal', index === size - 1);
    const face = document.createElement('span');
    face.className = 'floating-face';
    tile.append(face);
    return tile;
  });
  board.replaceChildren(...tiles);
  renderCategories();
}

function selectedCategories() {
  return categories.filter((_, index) => categoryInputs[index].checked);
}

function allGeneralCategoriesSelected() {
  return categories.every((category, index) => category.adult || categoryInputs[index].checked);
}

function renderCategories() {
  const selected = selectedCategories();
  const count = selected.length;
  byId('toggle-all').textContent = allGeneralCategoriesSelected() ? 'Quitar todas' : 'Elegir generales';
  byId('category-hint').textContent = count
    ? `${count} de ${categories.length} categorías seleccionadas`
    : 'Elige al menos una categoría para continuar.';
  byId('start').disabled = creatingRoom || count === 0;

  let nextCategory = 0;
  tiles.forEach((tile, index) => {
    const face = tile.firstElementChild;
    if (index === 0 || index === tiles.length - 1) {
      face.textContent = index === 0 ? '↗' : '⚑';
      tile.style.setProperty('--tile', index === 0 ? '#f0dcff' : '#d5ff71');
      return;
    }
    if (previewMysteries.includes(index)) {
      face.textContent = '?';
      tile.style.setProperty('--tile', '#e1adff');
      return;
    }
    if (previewDuels.includes(index)) {
      face.textContent = '⚔';
      tile.style.setProperty('--tile', '#ffb171');
      return;
    }
    const category = selected[nextCategory++ % count];
    face.textContent = category?.icon ?? '·';
    tile.style.setProperty('--tile', category?.color ?? '#4a3d62');
  });
}

function renderTeams() {
  byId('team-count').value = teams;
  byId('less').disabled = teams === 2;
  byId('more').disabled = teams === 8;
}

function renderDuration() {
  const custom = setup.elements.duration.value === 'custom';
  byId('custom').hidden = !custom;
  byId('minutes').disabled = !custom;
  updateBoardPreview();
}

function playTone(frequency) {
  const audioContext = menuAudio.context;
  if (!menuAudio.enabled || audioContext?.state !== 'running') return;
  const tone = audioContext.createOscillator();
  const volume = audioContext.createGain();
  const now = audioContext.currentTime;
  tone.type = 'sine';
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0.085, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
  tone.connect(volume).connect(audioContext.destination);
  tone.start(now);
  tone.stop(now + 0.19);
}

function showDice(value) {
  pips.forEach((pip, index) => { pip.hidden = !diceFaces[value - 1].includes(index); });
}

byId('less').addEventListener('click', () => { teams -= 1; renderTeams(); });
byId('more').addEventListener('click', () => { teams += 1; renderTeams(); });
categoryList.addEventListener('change', renderCategories);
byId('minutes').addEventListener('input', updateBoardPreview);
byId('shuffle-board').addEventListener('click', shuffleBoardPreview);
byId('toggle-all').addEventListener('click', () => {
  const enable = !allGeneralCategoriesSelected();
  categoryInputs.forEach((input, index) => {
    if (!categories[index].adult || !enable) input.checked = enable;
  });
  renderCategories();
});
setup.addEventListener('change', () => {
  renderDuration();
  const adult = categoryInputs[categories.findIndex(({ adult }) => adult)];
  adult.disabled = setup.elements.difficulty.value === 'Fácil';
  if (adult.disabled) adult.checked = false;
  renderCategories();
});
const menuAudio = createTriviaAudio(true, (enabled, audioContext) => {
  sound.setAttribute('aria-pressed', String(enabled));
  byId('sound-label').textContent = enabled
    ? audioContext?.state === 'running' ? 'Sonido activo' : 'Sonido listo'
    : 'Sonido desactivado';
  background(audioContext, enabled && audioContext?.state === 'running' ? { track: 'pixelland.mp3', volume: .26 } : null);
}, [sound]);
menuAudio.setEnabled(true);
sound.addEventListener('click', async () => {
  if (menuAudio.enabled && menuAudio.context?.state !== 'running') await menuAudio.unlock();
  else await menuAudio.setEnabled(!menuAudio.enabled);
  if (menuAudio.enabled) playTone(620);
});
roll.addEventListener('click', () => {
  roll.disabled = true;
  die.classList.add('rolling');
  playTone(380);
  const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520;
  window.setTimeout(() => {
    const result = 1 + Math.floor(Math.random() * 6);
    showDice(result);
    die.classList.remove('rolling');
    roll.disabled = false;
    roll.innerHTML = `Salió ${result} · Tirar otra vez <span aria-hidden="true">↗</span>`;
    byId('roll-result').textContent = `El dado mostró ${result}.`;
    playTone(500 + result * 40);
  }, delay);
});
setup.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (creatingRoom) return;
  const selected = selectedCategories();
  if (!selected.length) return;
  const duration = setup.elements.duration.value;
  const minutes = Number(duration === 'custom' ? byId('minutes').value : duration);
  const start = byId('start');
  const status = byId('setup-status');
  creatingRoom = true;
  start.disabled = true;
  status.hidden = false;
  status.textContent = 'Creando sala…';
  try {
    const response = await fetch('salas', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        capacity: teams,
        participation: setup.elements.participation.value,
        minutes,
        difficulty: setup.elements.difficulty.value,
        gameMode: setup.elements.gameMode.value,
        timerMode: setup.elements.timerMode.value,
        categories: selected.map(({ name }) => name),
        layout: setup.elements.layout.value,
        layoutSeed: setup.elements.layout.value === 'random' ? randomLayoutSeed : undefined,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('No se pudo crear la sala. Intenta de nuevo.');
    const { code, hostKey } = await response.json();
    sessionStorage.setItem(`trivia-host-${code}`, hostKey);
    location.assign(`sala.html?codigo=${encodeURIComponent(code)}&modo=anfitrion`);
  } catch (error) {
    creatingRoom = false;
    status.textContent = location.protocol === 'file:'
      ? 'Abre el juego desde Laragon para crear una sala.'
      : error.message || 'No se pudo conectar con la sala.';
    start.disabled = !selectedCategories().length;
  }
});

renderTeams();
renderCategories();
renderDuration();
showDice(5);

const ranking = byId('ranking');
const monthInput = byId('ranking-month');
let rankingRequest = 0;

async function loadRanking(month = '') {
  const version = ++rankingRequest;
  const status = byId('ranking-status');
  const list = byId('ranking-teams');
  status.textContent = 'Cargando victorias…';
  list.replaceChildren();
  try {
    const params = new URLSearchParams();
    if (month) params.set('mes', month);
    const response = await fetch(`ranking?${params}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (version !== rankingRequest) return;
    monthInput.value = result.month;
    status.textContent = result.teams.length ? '' : 'Aún no hay victorias registradas en este mes.';
    list.replaceChildren(...result.teams.map((team) => {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      const wins = document.createElement('span');
      name.textContent = team.name;
      wins.textContent = `${team.wins} ${team.wins === 1 ? 'victoria' : 'victorias'}`;
      row.append(name, wins);
      return row;
    }));
  } catch {
    if (version === rankingRequest) status.textContent = 'No se pudo cargar el ranking. Intenta de nuevo.';
  }
}

byId('open-ranking').addEventListener('click', () => {
  ranking.showModal();
  loadRanking();
});
monthInput.addEventListener('change', () => loadRanking(monthInput.value));
