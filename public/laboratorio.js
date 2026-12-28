const movementLabButton=document.getElementById('lab-movement-preview');
const movementLabTrack=document.getElementById('lab-movement-track');
movementLabButton?.addEventListener('click',()=>{const reverse=document.getElementById('lab-movement-type').value==='reverse';movementLabTrack.classList.remove('lab-move-advance','lab-move-reverse');void movementLabTrack.offsetWidth;movementLabTrack.classList.add(reverse?'lab-move-reverse':'lab-move-advance');});
const mysteryLabData={pista:['Una ayuda','En tu próxima pregunta se elimina una opción incorrecta.'],reloj:['Tiempo de presión','Tu próxima pregunta tendrá solo 5 segundos.'],avance:['Avanza una casilla','El efecto se calcula desde tu casilla anterior.'],retroceso:['Retrocede una casilla','El efecto se calcula desde tu casilla anterior.'],cambio:['Intercambio','Cambias tu lugar con el equipo que va adelante.']};
const mysteryLabButton=document.getElementById('lab-mystery-preview');
const mysteryLabCard=document.getElementById('lab-mystery-preview-card');
const mysteryLabSelect=document.getElementById('lab-mystery-effect');
function previewMystery(){const effect=mysteryLabSelect.value;const data=mysteryLabData[effect];const result=document.querySelector('.mystery-lab-result');mysteryLabCard.dataset.effect=effect;mysteryLabCard.classList.remove('is-opening','is-revealed');result.hidden=true;mysteryLabButton.disabled=true;void mysteryLabCard.offsetWidth;mysteryLabCard.classList.add('is-opening');setTimeout(()=>{document.getElementById('lab-mystery-name').textContent=data[0];document.getElementById('lab-mystery-detail').textContent=data[1];result.hidden=false;mysteryLabCard.classList.add('is-revealed');mysteryLabButton.disabled=false;},1050);}
mysteryLabButton?.addEventListener('click',previewMystery);
'use strict';

const start = document.getElementById('lab-start');
const retry = document.getElementById('lab-retry');
const stats = document.getElementById('lab-stats');
const images = document.getElementById('lab-images');
const count = document.getElementById('lab-count');
const clock = document.getElementById('lab-clock');
const feedback = document.getElementById('lab-feedback');
const usedPuzzles = [];
let puzzle;
let run;
let timer;

function showFeedback(message, type = '') {
  feedback.textContent = message;
  feedback.dataset.tap = type;
}

function finishPractice(current, message, type = '') {
  current.active = false;
  labMinigameMusic.stop();
  clearInterval(timer);
  for (const button of images.children) button.disabled = true;
  showFeedback(message, type);
}

async function labRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Accept: 'application/json', ...options.headers },
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudo completar la solicitud.');
  return response.json();
}

async function practiceTap(x, y) {
  const current = run;
  if (!current?.active || current.pending || performance.now() >= current.deadline) return;
  current.pending = true;
  try {
    const hit = await labRequest('laboratorio/duelo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: puzzle.id, x, y }),
    });
    if (!current.active || performance.now() >= current.deadline) return;
    if (hit.index === null) {
      showFeedback('Ahí no hay diferencia.', 'miss');
      return;
    }
    if (current.found.has(hit.index)) {
      showFeedback('Ya marcaste esa diferencia.');
      return;
    }
    current.found.add(hit.index);
    for (const button of images.children) {
      const mark = document.createElement('i');
      mark.style.left = `${hit.mark[0] / 10}%`;
      mark.style.top = `${hit.mark[1] / 6}%`;
      button.querySelector('.duel-marks').append(mark);
    }
    count.textContent = `${current.found.size}/${puzzle.total} encontradas`;
    if (current.found.size === puzzle.total) {
      finishPractice(current, '¡Encontraste las cinco diferencias!', 'hit');
    } else {
      showFeedback('¡Diferencia encontrada!', 'hit');
    }
  } catch {
    if (current.active) showFeedback('No se pudo registrar el toque. Intenta de nuevo.');
  } finally {
    current.pending = false;
  }
}

