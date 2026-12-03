'use strict';

const ropeJumpDuration = 500;
const ropeSafeStart = 430;
const ropeSafeEnd = 80;

function createRopeBoard(names, onJump) {
  const node = document.createElement('div');
  node.className = 'rope-game';
  const stage = document.createElement('div');
  stage.className = 'rope-stage';
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 220;
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  const ctx = canvas.getContext('2d');
  const players = names.map((name) => {
    const player = document.createElement('div');
    player.className = 'rope-player';
    const figure = document.createElement('i');
    figure.setAttribute('aria-hidden', 'true');
    const label = document.createElement('strong');
    label.textContent = name;
    player.append(figure, label);
    stage.append(player);
    return { player, figure };
  });
  const status = document.createElement('p');
  status.className = 'rope-status';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'planet-pump';
  button.textContent = '¡Saltar!';
  button.hidden = !onJump;
  button.addEventListener('keydown', (event) => { if (event.repeat) event.preventDefault(); });
  node.append(stage, status, button);
  let state;
  let frame;
  let localJump = -Infinity;
  button.addEventListener('click', () => {
    const now = Date.now() - state.offset;
    if (!state.enabled || now < state.start || now >= state.crossings.at(-1) || now - localJump < ropeJumpDuration) return;
    localJump = now;
    onJump(now);
  });

  function draw() {
    if(window.triviaPauseActive){frame=requestAnimationFrame(draw);return;}
    const { start, crossings, jumps, hit, offset, own, ended } = state;
    const now = Date.now() - offset;
    const index = crossings.findIndex((crossing) => crossing > now);
    const crossing = crossings[index];
    const previous = index > 0 ? crossings[index - 1] : start;
    const phase = index < 0 ? 1 : Math.max(0, (now - previous) / (crossing - previous));
    const approach = crossing - now;
    const cue = index >= 0 && !ended && now >= start && approach <= ropeSafeStart && approach > ropeSafeEnd;
    stage.classList.toggle('rope-cue', cue);
    canvas.classList.toggle('rope-front', phase >= .5);
    ctx.clearRect(0, 0, 600, 220);
    ctx.beginPath();
    ctx.moveTo(26, 102);
    ctx.quadraticCurveTo(300, 102 + 170 * Math.cos(phase * Math.PI * 2), 574, 102);
    ctx.strokeStyle = cue ? '#daff83' : '#bc95ff';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 6;
    ctx.stroke();
    players.forEach(({ player, figure }, i) => {
      const jump = i === own ? Math.max(localJump, jumps[i] ?? -Infinity) : jumps[i] ?? -Infinity;
      const age = (now - jump) / ropeJumpDuration;
      const lift = age >= 0 && age < 1 ? Math.sin(age * Math.PI) * 65 : 0;
      figure.style.transform = `translateY(-${lift}px)`;
      player.classList.toggle('rope-hit', Boolean(hit[i]));
    });
    const message = ended ? state.message : now < start ? 'Prepárate…'
      : cue ? '¡SALTA!' : index < 0 ? 'Última vuelta' : `Vuelta ${index + 1} de ${crossings.length}`;
    if (status.textContent !== message) status.textContent = message;
    button.disabled = !state.enabled || now < start || index < 0;
    frame = ended ? undefined : requestAnimationFrame(draw);
  }
  return {
    node,
    update(next) {
      state = next;
      if (!frame || next.ended) {
        cancelAnimationFrame(frame);
        draw();
      }
    },
    destroy() { cancelAnimationFrame(frame); },
  };
}


