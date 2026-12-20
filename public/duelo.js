'use strict';

let currentDuel;
let markedSpots = '';
let duelWordBoard;
let duelJigsawBoard;
let duelHangmanBoard;
let duelPlanetRace;
let duelSimonBoard;
let duelRopeBoard;
let simonVersion;
let simonQueue = [];
let simonSending = false;
let shownDuelScores = '';

function sendDuelTap(x, y) {
  return sendDuelMove({ x, y });
}

async function sendDuelMove(selection) {
  if (busy || !room?.game?.duel?.canTap) return;
  busy = true;
  pollVersion++;
  const feedback = el('duel-feedback');
  try {
    const next = await request('/duelo', 'POST', { ...selection, version: room.game.version });
    render(next);
    if (next.game.phase === 'duel') {
      const messages = { hit: '¡Diferencia encontrada!', miss: 'Ahí no hay diferencia. Mira con calma.', repeat: 'Ya encontraste esa diferencia.' };
      if (next.game.duel.type === 'words') {
        Object.assign(messages, { hit: '¡Palabra encontrada!', miss: 'Esa selección no coincide.', repeat: 'Ya encontraste esa palabra.' });
      }
      if (next.game.duel.type === 'hangman') {
        Object.assign(messages, { hit: '¡Letra encontrada!', miss: 'Esa letra no está en la palabra.', repeat: 'Ya probaste esa letra.' });
        if (next.game.duel.hangman.mistakes >= next.game.duel.hangman.limit) {
          messages.miss = 'Agotaste tus intentos. Espera el resultado.';
        }
      }
      if (messages[next.duelTap]) feedback.textContent = messages[next.duelTap];
      feedback.dataset.tap = next.duelTap;
      if (next.duelTap === 'hit' || next.duelTap === 'swap' || next.duelTap === 'step') playGameSound('step');
    }
  } catch (error) {
    if (error.status !== 409) feedback.textContent = 'No se pudo registrar el toque. Intenta de nuevo.';
  } finally {
    busy = false;
  }
}

function createDuelPlanetRace(state) {
  const { duel } = state.game;
  const own = duel.teams.findIndex((team) => state.teams[team].mine);
  const target = duel.total;
  let pending = duel.scores[own] ?? 0;
  let confirmed = pending;
  let deadline = 0;
  let syncTimer;
  let ended = false;

  function active() {
    return !ended && room?.game?.phase === 'duel' && room.game.duel?.puzzle === duel.puzzle
      && room.game.duel.canTap && performance.now() < deadline;
  }

  function scheduleSync() {
    if (syncTimer || !active() || pending <= confirmed) return;
    syncTimer = setTimeout(sync, 85);
  }

  async function sync() {
    syncTimer = undefined;
    if (!active()) return;
    if (busy) {
      scheduleSync();
      return;
    }
    busy = true;
    pollVersion++;
    try {
      const next = await request('/duelo', 'POST', { presses: pending, version: room.game.version });
      render(next);
      if (next.game.phase === 'duel') el('duel-feedback').textContent = '';
    } catch (error) {
      if (error.status === 409) ended = true;
      else el('duel-feedback').textContent = 'Reconectando con el duelo…';
    } finally {
      busy = false;
      scheduleSync();
    }
  }

  const board = createPlanetRace(duel.teams.map((team) => state.teams[team].name), target, own < 0 ? null : () => {
    if (!active() || pending >= target) return;
    pending++;
    update(room.game, false);
    if (pending === target && !busy) {
      clearTimeout(syncTimer);
      void sync();
    } else {
      scheduleSync();
    }
  });

  function update(game, fromServer = true) {
    const scores = [...game.duel.scores];
    if (own >= 0 && game.phase === 'duel') {
      if (fromServer) deadline = performance.now() + Math.max(0, game.deadline - game.serverTime);
      confirmed = scores[own];
      pending = Math.max(pending, confirmed);
      scores[own] = Math.max(confirmed, Math.min(target - 1, pending));
    }
    board.update(scores, active() && pending < target);
  }

  return { node: board.node, update };
}

async function flushSimon() {
  if (simonSending) return;
  simonSending = true;
  try {
    while (simonQueue.length && room.game.version === simonVersion && room.game.phase === 'duel') {
      if (busy) {
        setTimeout(flushSimon, 40);
        return;
      }
      const version = simonVersion;
      const light = simonQueue.shift();
      busy = true;
      pollVersion++;
      try {
        render(await request('/duelo', 'POST', { version, light }));
      } catch {
        simonQueue = [];
        el('duel-feedback').textContent = 'No se pudo registrar el toque.';
      } finally {
        busy = false;
      }
    }
  } finally {
    simonSending = false;
  }
}

