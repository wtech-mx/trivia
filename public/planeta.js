'use strict';

function createPlanetRace(names, target, onPress) {
  const node = document.createElement('div');
  node.className = 'planet-race';
  const lanes = names.map((name) => {
    const lane = document.createElement('div');
    lane.className = 'planet-lane';
    const label = document.createElement('strong');
    label.textContent = name;
    const sky = document.createElement('div');
    sky.className = 'planet-sky';
    sky.setAttribute('aria-hidden', 'true');
    const planet = document.createElement('i');
    planet.className = 'planet-sphere';
    const burst = document.createElement('i');
    burst.className = 'planet-burst';
    sky.append(planet, burst);
    const meter = document.createElement('progress');
    meter.max = target;
    meter.setAttribute('aria-label', `Presión de ${name}`);
    const count = document.createElement('span');
    lane.append(label, sky, meter, count);
    node.append(lane);
    return { lane, meter, count };
  });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'planet-pump';
  button.textContent = '¡Inflar!';
  button.hidden = !onPress;
  button.addEventListener('keydown', (event) => {
    if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
  });
  if (onPress) button.addEventListener('click', onPress);
  node.append(button);

  return {
    node,
    update(scores, enabled) {
      lanes.forEach(({ lane, meter, count }, index) => {
        const presses = scores[index];
        lane.style.setProperty('--planet-scale', .38 + presses / target * .62);
        lane.classList.toggle('planet-exploded', presses >= target);
        meter.value = presses;
        count.textContent = presses >= target ? '¡Estalló!' : `${presses} / ${target}`;
      });
      button.disabled = !enabled;
    },
  };
}