async function startPractice(repeat) {
  if (run?.active) finishPractice(run, '');
  duelGame.disabled = start.disabled = retry.disabled = true;
  showFeedback('Cargando escena…');
  try {
    const query = new URLSearchParams(usedPuzzles.map((id) => ['used[]', id]));
    const next = repeat ? puzzle : await labRequest(`laboratorio/duelo?${query}`);
    const buttons = next.images.map((src, index) => makeDuelImage(src, index, practiceTap));
    await Promise.all(buttons.map((button) => button.querySelector('img').decode()));
    if (!repeat) {
      if (next.cycle) usedPuzzles.length = 0;
      usedPuzzles.push(next.id);
    }
    puzzle = next;
    images.replaceChildren(...buttons);
    images.hidden = stats.hidden = retry.hidden = false;
    start.textContent = 'Otra escena';
    count.textContent = `0/${puzzle.total} encontradas`;
    showFeedback('¡Ya puedes buscar!');
    const current = { active: true, pending: false, found: new Set(), deadline: performance.now() + 30000 };
    run = current;
    labMinigameMusic.start();
    const updateClock = () => {
      const seconds = Math.max(0, Math.ceil((current.deadline - performance.now()) / 1000));
      clock.textContent = `${seconds} s`;
      if (!seconds) finishPractice(current, `¡Tiempo! Encontraste ${current.found.size} de ${puzzle.total}.`);
    };
    updateClock();
    timer = setInterval(updateClock, 100);
  } catch {
    showFeedback('No se pudo cargar la escena. Intenta de nuevo.', 'miss');
  } finally {
    duelGame.disabled = start.disabled = retry.disabled = false;
  }
}

start.addEventListener('click', () => startPractice(false));
retry.addEventListener('click', () => startPractice(true));

const openDuel = document.getElementById('lab-open-duel');
const duelPicker = document.getElementById('lab-duel-picker');
const duelGame = document.getElementById('lab-duel-game');
const duelPanels = document.querySelectorAll('[data-duel-game]');

openDuel.addEventListener('click', () => {
  duelPicker.hidden = false;
  openDuel.setAttribute('aria-expanded', 'true');
  duelGame.focus();
});

duelGame.addEventListener('change', () => {
  if (run?.active) finishPractice(run, 'Prueba detenida. Elige otra escena o repite la actual.');
  for (const panel of duelPanels) panel.hidden = panel.dataset.duelGame !== duelGame.value;
});


const wordStart = document.getElementById('lab-word-start');
const wordBoard = document.getElementById('lab-word-board');
const wordCount = document.getElementById('lab-word-count');
const wordClock = document.getElementById('lab-word-clock');
const wordFeedback = document.getElementById('lab-word-feedback');
let stopWordPractice;

duelGame.addEventListener('change', () => stopWordPractice?.('Prueba detenida.'));

wordStart.addEventListener('click', async () => {
  stopWordPractice?.('');
  wordStart.disabled = duelGame.disabled = true;
  wordFeedback.textContent = 'Preparando tablero…';
  try {
    const puzzle = await labRequest('laboratorio/sopa');
    const found = [];
    const lines = [];
    const deadline = performance.now() + puzzle.seconds * 1000;
    const board = createWordBoard(puzzle, (from, to) => {
      if (performance.now() >= deadline) return;
      const line = wordLine(puzzle.size, from, to);
      const letters = line.map((cell) => puzzle.letters[cell]);
      const word = letters.join('');
      const reverse = letters.reverse().join('');
      const index = puzzle.words.findIndex((target) => target === word || target === reverse);
      if (index < 0 || found.includes(index)) {
        wordFeedback.textContent = index < 0 ? 'Esa selección no coincide.' : 'Ya encontraste esa palabra.';
        return;
      }
      found.push(index);
      lines.push(line);
      wordCount.textContent = `${found.length}/${puzzle.words.length} palabras`;
      board.update(found, lines);
      if (found.length === puzzle.words.length) {
        stopWordPractice('¡Encontraste las cinco palabras!');
      } else {
        wordFeedback.textContent = '¡Palabra encontrada!';
      }
    });
    wordBoard.replaceChildren(...board.nodes);
    wordCount.textContent = `0/${puzzle.words.length} palabras`;
    wordStart.textContent = 'Otra sopa de letras';
    wordFeedback.textContent = '¡Ya puedes buscar!';
    const updateClock = () => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      wordClock.textContent = `${seconds} s`;
      if (!seconds) stopWordPractice(`¡Tiempo! Encontraste ${found.length} de ${puzzle.words.length}.`);
    };
    const wordTimer = setInterval(updateClock, 100);
    stopWordPractice = (message) => { labMinigameMusic.stop();
      clearInterval(wordTimer);
      board.update(found, lines, false);
      wordFeedback.textContent = message;
      stopWordPractice = undefined;
    };
    labMinigameMusic.start();
    updateClock();
  } catch {
    wordFeedback.textContent = 'No se pudo cargar la sopa de letras. Intenta de nuevo.';
  } finally {
    wordStart.disabled = duelGame.disabled = false;
  }
});