function renderSimon(state, container) {
  const { game } = state;
  const duel = game.duel;
  container.hidden = !duel?.simon;
  if (container.hidden) {
    duelSimonBoard?.destroy();
    duelSimonBoard = null;
    simonQueue = [];
    return;
  }
  const round = duel.simon;
  const own = duel.teams.findIndex((team) => state.teams[team].mine);
  if (simonVersion !== game.version) {
    simonVersion = game.version;
    simonQueue = [];
  }
  if (round.failed[own]) simonQueue = [];
  if (!duelSimonBoard) {
    duelSimonBoard = createSimonBoard((light) => {
      const current = room.game.duel.simon;
      if (simonQueue.length + Number(simonSending) + current.progress[own] >= room.game.duel.total) return false;
      if (current.failed[own]) return false;
      simonQueue.push(light);
      void flushSimon();
    }, (light) => playGameSound(`simon_${light}`), () => Boolean(room.host && gameAudio.enabled && gameAudio.context?.state === 'running'));
    container.replaceChildren(duelSimonBoard.node);
  }
  const offset = Date.now() - game.serverTime;
  duelSimonBoard.update({
    ...round, total: duel.total, player: duel.canTap,
    progress: round.progress[own] ?? 0, failed: round.failed[own],
    sequenceId:round.showAt,showAt: round.showAt + offset, playAt: round.playAt + offset, deadline: game.deadline + offset,
  });
}

function renderRope(state, container) {
  const { game } = state;
  const duel = game.duel;
  container.hidden = !duel?.rope || game.phase === 'finished';
  if (container.hidden) {
    duelRopeBoard?.destroy();
    duelRopeBoard = null;
    return;
  }
  const own = duel.teams.findIndex((team) => state.teams[team].mine);
  if (!duelRopeBoard) {
    duelRopeBoard = createRopeBoard(duel.teams.map((team) => state.teams[team].name), own < 0 ? null : (jumpAt) => {
      if (!busy) void sendDuelMove({ jumpAt });
    });
    container.replaceChildren(duelRopeBoard.node);
  }
  duelRopeBoard.update({
    ...duel.rope, own, offset: Date.now() - game.serverTime,
    enabled: duel.canTap, ended: game.phase !== 'duel', message: game.message,
  });
}

function makeDuelImage(src, index, onTap = sendDuelTap) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'duel-picture';
  button.setAttribute('aria-label', `Imagen ${index + 1}. Usa las flechas para mover el marcador y Enter para marcar.`);
  const picture = document.createElement('img');
  picture.src = src;
  picture.alt = `Escena ${index + 1} del duelo`;
  picture.draggable = false;
  const marks = document.createElement('span');
  marks.className = 'duel-marks';
  marks.setAttribute('aria-hidden', 'true');
  const reticle = document.createElement('span');
  reticle.className = 'duel-reticle';
  reticle.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'duel-image-letter';
  label.textContent = index === 0 ? 'A' : 'B';
  button.append(picture, marks, reticle, label);
  let x = 500;
  let y = 300;
  button.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 8 : 24;
    x = Math.max(0, Math.min(1000, x + direction[0] * step));
    y = Math.max(0, Math.min(600, y + direction[1] * step));
    reticle.style.left = `${x / 10}%`;
    reticle.style.top = `${y / 6}%`;
  });
  button.addEventListener('click', (event) => {
    if (event.detail === 0) {
      onTap(x, y);
      return;
    }
    const rect = picture.getBoundingClientRect();
    onTap(
      Math.max(0, Math.min(1000, (event.clientX - rect.left) / rect.width * 1000)),
      Math.max(0, Math.min(600, (event.clientY - rect.top) / rect.height * 600)),
    );
  });
  return button;
}


