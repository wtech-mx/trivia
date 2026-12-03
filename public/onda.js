'use strict';

function createAudioWaveform({ readRange, writeRange, formatTime }) {
  const el = (id) => document.getElementById(id);
  const track = el('wave-track');
  const canvas = el('wave-canvas');
  const brush = canvas.getContext('2d');
  const startHandle = el('wave-start');
  const endHandle = el('wave-end');
  const play = el('wave-play');
  const pan = el('wave-pan');
  let context, buffer, peaks, selection, player, frame, drag, request;
  let generation = 0;
  let viewStart = 0;
  let viewLength = 0;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function stop() {
    cancelAnimationFrame(frame);
    if (player) {
      player.onended = null;
      player.stop();
      player.disconnect();
      player = null;
    }
    el('wave-playhead').hidden = true;
    play.textContent = '▶ Escuchar selección';
  }

  function getPeaks(audio) {
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    return Float32Array.from({ length: 4096 }, (_, i) => {
      const first = Math.floor(i * audio.length / 4096);
      const last = Math.floor((i + 1) * audio.length / 4096);
      const stride = Math.max(1, Math.floor((last - first) / 36));
      let peak = 0;
      for (let j = first; j < last; j += stride) {
        for (const channel of channels) peak = Math.max(peak, Math.abs(channel[j]));
      }
      return peak;
    });
  }

  function percent(seconds) { return (seconds - viewStart) / viewLength * 100; }

  function draw() {
    if (!buffer || !selection) return;
    const { width, height } = track.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    brush.scale(ratio, ratio);
    brush.fillStyle = '#b795e8';
    for (let x = 0; x < width; x += 2) {
      const position = (viewStart + viewLength * x / width) / buffer.duration;
      const peak = peaks[Math.min(peaks.length - 1, Math.floor(position * peaks.length))];
      const amplitude = Math.max(1, peak * height * .9);
      brush.fillRect(x, (height - amplitude) / 2, 1.25, amplitude);
    }
    const from = clamp(percent(selection.start), 0, 100);
    const to = clamp(percent(selection.end), 0, 100);
    el('wave-selection').style.left = `${from}%`;
    el('wave-selection').style.width = `${to - from}%`;
    for (const [name, handle] of [['start', startHandle], ['end', endHandle]]) {
      const position = percent(selection[name]);
      handle.hidden = position < -.001 || position > 100.001;
      handle.style.left = `${clamp(position, 0, 100)}%`;
      handle.setAttribute('aria-valuemin', '0');
      handle.setAttribute('aria-valuemax', buffer.duration.toFixed(3));
      handle.setAttribute('aria-valuenow', selection[name].toFixed(3));
      handle.setAttribute('aria-valuetext', formatTime(selection[name]));
    }
    el('wave-visible-start').textContent = formatTime(viewStart);
    el('wave-visible-end').textContent = formatTime(viewStart + viewLength);
    el('wave-length').textContent = `${Number((selection.end - selection.start).toFixed(3))} s seleccionados`;
    el('wave-out').disabled = viewLength >= buffer.duration;
    el('wave-in').disabled = viewLength <= Math.min(buffer.duration, 5);
    el('wave-pan-field').hidden = viewLength >= buffer.duration;
    pan.max = Math.max(0, buffer.duration - viewLength);
    pan.value = viewStart;
  }

  function setSelection(start, end) {
    stop();
    selection = { start, end };
    writeRange({ start: Number(start.toFixed(3)), end: Number(end.toFixed(3)) });
    draw();
  }

  function editHandle(name, time) {
    if (name === 'start') {
      setSelection(clamp(time, Math.max(0, selection.end - 30), selection.end - 1), selection.end);
    } else {
      setSelection(selection.start, clamp(time, selection.start + 1, Math.min(buffer.duration, selection.start + 30)));
    }
  }

  function pointerTime(event) {
    const rect = track.getBoundingClientRect();
    return viewStart + viewLength * clamp((event.clientX - rect.left) / rect.width, 0, 1);
  }

  track.addEventListener('pointerdown', (event) => {
    if (!buffer || event.button !== 0) return;
    const time = pointerTime(event);
    if (event.target === startHandle || event.target === endHandle) {
      drag = { pointer: event.pointerId, name: event.target === startHandle ? 'start' : 'end' };
      track.setPointerCapture(event.pointerId);
      return;
    }
    const length = selection.end - selection.start;
    const from = clamp(time - length / 2, 0, buffer.duration - length);
    setSelection(from, from + length);
  });
  track.addEventListener('pointermove', (event) => {
    if (drag?.pointer === event.pointerId) editHandle(drag.name, pointerTime(event));
  });
  track.addEventListener('lostpointercapture', () => { drag = null; });
  for (const [name, handle] of [['start', startHandle], ['end', endHandle]]) {
    handle.addEventListener('keydown', (event) => {
      if (!buffer) return;
      const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (!direction && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const position = direction ? selection[name] + direction * (event.shiftKey ? 1 : .1)
        : event.key === 'Home' ? 0 : buffer.duration;
      editHandle(name, position);
    });
  }

  function zoom(factor) {
    if (!buffer) return;
    const middle = viewStart + viewLength / 2;
    const selectionMiddle = (selection.start + selection.end) / 2;
    const anchor = percent(selectionMiddle) >= 0 && percent(selectionMiddle) <= 100 ? selectionMiddle : middle;
    viewLength = clamp(viewLength * factor, Math.min(5, buffer.duration), buffer.duration);
    viewStart = clamp(anchor - viewLength / 2, 0, buffer.duration - viewLength);
    draw();
  }
  el('wave-in').addEventListener('click', () => zoom(.5));
  el('wave-out').addEventListener('click', () => zoom(2));
  pan.addEventListener('input', () => { viewStart = Number(pan.value); draw(); });
  new ResizeObserver(draw).observe(track);

  play.addEventListener('click', async () => {
    if (player) { stop(); return; }
    if (!buffer || play.disabled) return;
    const version = generation;
    play.disabled = true;
    try {
      await context.resume();
      if (version !== generation || !buffer) return;
      const { start, end } = selection;
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      player = node;
      player.onended = () => {
        if (player !== node) return;
        player.disconnect();
        player = null;
        stop();
      };
      const began = context.currentTime;
      player.start(began, start, end - start);
      play.textContent = '■ Detener selección';
      function playhead() {
        if (player !== node) return;
        const position = percent(start + context.currentTime - began);
        el('wave-playhead').hidden = position < 0 || position > 100;
        el('wave-playhead').style.left = `${clamp(position, 0, 100)}%`;
        frame = requestAnimationFrame(playhead);
      }
      playhead();
    } catch {
      stop();
      el('wave-status').textContent = 'No se pudo reproducir la selección.';
    } finally {
      play.disabled = false;
    }
  });

  function syncFromFields() {
    if (!buffer) return;
    try {
      const range = readRange();
      if (range.end <= buffer.duration + .001) {
        stop();
        selection = range;
        draw();
      }
    } catch {
      // Keep showing the last valid range while the user types.
    }
  }

  async function load(file, source, active) {
    const version = ++generation;
    request?.abort();
    request = new AbortController();
    stop();
    buffer = peaks = selection = null;
    el('audio-wave').hidden = !active;
    el('wave-controls').hidden = true;
    const status = el('wave-status');
    if (!active || (!file && !source)) {
      status.textContent = 'Carga un archivo para ver su forma de onda.';
      return;
    }
    if (file?.size > 15 * 1024 * 1024) {
      status.textContent = 'El archivo supera 15 MB.';
      return;
    }
    status.textContent = 'Leyendo la pista…';
    try {
      const response = file ? null : await fetch(source, { signal: request.signal });
      if (response && !response.ok) throw new Error();
      const bytes = await (file ?? response).arrayBuffer();
      if (version !== generation) return;
      context ??= new AudioContext({ sampleRate: 22050 });
      const decoded = await context.decodeAudioData(bytes);
      if (version !== generation) return;
      if (decoded.duration < 1) throw new Error();
      buffer = decoded;
      peaks = getPeaks(decoded);
      viewStart = 0;
      viewLength = decoded.duration;
      let range;
      try { range = readRange(); } catch { range = null; }
      if (!range || range.end > decoded.duration) range = { start: 0, end: Math.min(5, decoded.duration) };
      status.textContent = 'Toca la onda para mover la selección. Arrastra los marcadores para ajustarla.';
      el('wave-controls').hidden = false;
      setSelection(range.start, range.end);
    } catch {
      if (version === generation) status.textContent = 'No se pudo dibujar la pista. Puedes indicar el inicio y el fin abajo.';
    }
  }

  return { load, syncFromFields, stop };
}