const jigsawStart = document.getElementById('lab-jigsaw-start');
const jigsawArea = document.getElementById('lab-jigsaw-board');
const jigsawCount = document.getElementById('lab-jigsaw-count');
const jigsawClock = document.getElementById('lab-jigsaw-clock');
const jigsawFeedback = document.getElementById('lab-jigsaw-feedback');
let stopJigsawPractice;

duelGame.addEventListener('change', () => stopJigsawPractice?.('Prueba detenida.'));

jigsawStart.addEventListener('click', async () => {
  stopJigsawPractice?.('');
  jigsawStart.disabled = duelGame.disabled = true;
  jigsawFeedback.textContent = 'Preparando imagen…';
  try {
    const puzzle = await labRequest('laboratorio/rompecabezas');
    const image = new Image();
    image.src = puzzle.image;
    await image.decode();

    const pieces = puzzle.pieces;
    const deadline = performance.now() + puzzle.seconds * 1000;
    let correct = 0;
    const updateBoard = () => {
      correct = pieces.filter((piece, slot) => piece === slot).length;
      jigsawCount.textContent = `${correct}/${pieces.length} piezas en su lugar`;
      board.update(pieces);
    };
    const board = createJigsawBoard(puzzle, (from, to) => {
      if (performance.now() >= deadline) return;
      [pieces[from], pieces[to]] = [pieces[to], pieces[from]];
      updateBoard();
      if (correct === pieces.length) stopJigsawPractice('¡Completaste el rompecabezas!');
    });
    jigsawArea.replaceChildren(...board.nodes);
    updateBoard();
    jigsawStart.textContent = 'Otro rompecabezas';
    jigsawFeedback.textContent = '¡Arma la imagen!';
    const updateClock = () => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      jigsawClock.textContent = `${seconds} s`;
      if (!seconds) stopJigsawPractice(`¡Tiempo! Colocaste ${correct} de ${pieces.length} piezas.`);
    };
    const timer = setInterval(updateClock, 100);
    stopJigsawPractice = (message) => { labMinigameMusic.stop();
      clearInterval(timer);
      board.update(pieces, false);
      jigsawFeedback.textContent = message;
      stopJigsawPractice = undefined;
    };
    labMinigameMusic.start();
    updateClock();
  } catch {
    jigsawFeedback.textContent = 'No se pudo cargar la imagen. Intenta de nuevo.';
  } finally {
    jigsawStart.disabled = duelGame.disabled = false;
  }
});

const hangmanStart = document.getElementById('lab-hangman-start');
const hangmanArea = document.getElementById('lab-hangman-board');
const hangmanClock = document.getElementById('lab-hangman-clock');
const hangmanFeedback = document.getElementById('lab-hangman-feedback');
const usedHangman = [];
let stopHangmanPractice;

duelGame.addEventListener('change', () => stopHangmanPractice?.('Prueba detenida.'));