let spectatorDuelKey;
let spectatorDuelCards = [];
function renderSpectatorDuel(state) {
  let container = el('duel-spectators');
  if (!container) {
    container = document.createElement('div');
    container.id = 'duel-spectators';
    container.className = 'duel-spectators';
    el('duel-panel').append(container);
  }
  const duel = state.game.duel;
  const visible = state.game.phase === 'duel' && ['words', 'jigsaw', 'hangman', 'differences'].includes(duel?.type) && duel.spectatorBoards;
  container.hidden = !visible;
  if (!visible) { spectatorDuelKey = null; spectatorDuelCards = []; container.replaceChildren(); return; }
  const key = duel.puzzle + ':' + duel.type + ':' + duel.teams.join(',');
  if (spectatorDuelKey !== key) {
    spectatorDuelKey = key;
    spectatorDuelCards = duel.spectatorBoards.map((data, index) => {
      const card = document.createElement('section'); card.className = 'duel-spectator-card';
      const title = document.createElement('h3');
      const player = state.teams[duel.teams[index]];
      title.append(pieceBadge(player.piece), document.createTextNode(player.name));
      card.append(title);
      let board;
      if (data.jigsaw) { board = createJigsawBoard(data.jigsaw, () => {}); card.append(...board.nodes); }
      if (data.hangman) { board = createHangmanBoard(() => {}); card.append(board.node); board.node.querySelector('.hangman-keys').hidden = true; }
      if (data.words) { board = createWordBoard(data.words, () => {}); card.append(...board.nodes); }
      if (data.marks) {
        const picture = makeDuelImage(duel.images[1], 1, () => {}); picture.disabled = true; card.append(picture); board = { picture };
      }
      return {card, board};
    });
    container.replaceChildren(...spectatorDuelCards.map(item => item.card));
  }
  duel.spectatorBoards.forEach((data, index) => {
    const {board} = spectatorDuelCards[index];
    if (data.jigsaw) board.update(data.jigsaw.pieces, false);
    if (data.hangman) board.update(data.hangman, false);
    if (data.words) board.update(data.foundWords, data.lines, false);
    if (data.marks) board.picture.querySelector('.duel-marks').replaceChildren(...data.marks.map(([x,y]) => {
      const mark = document.createElement('i'); mark.style.left = `${x/10}%`; mark.style.top = `${y/6}%`; return mark;
    }));
  });
}

