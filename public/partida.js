'use strict';

const categoryIcons = {
  Historia: '⌛', Química: '⚗', Matemáticas: 'π', Español: 'Ñ',
  Música: '♫', Películas: '▷', Geografía: '◎', Ingenio: '✧', Deportes: '⚑', '+18': '18+', '?': '?', Salida: '↗',
};
const categoryColors = {
  Historia: '#ffc36b', Química: '#78e5b7', Matemáticas: '#a993ff', Español: '#ff9b99',
  Música: '#ff91dc', Películas: '#ffdb7d', Geografía: '#7dd9ff', Ingenio: '#ffd2ee', Deportes: '#92e9d6', '+18': '#ff899e', '?': '#e1adff', Salida: '#f0dcff',
};
const diceSymbols = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const sounds = {
  dice: [[210, 0], [310, .09], [250, .18], [430, .31]],
  step: [[520, 0], [720, .055]],
  back: [[390, 0], [260, .07]],
  jump: [[300, 0]], back_jump: [[230, 0]],
  wrong: [[300, 0], [215, .15], [140, .31]],
  correct: [[440, 0], [554, .10], [660, .20], [880, .32]],
  steal: [[370, 0], [740, .10], [920, .22]],
  maze_rebuild: [[180, 0], [260, .08], [390, .16], [520, .26], [740, .38], [990, .52], [660, .68]],
  mystery: [[330, 0], [495, .12], [825, .25]],
  attention: [[700, 0], [700, .21], [1050, .43]],
  duel: [[330, 0], [440, .13], [659, .25], [880, .40]],
  duel_win: [[440, 0], [554, .13], [659, .27], [880, .41]],
  simon_0: [[440, 0]], simon_1: [[554, 0]], simon_2: [[660, 0]], simon_3: [[784, 0]],
  planet_pop: [[230, 0], [92, .06], [660, .18], [988, .3]],
  countdown: [[650, 0]],
  question_tick: [[880, 0], [620, .09]],
  start: [[880, 0], [1175, .12]],
  victory: [[392, 0], [494, .17], [587, .34], [784, .51], [587, .72], [784, .91],
    [494, 1.13], [659, 1.13], [988, 1.13], [523, 1.52], [659, 1.52], [1047, 1.52]],
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let shownVersion;
let gameClock;
let diceTimer;
let lastStartNumber;

function playGameSound(cue) {
  if(window.triviaPauseActive)return;
  const audioEngine = gameAudio.context;
  if (!gameAudio.enabled || audioEngine?.state !== 'running' || !sounds[cue]) return;
  for (const [frequency, delay] of sounds[cue]) {
    const start = audioEngine.currentTime + delay;
    const tone = audioEngine.createOscillator();
    const gain = audioEngine.createGain();
    tone.type = cue === 'wrong' ? 'triangle' : 'sine';
    tone.frequency.value = frequency;
    if(cue === 'jump' || cue === 'back_jump') {
      tone.type='triangle';tone.frequency.setValueAtTime(frequency,start);
      tone.frequency.exponentialRampToValueAtTime(frequency*2.1,start+.055);
      tone.frequency.exponentialRampToValueAtTime(frequency*.72,start+.14);
    }
    gain.gain.setValueAtTime(.001, start);
    gain.gain.exponentialRampToValueAtTime(.085, start + .018);
    gain.gain.exponentialRampToValueAtTime(.001, start + .14);
    tone.connect(gain).connect(audioEngine.destination);
    tone.start(start);
    tone.stop(start + .15);
  }
}

const gameSoundControls = [el('game-sound'), el('lobby-sound')];
const gameAudio = createTriviaAudio(asHost, (enabled, context) => {
  for (const control of gameSoundControls) {
    control.setAttribute('aria-pressed', String(enabled));
    control.textContent = enabled
      ? context?.state === 'running' ? '♪ Sonido activo' : '♪ Sonido listo'
      : '♪ Activar sonido';
  }
  syncGameBackground();
}, gameSoundControls);

function setGameAudio(enabled) {
  return gameAudio.setEnabled(enabled);
}

function syncGameBackground() {
  if(room?.game?.paused||window.triviaPauseAudioSuspended)return;
  const context = gameAudio.context;
  background(context, gameAudio.enabled && context?.state === 'running' ? backgroundScene(room) : null);
}

setGameAudio(asHost);
for (const control of gameSoundControls) {
  control.addEventListener('click', async () => {
    if (gameAudio.enabled && gameAudio.context?.state !== 'running') await gameAudio.unlock();
    else await setGameAudio(!gameAudio.enabled);
    if (gameAudio.enabled) playGameSound('step');
  });
}

let visibleBoardLayout;

function makeBoard(game) {
  const christmasMap = new Date().getMonth() === 11;
  el('game-map').classList.toggle('christmas-map', christmasMap);
  const christmasColors = ['#d94b62','#2da875','#f1c75b','#f5f0df','#c94b4b','#56b9d1','#e58bb8','#9a75d5'];
  const board = el('game-board');
  const layout = triviaBoardLayout(game.board.length, game.layoutSeed ?? null);
  visibleBoardLayout = layout;
  const { cells, heights, tileWidth, tileWidths } = layout;
  board.style.setProperty('--game-tile-width', `${tileWidth}%`);
  board.style.setProperty('--tile-icon-scale', Math.min(1, tileWidth / 6));
  board.replaceChildren(...game.board.map((category, index) => {
    const [x, y] = cells[index];
    const tile = document.createElement('li');
    tile.className = 'game-tile';
    tile.style.left = `${100 * x / circuitWidth}%`;
    tile.style.top = `${100 * y / circuitHeight}%`;
    const width = tileWidths?.[index] ?? tileWidth;
    tile.style.setProperty('--game-tile-width', `${width}%`);
    tile.style.setProperty('--tile-icon-scale', Math.min(1, width / 6));
    tile.style.setProperty('--platform-height', `${100 * heights[index] / (width * 10)}%`);
    tile.style.zIndex = Math.round(y);
    const goal = index === game.board.length - 1;
    tile.classList.toggle('goal', goal);
    tile.style.setProperty('--tile', goal ? '#d5ff71' : category === 'Duelo' ? '#ffb171' : christmasMap ? christmasColors[index % christmasColors.length] : categoryColors[category]);
    const description = category === '?' ? 'Incógnita' : category;
    tile.title = index === 0 ? 'Salida' : goal ? `Meta · ${description}` : `Casilla ${index} · ${description}`;
    const face = document.createElement('span');
    face.className = 'tile-face floating-face';
    face.dataset.index = index === 0 ? '0' : goal ? '' : String(index);
    face.textContent = goal ? '⚑' : category === 'Duelo' ? '⚔' : categoryIcons[category];
    face.setAttribute('aria-label', tile.title);
    const tokens = document.createElement('div');
    tokens.className = 'game-tokens';
    tile.append(face, tokens);
    return tile;
  }));
}

function movingPieceWidth(tileWidth) {
  return Math.min(32, tileWidth * .63);
}

function animateToken(token, tiles, from, to, delay, game, withSound, stage) {
  const steps = Math.abs(to - from);
  if (!steps) return;
  const duration = Math.min(game.hopMs, game.hopLimitMs / steps);
  if (withSound) {
    for (let step = 1; step <= steps; step++) {
      triviaPauseTimeout(() => {
        if (shownVersion === game.version) playGameSound(to < from ? 'back_jump' : 'jump');
      }, delay + (step - 1) * duration);
    }
  }
  if (reducedMotion.matches) return;

  const destination = tiles[to].getBoundingClientRect();
  const destinationSize = movingPieceWidth(destination.width);
  const direction = Math.sign(to - from);
  const frames = [];
  for (let step = 0; step <= steps; step++) {
    const cell = tiles[from + step * direction].getBoundingClientRect();
    const x = cell.left + cell.width / 2 - destination.left - destination.width / 2;
    const y = cell.top + cell.height * .28 - destination.top - destination.height * .28;
    const scale = movingPieceWidth(cell.width) / destinationSize;
    const landing = `translate(${x}px,${y}px) scale(${scale})`;
    if (step > 0) {
      const index = from + step * direction;
      const previous = index - direction;
      const previousCell = tiles[previous].getBoundingClientRect();
      const previousScale = movingPieceWidth(previousCell.width) / destinationSize;
      const vertices = visibleBoardLayout.turns[Math.min(index, previous)];
      const path = [visibleBoardLayout.cells[previous], ...(direction > 0 ? vertices : [...vertices].reverse()), visibleBoardLayout.cells[index]];
      const distances = [0];
      for (let i = 1; i < path.length; i++) {
        distances.push(distances[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
      }
      const length = distances.at(-1);
      const stops = [...new Set([...distances.slice(1, -1), length / 2])]
        .filter((stop) => stop > 1e-6 && stop < length - 1e-6)
        .sort((a, b) => a - b);
      const [targetX, targetY] = visibleBoardLayout.cells[to];
      let segment = 1;
      for (const stop of stops) {
        while (distances[segment] < stop) segment++;
        const fraction = stop / length;
        const ratio = (stop - distances[segment - 1]) / (distances[segment] - distances[segment - 1] || 1);
        const [ax, ay] = path[segment - 1], [bx, by] = path[segment];
        const dx = (ax + (bx - ax) * ratio - targetX) * stage.width / circuitWidth;
        const lift = Math.sin(Math.PI * fraction);
        const hopHeight = Math.min(20, (previousCell.width + cell.width) * .21);
        const dy = (ay + (by - ay) * ratio - targetY) * stage.height / circuitHeight - hopHeight * lift;
        const hopScale = (previousScale + (scale - previousScale) * fraction) * (1 + .09 * lift);
        frames.push({ transform: `translate(${dx}px,${dy}px) scale(${hopScale})`, offset: (step - 1 + .82 * fraction) / steps });
      }
      frames.push({ transform: landing, offset: (step - .18) / steps });
    }
    frames.push({ transform: landing, offset: step / steps });
  }
  token.animate(frames, { delay, duration: steps * duration, fill: 'backwards' });
}

function drawTeams(game, teams, animate = true) {
  resetBoardCamera();
  const tiles = el('game-board').children;
  const overlay = el('board-motion');
  const movingTeams = el('moving-teams');
  overlay.replaceChildren();
  movingTeams.replaceChildren();
  const audibleTeam = game.movement ? game.turn
    : game.positions.findIndex((position, index) => position !== game.positionsBefore?.[index]);
  for (const tile of tiles) {
    tile.lastElementChild.replaceChildren();
    tile.classList.remove('own-position');
  }
  // Render banners before measuring: adding them shifts the entire board on phones.
  teams.forEach((team,index)=>{
    const target=game.positions[index];
    const from=game.movement&&index===game.turn?game.movement.from:game.positionsBefore?.[index]??target;
    if(!animate||from===target)return;
    const label = document.createElement('span');
    label.className = 'moving-team';
    label.append(pieceBadge(team.piece), `${team.name} · ${target < from ? 'Retrocede' : 'Avanza'}`);
    movingTeams.append(label);
  });
  const stage=overlay.getBoundingClientRect();
  let cameraMove;
  teams.forEach((team, index) => {
    const target = game.positions[index];
    if (team.mine) tiles[target].classList.add('own-position');
    const token = pieceBadge(team.piece);
    token.title = team.name;
    const rolling = game.movement && index === game.turn;
    const from = rolling ? game.movement.from : game.positionsBefore?.[index] ?? target;
    if (!animate || from === target) {
      tiles[target].lastElementChild.append(token);
      return;
    }
    const destination = tiles[target].getBoundingClientRect();
    const marker = document.createElement('div');
    marker.className = 'motion-marker';
    if (new Date().getMonth() === 11) marker.classList.add(target < from ? 'christmas-reverse' : 'christmas-advance');
    marker.style.width = `${100 * movingPieceWidth(destination.width) / stage.width}%`;
    marker.style.left = `${100 * (destination.left - stage.left + destination.width / 2) / stage.width}%`;
    marker.style.top = `${100 * (destination.top - stage.top + destination.height * .28) / stage.height}%`;
    marker.append(token);
    overlay.append(marker);
    const delay = rolling ? Math.max(0, 850 - (game.serverTime - game.movement.started)) : 380;
    animateToken(marker, tiles, from, target, delay, game, index === audibleTeam, stage);
    if(index === audibleTeam) cameraMove={from,to:target,delay};
  });

  if(cameraMove) zoomBoardMovement(game,tiles,stage,cameraMove);
  el('game-teams').replaceChildren(...teams.map((team, index) => {
    const row = document.createElement('li');
    row.className = 'team-row';
    const name = document.createElement('strong');
    name.textContent = team.name;
    const status = document.createElement('span');
    status.className = 'team-status';
    const { hint, rush } = game.bonuses[index];
    status.textContent = [
      game.positions[index] === 0 ? 'Salida' : `Casilla ${game.positions[index]}`,
      team.mine && 'Tu equipo',
      hint && 'Pista', rush && '5 s',
    ].filter(Boolean).join(' · ');
    row.append(pieceBadge(team.piece), name, status);
    return row;
  }));
}

let phoneMapExpanded = true;

function updatePhoneMap(room, draw = false) {
  const map = el('game-map');
  const toggle = el('phone-map-toggle');
  const available = !room.host && room.game.phase !== 'finished' && room.teams.some((team) => team.mine);
  const moving = ['moving','reverting','result_move'].includes(room.game.phase);
  toggle.hidden = !available || moving;
  map.hidden = !available || (!phoneMapExpanded && !moving);
  map.classList.toggle('phone-map', available);
  toggle.setAttribute('aria-expanded', String(available && (phoneMapExpanded || moving)));
  toggle.textContent = phoneMapExpanded ? 'Ocultar mapa' : 'Mostrar mapa y posiciones';
  if (draw && !map.hidden) {
    if (!el('game-board').children.length) makeBoard(room.game);
    drawTeams(room.game, room.teams, false);
  }
}

el('phone-map-toggle').addEventListener('click', () => {
  if (!room?.game || room.host) return;
  phoneMapExpanded = !phoneMapExpanded;
  updatePhoneMap(room, true);
});

function showGameDie(game, host, ownRoll) {
  const die = el('game-die');
  clearInterval(diceTimer);
  die.hidden = game.phase !== 'moving' || (!host && !ownRoll);
  if (die.hidden) return;
  el(host ? 'map-die-slot' : 'panel-die-slot').append(die);
  const face = diceSymbols[(game.die ?? 5) - 1];
  die.textContent = face;
  die.setAttribute('aria-label', game.die ? `El dado mostró ${game.die}` : 'Dado');
  if (game.phase !== 'moving' || reducedMotion.matches) return;

  const duration = Math.max(180, 680 - (game.serverTime - game.movement.started));
  die.animate([
    { transform: 'translateY(0) rotate(-20deg)' },
    { transform: 'translateY(-24px) rotate(145deg) scale(.85)' },
    { transform: 'translateY(0) rotate(360deg)' },
  ], { duration, easing: 'ease-out' });
  const started = triviaAnimationTime();
  let faceIndex = 0;
  diceTimer = setInterval(() => {
    if(window.triviaPauseActive)return;
    if (triviaAnimationTime() - started >= duration) {
      clearInterval(diceTimer);
      die.textContent = face;
      return;
    }
    die.textContent = diceSymbols[faceIndex++ % diceSymbols.length];
  }, 65);
}

function renderVerdict(verdict) {
  const badge = el('game-verdict');
  badge.hidden = !verdict;
  if (badge.dataset.verdict === (verdict ?? '')) return;
  badge.dataset.verdict = verdict ?? '';
  if (!verdict) return;
  const correct = verdict === 'correct';
  el('verdict-symbol').textContent = correct ? '✓' : '×';
  el('verdict-label').textContent = correct ? '¡Acierto!' : '¡Falló!';
}

let clueStarting = false;
let lastClueNumber;
let clueStopTimer;

function cluePlayer(clue) {
  return el(clue.type === 'video' ? 'clue-video' : 'clue-audio');
}

function stopCluePlayers() {
  clearTimeout(clueStopTimer);
  for (const id of ['clue-audio', 'clue-video']) el(id).pause();
}

function syncCluePlayback(game) {
  const clue = game.clue;
  const player = cluePlayer(clue);
  const offset = (clue.offset ?? 0) / 1000;
  const remaining = Math.max(0, game.deadline - game.serverTime);
  if (!remaining) return;
  const position = offset + Math.max(0, clue.duration - remaining) / 1000;
  player.currentTime = position;
  clearTimeout(clueStopTimer);
  clueStopTimer = setTimeout(stopCluePlayers, remaining);
  const playUntil = Date.now() + remaining;
  player.play().then(() => {
    if (room?.game?.version !== game.version || Date.now() >= playUntil) {
      if (room?.game?.phase !== 'clue' || room.game.version === game.version) player.pause();
      return;
    }
    if (clue.type === 'video') player.hidden = false;
    el('clue-start').hidden = true;
  }).catch(() => {
    if (room?.game?.version !== game.version) return;
    el('clue-start').hidden = false;
    el('clue-start').textContent = 'Reproducir aquí';
    el('clue-status').textContent = 'Toca «Reproducir aquí» para habilitar la pista en este dispositivo.';
  });
}

for (const id of ['clue-audio', 'clue-video']) {
  el(id).addEventListener('timeupdate', (event) => {
    const clue = room?.game?.clue;
    const player = event.currentTarget;
    if (!clue?.src || room.game.phase !== 'clue' || player !== cluePlayer(clue)) return;
    if (player.currentTime >= ((clue.offset ?? 0) + clue.duration) / 1000) player.pause();
  });
}

function renderClue(room) {
  const { game } = room;
  const clue = game.clue;
  const image = el('clue-image');
  const video = el('clue-video');
  const start = el('clue-start');
  const review = game.phase === 'clue_review';
  const counting = game.phase === 'clue_countdown';
  el('game-clue').hidden = !clue;
  el('clue-continue').hidden = !(review && clue?.canPresent);
  el('clue-countdown').hidden = !counting;
  if (!counting) lastClueNumber = undefined;
  stopCluePlayers();
  if (!clue) {
    image.hidden = true;
    image.removeAttribute('src');
    video.hidden = true;
    for (const player of [el('clue-audio'), video]) {
      if (!player.hasAttribute('src')) continue;
      player.removeAttribute('src');
      player.load();
    }
    return;
  }

  const active = game.phase === 'clue';
  const visual = clue.type === 'image';
  if (clue.src) {
    const media = visual ? image : cluePlayer(clue);
    const offset = (clue.offset ?? 0) / 1000;
    const source = visual ? clue.src : `${clue.src}#t=${offset},${offset + clue.duration / 1000}`;
    if (media.getAttribute('src') !== source) media.src = source;
  }
  image.hidden = !visual || (!active && !clue.withQuestion);
  video.hidden = true;
  el('clue-wave').hidden = clue.type !== 'audio' || !active;
  el('clue-seconds').hidden = !active && !review;
  start.hidden = !clue.canPresent || (active || counting);
  start.textContent = visual ? 'Mostrar imagen' : review ? 'Repetir pista' : 'Reproducir pista';
  if (clue.withQuestion) {
    el('clue-status').textContent = '';
  } else if (review) {
    el('clue-status').textContent = clue.canPresent ? 'Puedes repetir o ir a la pregunta.' : 'Esperando la pregunta.';
  } else if (counting) {
    el('clue-status').textContent = 'La pista empieza en…';
  } else if (active) {
    el('clue-status').textContent = visual ? 'Memoriza los detalles.' : 'Pista en reproducción.';
    if (!visual && clue.src) syncCluePlayback(game);
  } else {
    el('clue-status').textContent = clue.canPresent ? 'Presenta la pista cuando todos estén listos.' : 'Esperando al equipo en turno.';
  }
}

el('clue-start').addEventListener('click', async () => {
  if (clueStarting || busy || !room?.game?.clue?.canPresent) return;
  const { game } = room;
  const button = el('clue-start');
  const visual = game.clue.type === 'image';
  if (game.phase === 'clue') {
    syncCluePlayback(game);
    return;
  }
  if (!visual) gameAudio.unlock();
  clueStarting = true;
  button.disabled = true;
  try {
    if (visual) await el('clue-image').decode();
    await mutate('turno', 'POST', { action: 'clue', version: game.version });
  } catch {
    el('clue-status').textContent = 'No se pudo abrir la pista. Intenta de nuevo.';
  } finally {
    clueStarting = false;
    button.disabled = false;
  }
});

el('clue-continue').addEventListener('click', () => {
  if (!busy && room?.game?.phase === 'clue_review' && room.game.clue?.canPresent) {
    mutate('turno', 'POST', { action: 'clue_continue', version: room.game.version });
  }
});

function celebrate() {
  const confetti = el('victory-confetti');
  if (reducedMotion.matches) return;
  confetti.hidden = false;
  const colors = ['#d5ff71', '#ff92d1', '#a993ff', '#78e5b7', '#ffc36b'];
  confetti.replaceChildren(...Array.from({ length: 54 }, (_, index) => {
    const flake = document.createElement('i');
    flake.style.setProperty('--x', `${Math.random() * 100}%`);
    flake.style.setProperty('--drift', `${Math.random() * 140 - 70}px`);
    flake.style.setProperty('--fall', `${2.5 + Math.random() * 2.7}s`);
    flake.style.setProperty('--delay', `${Math.random() * 1.5}s`);
    flake.style.setProperty('--flake', colors[index % colors.length]);
    return flake;
  }));
  setTimeout(() => { confetti.hidden = true; confetti.replaceChildren(); }, 6900);
}

const mysteryEffects = {
  pista: { title: 'Pista', icon: '✦' },
  reloj: { title: 'Contra reloj', icon: '5' },
  avance: { title: 'Impulso', icon: '↑' },
  retroceso: { title: 'Resbalón', icon: '↓' },
  cambio: { title: 'Cambio de lugar', icon: '→', extra: '←' },
};

function renderMystery(game) {
  const effect = mysteryEffects[game.mysteryEffect];
  const card = el('mystery-effect');
  card.hidden = !effect;
  if (!effect) {
    delete card.dataset.effect;
    return false;
  }
  if (card.dataset.effect !== game.mysteryEffect) {
    card.dataset.effect = game.mysteryEffect;
    el('mystery-icon').textContent = effect.icon;
    el('mystery-icon-extra').textContent = effect.extra ?? '';
    el('mystery-icon-extra').hidden = !effect.extra;
    el('mystery-name').textContent = effect.title;
  }
  el('mystery-detail').textContent = game.message.replace(/^❔\s*/, '');
  return true;
}

function renderGame(room) {
  if(renderGamePause(room)){clearInterval(gameClock);return;}
  const game = room.game;
  const { phase, version, question, canRoll, canAnswer, canSteal, canVote } = game;
  const canChoose = canAnswer || canVote;
  const attention = phase === 'attention' || phase === 'steal_ready';
  const starting = phase === 'countdown';
  const isHost = room.host;
  el('game').hidden = false;
  const showMap = (isHost || room.teams.some(team=>team.mine)) && ['moving', 'reverting', 'result_move'].includes(phase);
  if (window.triviaScreenPrepare) window.triviaScreenPrepare(room);
  const focused = isHost && !showMap && Boolean(question);
  if(!showMap)resetBoardCamera();
  if (isHost) el('game-map').hidden = !showMap;
  else updatePhoneMap(room);
  el('game').classList.toggle('question-focus', focused);
  el('game').classList.toggle('christmas-question', new Date().getMonth() === 11);
  el('game').classList.toggle('board-focus', showMap);
  el('game').classList.toggle('clue-focus', Boolean(game.clue));
  el('start-countdown').hidden = !starting;
  el('game-clock').hidden = phase === 'finished' || starting;
  const clockOffset = game.serverTime - Date.now();
  const updateClock = () => {
    const now = Date.now() + clockOffset;
    if (starting) {
      const number = Math.max(1, Math.min(5, Math.ceil((game.deadline - now) / 1000)));
      if (number !== lastStartNumber) {
        lastStartNumber = number;
        const digit = el('start-countdown-number');
        digit.textContent = String(number);
        if (!reducedMotion.matches) digit.animate([{ transform: 'scale(.78)' }, { transform: 'scale(1)' }], 290);
        playGameSound('countdown');
      }
    }
    const seconds = Math.max(0, Math.ceil((game.ends - (phase==='duel_instructions'?game.serverTime:now)) / 1000));
    el('game-clock').textContent = game.timerMode === 'map' ? 'Sin límite' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const timed = ['question', 'steal', 'steal_answer', 'duel_ready', 'duel'].includes(phase);
    el('turn-clock').hidden = !timed;
    if (timed && game.duel?.type === 'simon' && phase === 'duel') el('turn-clock').hidden = true;
    if (timed) el('turn-clock').textContent = `${Math.max(0, Math.ceil((game.deadline - now) / 1000))} s`;
    updateQuestionWarning(game, now);
    if (attention) el('phone-count').textContent = `Opciones en ${Math.max(1, Math.ceil((game.deadline - now) / 1000))}…`;
    if (phase === 'clue_countdown') {
      const number = Math.max(1, Math.min(3, Math.ceil((game.deadline - now) / 1000)));
      if (number !== lastClueNumber) {
        lastClueNumber = number;
        el('clue-countdown').textContent = String(number);
        playGameSound('countdown');
      }
    }
    if (phase === 'clue' || phase === 'clue_review') {
      const remaining = Math.max(0, Math.ceil((game.deadline - now) / 1000));
      el('clue-seconds').textContent = `${remaining} s`;
      if (!remaining) {
        el('clue-image').hidden = true;
        el('clue-wave').hidden = true;
        el('clue-video').hidden = true;
        stopCluePlayers();
      }
    }
  };
  clearInterval(gameClock);
  updateClock();
  if (phase !== 'finished') gameClock = setInterval(updateClock, 150);
  renderDuel(room);

  el('game-roll').hidden = !canRoll;
  el('game-steal').hidden = !canSteal;
  el('game-roll').disabled = busy;
  el('game-steal').disabled = busy;
  for (const button of el('answers').children) {
    button.disabled = busy || Number(button.dataset.option) === game.disabled;
  }
  renderTeamVotes(room);
  if (shownVersion === version) return;
  shownVersion = version;
  const showsMystery = renderMystery(game);
  renderVerdict(game.verdict ?? (phase === 'steal' ? 'wrong' : null));
  renderClue(room);
  updateClock();

  const turnName = room.teams[game.turn].name;
  const actor = game.thief === null ? turnName : room.teams[game.thief].name;
  const answering = phase === 'question' || phase === 'steal_answer';
  const actorIndex = game.thief ?? game.turn;
  const announcePhone = (attention || answering) && (isHost || room.teams[actorIndex].mine);
  el('phone-alert').hidden = !announcePhone;
  el('phone-alert').classList.toggle('phone-ready', answering);
  el('phone-instruction').textContent = isHost ? `${actor}, mira tu celular` : canVote ? '¡Ayuda a tu capitán: vota!' : '¡Te toca responder!';
  el('phone-count').hidden = !attention;
  const winningNames = game.winners.map((index) => room.teams[index].name).join(' · ');
  const titles = {
    countdown: '',
    roll: canRoll ? '¡Tira el dado!' : `Turno de ${turnName}`,
    moving: `${turnName} tiró el dado`,
    clue_ready: game.clue?.type === 'image' ? 'Reto de observación' : game.clue?.type === 'video' ? 'Reto de video' : 'Reto de audio',
    clue_countdown: 'Prepárense para la pista',
    clue: game.clue?.type === 'image' ? '¡Observa la escena!' : game.clue?.type === 'video' ? '¡Mira el clip!' : '¡Escucha con atención!',
    clue_review: 'Pista terminada',
    attention: 'Tu turno está por comenzar',
    duel_instructions: 'Prepárate para el duelo',
    duel_ready: '¡Casilla de duelo!',
    duel: ({ words: 'Sopa de letras', jigsaw: 'Rompecabezas', hangman: 'Ahorcado', planet: 'Estalla el planeta', simon: 'Simón', rope: 'Salta la cuerda', maze: 'Escape del Rift', runner: game.duel?.runner?.track?.mode === 'rift' ? 'El Rift te persigue' : 'Carrera al Revés' })[game.duel?.type] ?? 'Encuentra las diferencias',
    steal_ready: `${actor} tomó el robo`,
    reverting: `${turnName} vuelve a su casilla`,
    result_move: game.duel ? 'Resultado del duelo' : game.cue === 'mystery' ? '¡Casilla incógnita!' : 'Resultado del robo',
    question: canVote ? 'Opina para tu equipo' : canAnswer ? 'Elige tu respuesta' : `Responde ${turnName}`,
    steal: '¡Oportunidad de robo!',
    steal_answer: canVote ? 'Ayuda con el robo' : canAnswer ? 'Responde el robo' : `Robo de ${actor}`,
    result: game.duel ? 'Resultado del duelo' : game.message?.startsWith('❔') ? '¡Casilla incógnita!' : 'Resultado del turno',
    finished: game.winners.length > 1 ? '¡Empate!' : '¡Tenemos ganador!',
  };
  el('game-title').textContent = showsMystery || (focused && phase === 'question') || (attention && announcePhone) ? '' : titles[phase];
  el('game-category').textContent = showsMystery ? '' : game.duel ? 'DUELO' : game.cue === 'mystery' ? 'CASILLA INCÓGNITA'
    : focused && phase === 'question' ? `${question.category} · ${turnName}` : question?.category ?? 'TRIVIA RIFT';
  el('game-question').textContent = phase === 'finished' ? winningNames : showMap ? '' : question?.prompt ?? '';
  el('game-message').textContent = showsMystery ? '' : phase === 'finished'
    ? 'Partida terminada.'
    : game.message ?? (phase === 'roll' && !canRoll ? 'Esperando la tirada del equipo en turno.' : '');
  el('game-correct').hidden = phase !== 'result' || (!game.correctText && !game.correctImage);
  el('correct-answer').textContent = game.correctText ?? '';
  const correctPicture = el('correct-image');
  correctPicture.hidden = phase !== 'result' || !game.correctImage;
  if (correctPicture.hidden) correctPicture.removeAttribute('src');
  else correctPicture.src = game.correctImage;
  const panel = el('game-panel');
  panel.classList.toggle('mystery-reveal', game.message?.startsWith('❔') ?? false);
  panel.classList.toggle('wrong-reveal', game.cue === 'wrong');
  panel.classList.toggle('correct-reveal', game.cue === 'correct');
  panel.classList.toggle('victory-panel', phase === 'finished');
  if (phase === 'finished') celebrate();
  playGameSound(phase === 'finished' ? 'victory' : game.cue);
  showGameDie(game, isHost, phase === 'moving' && room.teams[game.turn].mine);
  el('game-return').hidden = phase !== 'finished' || !isHost;
  el('play-again').hidden = phase !== 'finished' || isHost;

  const answers = el('answers');
  answers.classList.toggle('image-answers', canChoose && Boolean(question?.optionImages));
  answers.replaceChildren(...(canChoose ? question.options.map((answer, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer';
    button.dataset.option = String(index);
    const disabled = index === game.disabled;
    button.disabled = busy || disabled;
    const optionLabel = answer || `Opción ${'ABCD'[index]}`;
    const picture = question.optionImages?.[index];
    if (picture) {
      const image = document.createElement('img');
      image.src = picture;
      image.alt = '';
      image.decoding = 'async';
      button.append(image);
    }
    const label = document.createElement('span');
    const prefix = room.participation === 'captain' ? `${'ABCD'[index]}) ` : '';
    label.textContent = prefix + (disabled ? `${optionLabel} · Descartada` : optionLabel);
    button.append(label);
    if (disabled) button.classList.add('discarded');
    button.addEventListener('click', () => canVote
      ? mutate('voto', 'POST', { option: index, version: room.game.version })
      : sendGameAction('answer', index));
    return button;
  }) : []));

  renderTeamVotes(room);
  if (showMap) {
    if (!el('game-board').children.length) makeBoard(game);
    drawTeams(game, room.teams);
  } else if (!isHost) updatePhoneMap(room, true);
  if (window.triviaScreenFit) window.triviaScreenFit();
}

function sendGameAction(action, option) {
  if (!room?.game || busy) return;
  mutate('turno', 'POST', { action, option, version: room.game.version });
}

el('game-roll').addEventListener('click', () => sendGameAction('roll'));
el('game-steal').addEventListener('click', () => sendGameAction('steal'));


function renderTeamVotes(room) {
  const game = room.game;
  const votes = game.teamVotes;
  const panel = el('team-votes');
  panel.hidden = !votes;
  if (!votes) return;
  const title = document.createElement('strong');
  title.textContent = game.canVote ? 'Tu opinión cuenta' : 'Opinión de tu equipo';
  const bars = document.createElement('div'); bars.className = 'vote-bars';
  votes.counts.forEach((count, index) => {
    const item = document.createElement('span');
    item.textContent = 'ABCD'[index] + ': ' + count;
    item.style.setProperty('--fill', (votes.total ? count / votes.total * 100 : 0) + '%');
    bars.append(item);
  });
  const hint = document.createElement('p'); hint.className = 'hint';
  hint.textContent = game.canVote
    ? votes.mine === null ? 'Elige una opción. El capitán enviará la respuesta final.' : 'Opinión enviada: ' + 'ABCD'[votes.mine] + '. Puedes cambiarla mientras siga el tiempo.'
    : votes.total + ' de ' + votes.members + ' compañeros votaron. Tú decides la respuesta final.';
  panel.replaceChildren(title, bars, hint);
  for (const button of el('answers').children) {
    const selected = game.canVote && Number(button.dataset.option) === votes.mine;
    button.classList.toggle('vote-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
}

let questionWarningKey;
let questionWarningTicks = new Set();
function updateQuestionWarning(game, now) {
  const key = game.version + ':' + game.deadline;
  if (key !== questionWarningKey) { questionWarningKey = key; questionWarningTicks.clear(); }
  const remaining = Math.max(0, Math.ceil((game.deadline - now) / 1000));
  const urgent = ['question', 'steal_answer'].includes(game.phase) && remaining > 0 && remaining <= 5;
  el('game-panel').classList.toggle('question-urgent', urgent);
  el('turn-clock').classList.toggle('question-urgent-clock', urgent);
  if (urgent && !questionWarningTicks.has(remaining)) {
    questionWarningTicks.add(remaining);
    playGameSound('question_tick');
  }
}

let boardCameraAnimation;
function resetBoardCamera() {
  boardCameraAnimation?.cancel();boardCameraAnimation=null;
  const camera=el('board-camera');if(camera)camera.style.transform='';
}

function boardCameraTransform(x,y,width,height,zoom) {
  return `translate(${width/2-x*zoom}px,${height/2-y*zoom}px) scale(${zoom})`;
}

function zoomBoardMovement(game,tiles,stage,{from,to,delay}) {
  if(reducedMotion.matches || from===to)return;
  const camera=el('board-camera');if(!camera || !stage.width || !stage.height)return;
  const steps=Math.abs(to-from),direction=Math.sign(to-from);
  const hop=Math.min(game.hopMs,game.hopLimitMs/steps);
  const phone=el('game-map').classList.contains('phone-map');
  const zoom=phone
    ? Math.min(3.8,Math.max(2.2,stage.width*.20/tiles[from].getBoundingClientRect().width))
    : Math.min(2.8,Math.max(1.7,stage.width*.13/tiles[from].getBoundingClientRect().width));
  const total=delay+steps*hop+650;
  const focus=index=>{
    const rect=tiles[index].getBoundingClientRect();
    return boardCameraTransform(rect.left+rect.width/2-stage.left,rect.top+rect.height*.28-stage.top,stage.width,stage.height,zoom);
  };
  const frames=[{transform:'translate(0px,0px) scale(1)',offset:0},
    {transform:focus(from),offset:Math.max(0,delay-70)/total}];
  for(let step=1;step<=steps;step++) {
    const index=from+step*direction,previous=index-direction;
    const vertices=visibleBoardLayout.turns[Math.min(index,previous)] ?? [];
    const path=[visibleBoardLayout.cells[previous],...(direction>0?vertices:[...vertices].reverse()),visibleBoardLayout.cells[index]];
    const lengths=[0];for(let i=1;i<path.length;i++)lengths.push(lengths[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
    for(let i=1;i<path.length-1;i++) {
      const fraction=lengths[i]/(lengths.at(-1)||1);
      frames.push({transform:boardCameraTransform(path[i][0]*stage.width/circuitWidth,path[i][1]*stage.height/circuitHeight,stage.width,stage.height,zoom),offset:(delay+(step-1+.82*fraction)*hop)/total});
    }
    frames.push({transform:focus(index),offset:(delay+(step-.18)*hop)/total});
    frames.push({transform:focus(index),offset:(delay+step*hop)/total});
  }
  frames.push({transform:focus(to),offset:(total-450)/total},{transform:'translate(0px,0px) scale(1)',offset:1});
  boardCameraAnimation=camera.animate(frames,{duration:total,easing:'linear',fill:'none'});
}

window.addEventListener('trivia:tv-resize', () => {
  if (typeof room !== 'undefined' && room?.game) { shownVersion = null; renderGame(room); }
});