hangmanStart.addEventListener('click', async () => {
  stopHangmanPractice?.('');
  hangmanStart.disabled = duelGame.disabled = true;
  hangmanFeedback.textContent = 'Preparando palabra…';
  try {
    const query = new URLSearchParams(usedHangman.map((key) => ['used[]', key]));
    const puzzle = await labRequest(`laboratorio/ahorcado?${query}`);
    if (puzzle.cycle) usedHangman.length = 0;
    usedHangman.push(puzzle.key);
    const deadline = performance.now() + puzzle.seconds * 1000;
    const state = {
      hint: puzzle.hint,
      slots: puzzle.letters.map(() => null),
      guessed: [],
      mistakes: 0,
      limit: puzzle.limit,
    };
    const board = createHangmanBoard((letter) => {
      if (performance.now() >= deadline || state.guessed.includes(letter)) return;
      state.guessed.push(letter);
      if (puzzle.letters.includes(letter)) {
        state.slots = puzzle.letters.map((value, index) => value === letter ? letter : state.slots[index]);
        hangmanFeedback.textContent = '¡Letra encontrada!';
      } else {
        state.mistakes++;
        hangmanFeedback.textContent = 'Esa letra no está en la palabra.';
      }
      if (state.slots.every(Boolean)) {
        stopHangmanPractice('¡Adivinaste la palabra!');
      } else if (state.mistakes >= state.limit) {
        stopHangmanPractice(`Agotaste tus intentos. La palabra era ${puzzle.key}.`);
      } else {
        board.update(state);
      }
    });
    hangmanArea.replaceChildren(board.node);
    board.update(state);
    hangmanStart.textContent = 'Otra palabra';
    hangmanFeedback.textContent = '¡Elige una letra!';
    const updateClock = () => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      hangmanClock.textContent = `${seconds} s`;
      if (!seconds) stopHangmanPractice(`¡Tiempo! La palabra era ${puzzle.key}.`);
    };
    const timer = setInterval(updateClock, 100);
    stopHangmanPractice = (message) => { labMinigameMusic.stop();
      clearInterval(timer);
      board.update(state, false);
      hangmanFeedback.textContent = message;
      stopHangmanPractice = undefined;
    };
    labMinigameMusic.start();
    updateClock();
  } catch {
    hangmanFeedback.textContent = 'No se pudo cargar la palabra. Intenta de nuevo.';
  } finally {
    hangmanStart.disabled = duelGame.disabled = false;
  }
});

const planetStart = document.getElementById('lab-planet-start');
const planetArea = document.getElementById('lab-planet-board');
const planetClock = document.getElementById('lab-planet-clock');
const planetFeedback = document.getElementById('lab-planet-feedback');
let stopPlanetPractice;

duelGame.addEventListener('change', () => stopPlanetPractice?.('Prueba detenida.'));

planetStart.addEventListener('click', async () => {
  stopPlanetPractice?.('');
  planetStart.disabled = duelGame.disabled = true;
  planetFeedback.textContent = 'Preparando el planeta…';
  try {
    const { seconds, target } = await labRequest('laboratorio/planeta');
    const deadline = performance.now() + seconds * 1000;
    let presses = 0;
    const board = createPlanetRace(['Tu planeta'], target, () => {
      if (performance.now() >= deadline) return;
      presses++;
      if (presses === target) {
        stopPlanetPractice('¡Hiciste estallar el planeta!');
      } else {
        board.update([presses], true);
      }
    });
    planetArea.replaceChildren(board.node);
    board.update([0], true);
    planetStart.textContent = 'Volver a intentar';
    planetFeedback.textContent = '¡Infla tu planeta!';
    const updateClock = () => {
      const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      planetClock.textContent = `${remaining} s`;
      if (!remaining) stopPlanetPractice('Se acabó el tiempo. Tu planeta sigue intacto.');
    };
    const timer = setInterval(updateClock, 100);
    stopPlanetPractice = (message) => { labMinigameMusic.stop();
      clearInterval(timer);
      board.update([presses], false);
      planetFeedback.textContent = message;
      stopPlanetPractice = undefined;
    };
    labMinigameMusic.start();
    updateClock();
  } catch {
    planetFeedback.textContent = 'No se pudo cargar el reto. Intenta de nuevo.';
  } finally {
    planetStart.disabled = duelGame.disabled = false;
  }
});

