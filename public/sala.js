'use strict';

const christmasPieces = [
  ['botita', 'Botita', '🥾'], ['baston', 'Bastón', '🍭'], ['santa', 'Santa', '🎅'], ['reno', 'Reno', '🦌'],
  ['arbol', 'Árbol', '🎄'], ['regalo', 'Regalo', '🎁'], ['copo', 'Copo', '❄'], ['campana', 'Campana', '🔔'], ['estrella', 'Estrella', '⭐'], ['muñeco', 'Muñeco', '⛄'], ['duende', 'Duende', '🧝'], ['trineo', 'Trineo', '🛷'], ['corona', 'Corona', '👑'], ['vela', 'Vela', '🕯'], ['esfera', 'Esfera', '🔴'], ['cascanueces', 'Cascanueces', '♞'],
];
const classicPieces = [
  ['nova', 'Nova', '✷'], ['volt', 'Volt', 'ϟ'], ['luna', 'Luna', '☾'], ['pixel', 'Pixel', '▦'],
  ['cometa', 'Cometa', '↟'], ['prisma', 'Prisma', '◇'], ['orbit', 'Órbita', '⊚'], ['glitch', 'Glitch', '≋'],
];
const pieces = new Date().getMonth() === 11 ? christmasPieces : classicPieces;

const el = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const code = (params.get('codigo') ?? '').toUpperCase();
const asHost = params.get('modo') === 'anfitrion';
const chooseForm = el('choose-form');
const teamName = el('team-name');
const ready = el('ready');
const errorMessage = el('room-error');
const connection = el('connection-status');
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let secret;
let room;
let busy = false;
let pollVersion = 0;
let nameInitialized = false;
let entryRole = null;

function pieceBadge(id) {
  const badge = document.createElement('span');
  const piece = pieces.find(([key]) => key === id);
  badge.className = piece ? `piece ${id}` : 'piece';
  badge.textContent = piece?.[2] ?? '·';
  badge.setAttribute('aria-hidden', 'true');
  return badge;
}

const pieceButtons = pieces.map(([id, name]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `piece-button ${id}`;
  const label = document.createElement('span');
  label.textContent = name;
  const status = document.createElement('span');
  status.className = 'piece-state';
  button.append(pieceBadge(id), label, status);
  button.addEventListener('click', () => {
    if (!chooseForm.reportValidity()) return;
    mutate('ficha', 'PUT', { name: teamName.value.trim(), piece: id });
  });
  el('pieces').append(button);
  return { id, button, status };
});

function showError(message = '') {
  errorMessage.hidden = !message;
  errorMessage.textContent = message;
}