function renderDuel(room) {
  renderSpectatorDuel(room);
  if(renderDuelBriefing(room)){el('duel-panel').hidden=true;return;}
  const { game } = room;
  const { duel, phase } = game;
  const panel = el('duel-panel');
  const images = el('duel-images');
  const words = el('duel-words');
  const jigsaw = el('duel-jigsaw');
  const hangman = el('duel-hangman');
  const planet = el('duel-planet');
  renderRunnerDuel(room, el('duel-runner'));
  renderMazeDuel(room, el('duel-maze'));
  renderRope(room, el('duel-rope'));
  renderSimon(room, el('duel-simon'));
  panel.hidden = !duel || phase === 'finished';
  if (panel.hidden) {
    if (currentDuel) {
      currentDuel = undefined;
      images.replaceChildren();
      words.replaceChildren();
      duelWordBoard = duelJigsawBoard = null;
      jigsaw.replaceChildren();
      hangman.replaceChildren();
      duelHangmanBoard = null;
      duelPlanetRace = null;
      planet.replaceChildren();
      shownDuelScores = markedSpots = '';
    }
    return;
  }

  const ready = phase === 'duel_ready';
  const playing = phase === 'duel';
  const finished = !ready && !playing;
  if (currentDuel !== duel.puzzle) {
    currentDuel = duel.puzzle;
    images.replaceChildren(...(duel.images ?? []).map((src, index) => makeDuelImage(src, index)));
    words.replaceChildren();
    duelWordBoard = duelJigsawBoard = null;
    jigsaw.replaceChildren();
    hangman.replaceChildren();
    duelHangmanBoard = null;
    duelPlanetRace = null;
    planet.replaceChildren();
    el('duel-feedback').textContent = '';
    markedSpots = '';
  }
  planet.hidden = duel.type !== 'planet';
  if (!planet.hidden) {
    if (!duelPlanetRace) {
      duelPlanetRace = createDuelPlanetRace(room);
      planet.replaceChildren(duelPlanetRace.node);
    }
    duelPlanetRace.update(game);
  }
  images.hidden = !playing || !duel.images || Boolean(duel.spectatorBoards);
  hangman.hidden = !playing || !duel.hangman;
  if (!hangman.hidden) {
    if (!duelHangmanBoard) {
      duelHangmanBoard = createHangmanBoard((letter) => sendDuelMove({ letter }));
      hangman.replaceChildren(duelHangmanBoard.node);
    }
    duelHangmanBoard.update(duel.hangman);
  }
  jigsaw.hidden = !playing || !duel.jigsaw;
  if (!jigsaw.hidden) {
    if (!duelJigsawBoard) {
      duelJigsawBoard = createJigsawBoard(duel.jigsaw, (from, to) => sendDuelMove({ from, to }));
      jigsaw.replaceChildren(...duelJigsawBoard.nodes);
    }
    duelJigsawBoard.update(duel.jigsaw.pieces);
  }
  words.hidden = !playing || !duel.words;
  if (!words.hidden) {
    if (!duelWordBoard) {
      duelWordBoard = createWordBoard(duel.words, (from, to) => sendDuelMove({ from, to }));
      words.replaceChildren(...duelWordBoard.nodes);
    }
    duelWordBoard.update(duel.foundWords, duel.lines);
  }
  for (const button of images.children) button.disabled = !duel.canTap;
  if (!playing) el('duel-feedback').textContent = '';
  const scoreKey = JSON.stringify([duel.teams, duel.scores, duel.total, duel.remaining, duel.progress, duel.simon?.failed]);
  el('duel-score').hidden = ['planet','runner'].includes(duel.type);
  el('duel-score').classList.toggle('maze-scores', duel.type === 'maze');
  if (duel.type !== 'planet' && scoreKey !== shownDuelScores) {
    shownDuelScores = scoreKey;
    el('duel-score').replaceChildren(...duel.teams.map((team, index) => {
      const player = room.teams[team];
      const row = document.createElement('div');
      row.className = 'duel-score-card';
      const name = document.createElement('strong');
      name.textContent = player.name;
      const value = document.createElement('span');
      value.textContent = duel.type === 'maze' ? `${duel.progress?.[index] ?? 0}% · ${duel.remaining[index]} pasos al portal` : `${duel.scores[index]}/${duel.total}${duel.type === 'simon' ? (duel.simon?.failed[index] ? ' · Falló' : duel.scores[index] === duel.total ? ' · ¡Correcto!' : ' · Repitiendo') : ''}`;
      row.append(pieceBadge(player.piece), name, value);
      return row;
    }));
  }
  const markKey = JSON.stringify(duel.marks);
  if (markKey !== markedSpots) {
    markedSpots = markKey;
    for (const button of images.children) {
      button.querySelector('.duel-marks').replaceChildren(...duel.marks.map(([x, y]) => {
        const mark = document.createElement('i');
        mark.style.left = `${x / 10}%`;
        mark.style.top = `${y / 6}%`;
        return mark;
      }));
    }
  }
  const instructions = finished ? (duel.solution ? `La palabra era ${duel.solution}.` : '') : ready
    ? 'El reto está por comenzar. Los dos equipos juegan desde su celular.'
    : duel.type === 'runner' ? (duel.runner.track.mode==='rift'?'¡No te quedes atrás! El Rift te elimina si te alcanza. ':'¡Llega primero a la meta! ')+'↑ Agacharse · ↓ Brincar · ← Derecha · → Izquierda.'
    : duel.type === 'maze' ? 'Usa los cuatro botones para llegar al portal. Pisa ⚡ para cambiar las paredes del rival. Si termina el tiempo, gana el mayor porcentaje de avance.'
    : duel.type === 'rope' ? 'Salta cuando se ilumine el borde.'
    : duel.type === 'simon' ? 'Memoriza las luces y repítelas en el mismo orden.'
    : duel.type === 'planet'
      ? (duel.canTap ? 'Toca ¡Inflar! lo más rápido que puedas.' : 'Gana el primer equipo que haga estallar su planeta.')
      : duel.type === 'hangman'
      ? (duel.canTap ? 'Elige letras para descubrir la palabra.' : 'Gana quien complete la palabra primero o revele más letras.')
      : duel.type === 'jigsaw'
      ? (duel.canTap ? 'Toca dos piezas para intercambiarlas. El borde verde indica que la pieza está en su lugar.' : 'Gana quien arme la imagen primero o tenga más piezas en su lugar al terminar el tiempo.')
      : duel.type === 'words'
      ? (duel.canTap ? 'Toca la primera y la última letra. Busca en horizontal, vertical o diagonal, en cualquier sentido.' : 'Gana quien encuentre las cinco palabras primero o lleve más al terminar el tiempo.')
      : duel.canTap ? 'Toca las diferencias en cualquiera de las dos imágenes.'
      : 'Gana quien encuentre las cinco primero o lleve más cuando termine el tiempo.';
  el('duel-instructions').hidden=ready||playing;
  if (el('duel-instructions').textContent !== instructions) el('duel-instructions').textContent = instructions;
}