const simonStart = document.getElementById('lab-simon-start');
const simonArea = document.getElementById('lab-simon-board');
const simonFeedback = document.getElementById('lab-simon-feedback');
let stopSimonPractice;
const simonLevel=document.getElementById('lab-simon-level');
simonLevel.addEventListener('change',()=>stopSimonPractice?.('Nivel cambiado. Inicia otra prueba.'));

duelGame.addEventListener('change', () => stopSimonPractice?.('Prueba detenida.'));

simonStart.addEventListener('click', async () => {
  stopSimonPractice?.('');
  simonStart.disabled=simonLevel.disabled=duelGame.disabled=true;
  let profile;
  try { profile=await labRequest('laboratorio/simon?difficulty='+encodeURIComponent(simonLevel.value)); }
  catch { simonFeedback.textContent='No se pudo preparar el nivel.';return; }
  finally { simonStart.disabled=simonLevel.disabled=duelGame.disabled=false; }
  const color = () => Math.floor(Math.random() * 4);
  const voice=light=>!profile.voiceChance?null:Math.random()<profile.voiceChance?(light+1+Math.floor(Math.random()*3))%4:light;
  const lights = [color()],voices=[voice(lights[0])];
  const step = profile.step;
  const round = { lights, voices, profile, step, player: true };
  let timeout;
  const board = createSimonBoard((light) => {
    if (light !== lights[round.progress]) {
      stopSimonPractice(`Fallaste la secuencia. Completaste ${lights.length - 2} rondas.`);
      return;
    }
    round.progress++;
    if (round.progress === lights.length) {
      clearTimeout(timeout);
      timeout = setTimeout(nextRound, 350);
    }
    board.update(round);
  });
  function nextRound() {
    lights.push(color());voices.push(voice(lights.at(-1)));
    round.total = lights.length;
    round.progress = 0;
    round.showAt = Date.now() + 900;
    round.playAt = round.showAt + lights.length * step;
    round.deadline = round.playAt + profile.answerMs;
    board.update(round);
    timeout = setTimeout(() => stopSimonPractice(`Se acabó el tiempo. Completaste ${lights.length - 2} rondas.`), round.deadline - Date.now());
  }
  stopSimonPractice = (message) => { labMinigameMusic.stop();
    clearTimeout(timeout);
    board.destroy();
    for (const button of board.node.querySelectorAll('button')) button.disabled = true;
    simonFeedback.textContent = message;
    stopSimonPractice = undefined;
  };
    labMinigameMusic.start();
  simonArea.replaceChildren(board.node);
  simonFeedback.textContent = '';
  simonStart.textContent = 'Volver a intentar';
  nextRound();
});

const ropeStart = document.getElementById('lab-rope-start');
const ropeArea = document.getElementById('lab-rope-board');
let stopRopePractice;

duelGame.addEventListener('change', () => stopRopePractice?.());

ropeStart.addEventListener('click', () => {
  stopRopePractice?.();
  const start = Date.now() + 1200;
  let crossing = start;
  const crossings = [1800, 1500, 1120, 980, 1600, 1350, 900, 820, 1470, 940, 770, 1180, 750, 690, 1000, 650]
    .map((period) => crossing += period + Math.floor(Math.random() * 91) - 45);
  const state = { start, crossings, jumps: [], hit: [], offset: 0, own: 0, enabled: true, ended: false };
  const board = createRopeBoard(['Tu robot'], (jump) => state.jumps.push(jump));
  let index = 0;
  let timer;
  function check() {
    const crossing = crossings[index];
    const safe = state.jumps.some((jump) => jump >= crossing - ropeSafeStart && jump < crossing - ropeSafeEnd);
    if (safe && ++index < crossings.length) {
      timer = setTimeout(check, Math.max(0, crossings[index] - Date.now()));
      return;
    }
    labMinigameMusic.stop();
    state.ended = true;
    state.enabled = false;
    state.hit = [!safe];
    state.message = safe ? '¡Superaste todas las vueltas!' : `¡Tropezaste! Superaste ${index} vueltas.`;
    board.update(state);
  }
  stopRopePractice = () => {
    labMinigameMusic.stop();
    clearTimeout(timer);
    board.destroy();
    ropeArea.replaceChildren();
  };
  labMinigameMusic.start();
  ropeArea.replaceChildren(board.node);
  board.update(state);
  timer = setTimeout(check, crossings[0] - Date.now());
  ropeStart.textContent = 'Volver a intentar';
});