async function request(path = '', method = 'GET', data) {
  const response = await fetch(`salas/${code}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${secret}`,
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = response.status === 422 && path === '/ficha'
      ? 'Escribe un nombre de equipo de 1 a 24 caracteres.'
      : body.message;
    const error = new Error(message || 'No se pudo completar la operación.');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function teamRows(target, capacity = room.teams.length) {
  target.replaceChildren(...Array.from({ length: capacity }, (_, i) => {
    const team = room.teams[i];
    const row = document.createElement('li');
    row.className = 'team-row';
    const name = document.createElement('strong');
    name.textContent = team?.name ?? `Equipo ${i + 1}`;
    const status = document.createElement('span');
    status.className = team?.ready ? 'team-status confirmed' : 'team-status';
    status.textContent = team?.ready ? '✓ Listo' : team ? 'Eligiendo ficha' : 'Por conectar';
    row.append(pieceBadge(team?.piece), name, status);
    return row;
  }));
}

function render(next) {
  const changed = JSON.stringify(room) !== JSON.stringify(next);
  room = next;
  el('room-ambience').hidden = !room.host;
  el('fullscreen-button').hidden = false;
  if (typeof syncGameBackground === 'function') syncGameBackground();
  el('loading').hidden = true;
  el('room').hidden = false;
  el('host').hidden = !room.host || room.started;
  el('player').hidden = asHost || room.host || (room.started && (room.participation !== 'captain' || room.role !== 'guest'));
  renderParticipation();
  el('started').hidden = !room.started || Boolean(room.game);
  el('room-details').parentElement.hidden = Boolean(room.game);
  if (asHost && !room.host) {
    showError('Abre la sala en la pestaña donde la creaste. Para entrar como equipo usa el enlace de invitación.');
  }
  if (changed) {
    el('room-details').textContent = `${room.capacity} EQUIPOS · ${room.minutes} MIN · ${room.participation === 'captain' ? 'CON CAPITÁN' : 'CLÁSICO'}`;
    el('room-title').innerHTML = room.started ? '¡Todo <em>listo!</em>' : 'Sala de <em>espera.</em>';
    el('room-description').textContent = room.categories.join(' · ');
  }
  if (room.started) {
    if (room.game) renderGame(room);
    else if (changed) teamRows(el('started-teams'));
    return;
  }
  if (room.host) {
    const count = room.teams.filter((team) => team.ready).length;
    if (changed) {
      el('ready-count').textContent = `${count} de ${room.capacity} equipos listos`;
      teamRows(el('team-list'), room.capacity);
    }
    return;
  }

  if (room.role === 'member') return;
  const own = room.teams.find((team) => team.mine);
  const full = room.teams.length >= room.capacity && !own;
  if (own && !nameInitialized) {
    teamName.value = own.name;
    nameInitialized = true;
  }
  teamName.disabled = busy || full || Boolean(own?.ready);
  ready.disabled = busy || !own || own.ready || teamName.value.trim() !== own.name;
  for (const { id, button, status } of pieceButtons) {
    const owner = room.teams.find((team) => team.piece === id);
    button.disabled = busy || full || Boolean(own?.ready || (owner && !owner.mine));
    button.setAttribute('aria-pressed', String(Boolean(owner?.mine)));
    status.textContent = owner?.mine ? 'Tu ficha' : owner ? '🔒 Ocupada' : 'Disponible';
  }
  const status = own?.ready
    ? '¡Equipo listo! Esperando al anfitrión.'
    : full ? 'Esta sala está llena.'
    : own ? 'Ficha reservada. Puedes cambiarla antes de confirmar.'
    : 'Escribe tu nombre y toca una ficha disponible para reservarla.';
  if (el('selection').textContent !== status) el('selection').textContent = status;
}

async function mutate(action, method = 'POST', data) {
  if (busy) return;
  busy = true;
  pollVersion++;
  showError();
  render(room);
  try {
    render(await request(`/${action}`, method, data));
  } catch (error) {
    showError(error.status ? error.message : 'Se perdió la conexión. Intenta de nuevo.');
  } finally {
    busy = false;
    render(room);
  }
}

async function poll() {
  if (!busy) {
    const version = pollVersion;
    try {
      const next = await request();
      if (version === pollVersion) {
        connection.textContent = '';
        render(next);
      }
    } catch (error) {
      if (version === pollVersion) {
        if (error.status === 404) {
          el('loading').hidden = true;
          showError(error.message);
          return;
        }
        connection.textContent = 'Reconectando con la sala…';
      }
    }
  }
  if (!room?.started || (room.game && room.game.phase !== 'finished')) window.setTimeout(poll, room?.game ? 300 : 950);
}

function setInvite(host = '') {
  const url = new URL('sala.html', location.href);
  url.searchParams.set('codigo', code);
  const canvas = el('invite-qr');
  const link = el('invite-link');
  const status = el('invite-status');
  if (loopback && !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    canvas.hidden = link.hidden = el('copy-link').hidden = true;
    status.textContent = 'Escribe la IP Wi‑Fi de esta computadora para generar la invitación.';
    return;
  }
  if (loopback) {
    try {
      url.hostname = host;
      if (url.hostname !== host) throw new Error();
    } catch {
      canvas.hidden = link.hidden = el('copy-link').hidden = true;
      status.textContent = 'Ingresa una dirección IPv4 válida.';
      return;
    }
  }
  link.href = link.textContent = url.href;
  link.hidden = el('copy-link').hidden = false;
  status.textContent = loopback ? 'Conecta los teléfonos a la misma Wi‑Fi.' : '';
  try {
    drawInviteQr(canvas, url.href);
    canvas.hidden = false;
  } catch (error) {
    canvas.hidden = true;
    status.textContent = error.message;
  }
}

async function prepareInvite() {
  const input = el('lan-host');
  if (loopback) {
    el('lan-options').hidden = false;
    setInvite();
    try {
      const response = await fetch('red-local', { signal: AbortSignal.timeout(4000) });
      if (response.ok) {
        const ips = await response.json();
        for (const ip of ips) {
          const option = document.createElement('option');
          option.value = ip;
          el('lan-addresses').append(option);
        }
        if (!input.value) input.value = ips[0] ?? '';
      }
    } catch {
      // The host can enter the Wi-Fi address manually.
    }
  }
  setInvite(input.value.trim());
}

el('lan-host').addEventListener('input', (event) => setInvite(event.target.value.trim()));
el('copy-link').addEventListener('click', async () => {
  const link = el('invite-link');
  try {
    await navigator.clipboard.writeText(link.href);
    el('invite-status').textContent = 'Enlace copiado.';
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(link);
    const copied = document.execCommand('copy');
    el('invite-status').textContent = copied ? 'Enlace copiado.' : 'Mantén pulsado el enlace para copiarlo.';
  }
});
teamName.addEventListener('input', () => { if (room) render(room); });
chooseForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!ready.disabled) {
    setGameAudio(true);
    mutate('listo');
  }
});

