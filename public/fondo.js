'use strict';

function backgroundScene(room) {
  if (!room?.host) return null;
  if (!room.started) return { track: 'pixel-peeker-polka.mp3', volume: .24 };
  const game = room.game;
  if (!game || game.phase === 'finished') return null;
  if (['duel_instructions','duel_ready','duel'].includes(game.phase)) return { track: 'minijuegos.mp3', volume: .3 };
  if (game.clue && game.clue.type !== 'image') return null;
  if (['moving', 'reverting', 'result_move'].includes(game.phase)) {
    return { track: 'santa-christmas-background.mp3', volume: .24 };
  }
  const quiet = ['countdown', 'attention', 'question', 'steal', 'steal_ready', 'steal_answer'].includes(game.phase)
    || game.clue?.type === 'image';
  return quiet ? { track: 'santa-christmas-background.mp3', volume: .10 }
    : { track: 'santa-christmas-background.mp3', volume: .20 };
}

const background = (() => {
  const buffers = new Map();
  let target = null;
  let active = null;
  let generation = 0;
  let ducked=false, desiredVolume=0;

  function fade(context, loop, volume, seconds) {
    const now = context.currentTime;
    const level = loop.gain.gain;
    if (typeof level.cancelAndHoldAtTime === 'function') {
      level.cancelAndHoldAtTime(now);
    } else {
      const current = level.value;
      level.cancelScheduledValues(now);
      level.setValueAtTime(current, now);
    }
    level.linearRampToValueAtTime(volume, now + seconds);
  }

  function retire(context, seconds) {
    if (!active) return;
    fade(context, active, 0, seconds);
    active.source.stop(context.currentTime + seconds + .03);
    active = null;
  }

  function load(context, track) {
    if (!buffers.has(track)) {
      const promise = fetch(`media/fondo/${track.includes('.')?track:track+'.wav'}`).then((response) => {
        if (!response.ok) throw new Error('Audio de fondo no disponible.');
        return response.arrayBuffer();
      }).then((bytes) => context.decodeAudioData(bytes)).catch((error) => {
        buffers.delete(track);
        throw error;
      });
      buffers.set(track, promise);
    }
    return buffers.get(track);
  }

  function setBackground(context, scene) {
    if (!context) return;
    const key = scene ? `${scene.track}:${scene.volume}` : '';
    if (key === target) return;
    target = key;
    desiredVolume=scene?.volume??0;
    const version = ++generation;
    if (!scene) {
      retire(context, .16);
      return;
    }
    if (active?.track === scene.track) {
      fade(context, active, scene.volume*(ducked?.36:1), .28);
      return;
    }

    load(context, scene.track).then((buffer) => {
      if (version !== generation) return;
      retire(context, .28);
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain).connect(context.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      active = { track: scene.track, source, gain, context };
      source.start();
      fade(context, active, scene.volume*(ducked?.36:1), .36);
    }).catch(() => {
      // A missing background file must not interrupt the game or its effects.
    });
  }
  setBackground.duck=value=>{
    if(ducked===value)return;ducked=value;
    if(active)fade(active.context,active,desiredVolume*(ducked?.36:1),.06);
  };
  return setBackground;
})();