let stopMazePractice;
const mazeLevel = document.getElementById('lab-maze-level');
mazeLevel.addEventListener('change', () => stopMazePractice?.());
duelGame.addEventListener('change', () => stopMazePractice?.());
document.getElementById('lab-maze-start').addEventListener('click', async () => {
  stopMazePractice?.();
  const button = document.getElementById('lab-maze-start');
  const clock = document.getElementById('lab-maze-clock');
  const feedback = document.getElementById('lab-maze-feedback');
  button.disabled = duelGame.disabled = true;
  feedback.textContent = 'Abriendo el portal…';
  try {
    mazeLevel.disabled = true;
    const maze = await labRequest('laboratorio/laberinto?difficulty=' + encodeURIComponent(mazeLevel.value));
    let position = maze.start, active = true;
    const readyUntil = Date.now() + 3000;
    const deadline = readyUntil + maze.seconds * 1000;
    const distances = mazeDistances(maze);
    const board = createMazeBoard(maze, ['Tu explorador'], ['✦'], 0, direction => {
      if (!active || Date.now() < readyUntil || Date.now() >= deadline) return;
      const next = mazeNext(maze, position, direction);
      position = next;
      if (position === maze.goal) finish('¡Escapaste del Rift!');
      else board.update([position], true);
    });
    document.getElementById('lab-maze-board').replaceChildren(board.node);
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.min(maze.seconds,Math.ceil((deadline - Date.now()) / 1000)));
      clock.textContent = seconds + ' s';
      if(active)board.update([position],Date.now()>=readyUntil,{readyUntil:Date.now()<readyUntil?readyUntil:0});
      if (!seconds) finish('¡Tiempo! Te faltaron ' + distances[position] + ' pasos hasta el portal.');
    }, 100);
    function finish(message) {
      labMinigameMusic.stop();active = false; clearInterval(timer); board.update([position], false); feedback.textContent = message;
    }
    stopMazePractice = () => { labMinigameMusic.stop(); finish('Prueba detenida.'); board.destroy(); stopMazePractice = undefined; };
    labMinigameMusic.start();
    board.update([position], false,{readyUntil});
    clock.textContent = maze.seconds + ' s';
    feedback.textContent = 'Usa los cuatro botones para llegar al portal azul. Para probar sabotajes usa la sala de 2 equipos.';
    button.textContent = 'Otro laberinto';
  } catch {
    feedback.textContent = 'No se pudo preparar el laberinto. Intenta de nuevo.';
  } finally {
    button.disabled = duelGame.disabled = mazeLevel.disabled = false;
  }
});

document.getElementById('lab-maze-two').addEventListener('click', async event => {
  stopMazePractice?.();
  const button = event.currentTarget; button.disabled = true;
  const feedback = document.getElementById('lab-maze-feedback');
  feedback.textContent = 'Creando sala de prueba para dos equipos…';
  try {
    const response = await labRequest('salas', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({capacity:2,minutes:5,categories:['Ingenio'],difficulty:mazeLevel.value,practice:'maze'}) });
    sessionStorage.setItem('trivia-host-'+response.code,response.hostKey);
    location.assign('sala.html?codigo='+response.code+'&modo=anfitrion');
  } catch { feedback.textContent = 'No se pudo crear la prueba. Intenta de nuevo.'; button.disabled=false; }
});