if (/^[A-F0-9]{8}$/.test(code)) {
  el('room-code').textContent = code;
  if (asHost) {
    secret = sessionStorage.getItem(`trivia-host-${code}`) ?? '';
    prepareInvite();
  } else {
    const key = `trivia-team-${code}`;
    secret = localStorage.getItem(key);
    if (!secret) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      secret = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(key, secret);
    }
  }
  poll();
} else {
  el('loading').hidden = true;
  showError('El enlace de invitación no incluye un código de sala válido.');
}

function renderParticipation() {
  const enabled = room.participation === 'captain' && !room.host && !asHost;
  const own = room.teams.find(team => team.mine);
  const member = room.role === 'member';
  const gameIdentity = el('game-team-identity');
  gameIdentity.hidden = !enabled || !own || !room.started;
  if (!gameIdentity.hidden) gameIdentity.textContent = member
    ? own.name + ' · ' + room.memberName + ' · Compañero'
    : own.name + ' · Capitán · Código para tus compañeros: ' + own.joinCode;
  el('participation-entry').hidden = !enabled || Boolean(own);
  el('choose-form').hidden = enabled && (member || (!own && entryRole !== 'captain') || room.started);
  el('member-form').hidden = !enabled || Boolean(own) || entryRole !== 'member';
  const identity = el('team-identity');
  identity.hidden = !enabled || !own || room.started;
  if (!identity.hidden) identity.textContent = member
    ? own.name + ' · Compañero: ' + room.memberName
    : 'Eres capitán de ' + own.name + ' · Código del equipo: ' + own.joinCode + ' · ' + own.members + ' compañeros';
  el('member-wait').hidden = !enabled || !member || room.started;
  el('member-wait').textContent = '¡Ya estás dentro! El capitán confirma el equipo. Tú podrás votar durante las preguntas.';
  if (enabled && room.started && room.role === 'guest') el('choose-captain').hidden = true;
}
el('choose-captain').addEventListener('click', () => { entryRole = 'captain'; render(room); });
el('choose-member').addEventListener('click', () => { entryRole = 'member'; render(room); });
el('member-form').addEventListener('submit', event => {
  event.preventDefault();
  if (el('member-form').reportValidity()) mutate('integrantes', 'POST', { name: el('member-name').value.trim(), teamCode: el('member-code').value.trim().toUpperCase() });
});