let stopRunnerPractice;
const runnerMode=document.getElementById('lab-runner-mode');
runnerMode.addEventListener('change',()=>{stopRunnerPractice?.();document.getElementById('lab-runner-description').textContent=runnerMode.value==='rift'?'La cámara no se detiene: evita los obstáculos durante 35 segundos. Si el Rift te alcanza, quedas eliminado.':'Gana quien llegue primero. Chocar te frena. ¡Todos los controles están invertidos!';});
duelGame.addEventListener('change',()=>stopRunnerPractice?.());
document.getElementById('lab-runner-level').addEventListener('change',()=>stopRunnerPractice?.());
document.getElementById('lab-runner-start').addEventListener('click',async event=>{
  stopRunnerPractice?.();const button=event.currentTarget;button.disabled=true;duelGame.disabled=true;
  const feedback=document.getElementById('lab-runner-feedback');feedback.textContent='Preparando pista…';
  try{
    const {track,seconds}=await labRequest('laboratorio/carrera?difficulty='+encodeURIComponent(document.getElementById('lab-runner-level').value)+'&mode='+runnerMode.value);
    const start=Date.now()+3000,deadline=start+seconds*1000,player=runnerPlayer(start);
    let active=true,timer;
    const board=createRunnerBoard(track,['Tu ficha · Nova'],['nova'],0,(input,at)=>{if(active&&at>=start){runnerAdvance(player,track,at);runnerCommand(player,input,at,at);}});
    function update(){
      const now=Date.now();if(active&&now>=start)runnerAdvance(player,track,Math.min(now,deadline));
      if(active&&(player.finishAt!==null||player.eliminatedAt!==null||now>=deadline)){labMinigameMusic.stop();active=false;clearInterval(timer);feedback.textContent=player.eliminatedAt!==null?'¡El Rift te alcanzó! Sobreviviste '+((player.eliminatedAt-start)/1000).toFixed(1)+' s.':track.mode==='rift'?'¡Sobreviviste al Rift! '+player.hits+' choques.':player.finishAt!==null?'¡Llegaste a la meta! '+player.hits+' choques.':'¡Tiempo! Avanzaste '+Math.floor(player.progress/track.finish*100)+'%.';}
      board.update({players:[player],start,deadline,offset:0,readyUntil:now<start?start:0,enabled:active,finished:!active,message:!active?feedback.textContent:''});
    }
    document.getElementById('lab-runner-board').replaceChildren(board.node);timer=setInterval(update,100);update();
    stopRunnerPractice=()=>{ labMinigameMusic.stop();active=false;clearInterval(timer);board.destroy();stopRunnerPractice=undefined;};
    labMinigameMusic.start();
    feedback.textContent='Amarillo: brinca. Azul: agáchate. Rosa: cambia de carril. Los controles están al revés.';button.textContent='Otra carrera';
  }catch{feedback.textContent='No se pudo preparar la carrera. Intenta de nuevo.';}
  finally{button.disabled=false;duelGame.disabled=false;}
});
document.getElementById('lab-runner-two').addEventListener('click',async event=>{
  stopRunnerPractice?.();const button=event.currentTarget;button.disabled=true;
  const feedback=document.getElementById('lab-runner-feedback');feedback.textContent='Creando sala para dos corredores…';
  try{
    const response=await labRequest('salas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({capacity:2,minutes:5,categories:['Ingenio'],difficulty:document.getElementById('lab-runner-level').value,practice:'runner',runnerMode:runnerMode.value})});
    sessionStorage.setItem('trivia-host-'+response.code,response.hostKey);location.assign('sala.html?codigo='+response.code+'&modo=anfitrion');
  }catch{feedback.textContent='No se pudo crear la prueba.';button.disabled=false;}
});

window.triviaStopLabGames=()=>{
  if(run?.active)finishPractice(run,'Prueba detenida.');
  stopWordPractice?.('Prueba detenida.');stopJigsawPractice?.('Prueba detenida.');
  stopHangmanPractice?.('Prueba detenida.');stopPlanetPractice?.('Prueba detenida.');
  stopSimonPractice?.('Prueba detenida.');stopRopePractice?.();stopRopePractice=undefined;
  stopMazePractice?.();stopRunnerPractice?.();labMinigameMusic.stop();
};
