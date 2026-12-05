'use strict';

const $ = (id) => document.getElementById(id);
const form = $('question-form');
const category = $('question-category');
const level = $('question-level');
const filter = $('filter-category');
const mediaFilter = $('filter-media');
const type = $('question-type');
const asset = $('question-asset');
const seconds = $('question-seconds');
const audioStart = $('audio-start');
const audioEnd = $('audio-end');
const preview = $('question-preview');
const removeDialog = $('delete-question');
const save = $('save-question');
const formats = { image: 'image/jpeg,image/png,image/webp', audio: '.mp3,.wav,.ogg,.m4a,.aac,.opus,.webm,.weba,.3gp,.3gpp,.3g2,audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/webm,audio/3gpp,video/3gpp,audio/3gpp2,video/3gpp2', video: '.mp4,.webm' };
const formatNames = { text: 'Texto', image: 'Imagen', audio: 'Audio', video: 'Video' };
let catalog;
let editing;
let deleting;
let previewUrl;
let pending = false;
let page = 0;

const optionFields = Array.from({ length: 4 }, (_, index) => {
  const letter = 'ABCD'[index];
  const row = document.createElement('div');
  row.className = 'option-row';
  const radioLabel = document.createElement('label');
  radioLabel.className = 'option-radio';
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'correct';
  radio.value = String(index);
  radio.required = true;
  radio.defaultChecked = index === 0;
  radio.setAttribute('aria-label', `Marcar opción ${letter} como correcta`);
  radioLabel.append(radio);

  const input = document.createElement('input');
  input.name = 'options[]';
  input.placeholder = `Opción ${letter}`;
  input.setAttribute('aria-label', `Opción ${letter}`);
  input.maxLength = 125;
  input.required = true;
  const picture = document.createElement('img');
  picture.className = 'option-thumbnail';
  picture.alt = `Vista previa de la opción ${letter}`;
  picture.hidden = true;
  const upload = document.createElement('input');
  upload.type = 'file';
  upload.name = `optionImages[${index}]`;
  upload.accept = 'image/jpeg,image/png,image/webp';
  upload.setAttribute('aria-label', `Imagen para la opción ${letter}`);
  const uploadLabel = document.createElement('label');
  uploadLabel.className = 'option-upload';
  uploadLabel.append(`Imagen ${letter}`, upload);
  const removed = document.createElement('input');
  removed.type = 'hidden';
  removed.name = `removeImages[${index}]`;
  removed.value = '1';
  removed.disabled = true;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'editor-link editor-danger';
  remove.textContent = 'Quitar imagen';
  remove.hidden = true;
  const attachment = document.createElement('div');
  attachment.className = 'option-attachment';
  attachment.append(picture, uploadLabel, removed, remove);
  row.append(radioLabel, input, attachment);
  $('option-fields').append(row);
  let objectUrl;
  function refresh() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = upload.files[0] ? URL.createObjectURL(upload.files[0]) : null;
    const src = objectUrl ?? (removed.disabled ? editing?.optionImages?.[index] : null);
    picture.hidden = remove.hidden = !src;
    if (src) picture.src = src;
    else picture.removeAttribute('src');
    input.required = !src;
  }
  upload.addEventListener('change', () => { removed.disabled = true; refresh(); });
  remove.addEventListener('click', () => {
    upload.value = '';
    removed.disabled = false;
    refresh();
  });
  return { input, upload, removed, picture, refresh };
});

function status(message = '', error = false) {
  $('editor-status').textContent = message;
  $('editor-status').classList.toggle('error', error);
}

async function api(path, options = {}) {
  const response = await fetch(`banco/${path}`, {
    ...options,
    headers: { Accept: 'application/json', 'X-Trivia-Editor': '1' },
    cache: 'no-store',
  });
  if (response.status === 204) return;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || 'No se pudo completar la operación.');
    error.rows = Array.isArray(body.errors) ? body.errors : [];
    throw error;
  }
  return body;
}

let thumbnailUrl;

function refreshMediaThumbnail() {
  const figure = $('asset-thumbnail');
  const slot = $('asset-thumbnail-media');
  slot.replaceChildren();
  if (thumbnailUrl) URL.revokeObjectURL(thumbnailUrl);
  thumbnailUrl = undefined;
  figure.hidden = true;

  const kind = type.value;
  if (kind !== 'image' && kind !== 'video') return;
  const file = asset.files[0];
  const saved = editing?.media?.type === kind ? editing.media.src : null;
  if (!file && !saved) return;

  const media = document.createElement(kind === 'image' ? 'img' : 'video');
  if (kind === 'image') {
    media.alt = 'Imagen de la pista';
  } else {
    media.controls = true;
    media.playsInline = true;
    media.preload = 'metadata';
    media.setAttribute('aria-label', 'Video de la pista');
  }
  if (file) thumbnailUrl = URL.createObjectURL(file);
  media.addEventListener('error', () => {
    if (media.parentElement === slot) slot.textContent = 'No se pudo mostrar la miniatura.';
  }, { once: true });
  media.src = (thumbnailUrl ?? saved) + (kind === 'video' ? '#t=0.001' : '');
  $('asset-thumbnail-label').textContent = file ? 'Archivo seleccionado' : 'Archivo guardado';
  slot.append(media);
  figure.hidden = false;
}

function syncMedia() {
  refreshMediaThumbnail();
  const hasMedia = type.value !== 'text';
  const audio = type.value === 'audio';
  const keepsAsset = editing?.media?.type === type.value && !!editing.media.src;
  $('asset-fields').hidden = !hasMedia;
  asset.disabled = !hasMedia;
  $('seconds-field').hidden = !hasMedia || audio;
  seconds.disabled = !hasMedia || audio;
  $('audio-range').hidden = !audio;
  audioStart.disabled = audioEnd.disabled = !audio;
  audioStart.required = audioEnd.required = audio;
  asset.required = hasMedia && !keepsAsset;
  seconds.required = hasMedia && !audio;
  asset.accept = formats[type.value] ?? '';
  $('asset-hint').textContent = keepsAsset
    ? 'Puedes conservar el archivo actual o elegir uno nuevo.'
    : audio ? 'MP3, M4A, AAC, WAV, OGG/Opus, WebM o 3GP de solo audio. Máximo 15 MB; selecciona un fragmento de hasta 30 segundos.'
      : 'Máximo 15 MB. Usa una pista de 2 a 30 segundos.';
}

function timeLabel(seconds) {
  const remainder = Number((seconds % 60).toFixed(3));
  return `${Math.floor(seconds / 60)}:${remainder < 10 ? '0' : ''}${remainder}`;
}

function audioRange() {
  function parse(value) {
    const match = value.trim().match(/^(?:(\d{1,4}):([0-5]?\d(?:\.\d{1,3})?)|(\d{1,6}(?:\.\d{1,3})?))$/);
    if (!match) return NaN;
    return match[3] === undefined ? Number(match[1]) * 60 + Number(match[2]) : Number(match[3]);
  }
  const start = parse(audioStart.value);
  const end = parse(audioEnd.value);
  const durationMs = Math.round((end - start) * 1000);
  if (!Number.isFinite(durationMs) || durationMs < 1000 || durationMs > 30000) {
    throw new Error('Usa tiempos como 1:20 y 1:25. El fragmento debe durar entre 1 y 30 segundos.');
  }
  return { start, end };
}

async function checkAudioDuration(range, file, source) {
  const temporary = file ? URL.createObjectURL(file) : null;
  const probe = new Audio();
  try {
    const duration = await new Promise((resolve, reject) => {
      const fail = () => reject(new Error('No se pudo leer la duración del audio.'));
      const timer = setTimeout(fail, 6000);
      probe.preload = 'metadata';
      probe.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(probe.duration); }, { once: true });
      probe.addEventListener('error', () => { clearTimeout(timer); fail(); }, { once: true });
      probe.src = temporary ?? source;
    });
    if (Number.isFinite(duration) && range.end > duration + .05) {
      throw new Error(`El fin del fragmento supera la duración del audio (${timeLabel(duration)}).`);
    }
  } finally {
    probe.removeAttribute('src');
    probe.load();
    if (temporary) URL.revokeObjectURL(temporary);
  }
}

function selectQuestion(question = null) {
  editing = question;
  $('import-reference').textContent = question?.reference ? `Referencia privada: ${question.reference}` : '';
  form.reset();
  level.value = question?.difficulty ?? 'Medio';
  if (question) {
    category.value = question.category;
    type.value = question.media?.type ?? 'text';
    $('question-prompt').value = question.prompt;
    optionFields.forEach(({ input }, index) => { input.value = question.options[index]; });
    form.querySelectorAll('[name="correct"]')[question.correct].checked = true;
    seconds.value = question.media ? question.media.duration / 1000 : 5;
    if (question.media?.type === 'audio') {
      const start = (question.media.offset ?? 0) / 1000;
      audioStart.value = timeLabel(start);
      audioEnd.value = timeLabel(start + question.media.duration / 1000);
    }
  }
  optionFields.forEach(({ removed, refresh }) => { removed.disabled = true; refresh(); });
  $('form-title').textContent = question ? 'Editar pregunta' : 'Nueva pregunta';
  $('cancel-edit').hidden = !question;
  syncMedia();
  refreshWaveform();
}

function renderCatalog() {
  const selected = filter.value;
  const selectedType = mediaFilter.value;
  const questions = catalog.questions.filter((question) =>
    (!selected || question.category === selected) && (!selectedType || (question.media?.type ?? 'text') === selectedType));
  const pages = Math.max(1, Math.ceil(questions.length / 30));
  page = Math.max(0, Math.min(page, pages - 1));
  $('page-prev').disabled = page === 0;
  $('page-next').disabled = page >= pages - 1;
  const base = selected ? (catalog.baseCounts[selected] ?? 0) : Object.values(catalog.baseCounts).reduce((sum, count) => sum + count, 0);
  $('catalog-count').textContent = selectedType
    ? `${questions.length} propias · ${formatNames[selectedType]} · Página ${page + 1} de ${pages}`
    : `${questions.length} propias · ${base} incluidas con el juego · Página ${page + 1} de ${pages}`;
  $('question-list').replaceChildren(...questions.slice(page * 30, (page + 1) * 30).map((question) => {
    const row = document.createElement('li');
    row.className = 'question-row';
    row.dataset.mediaType = question.media?.type ?? 'text';
    row.dataset.category = question.category;
    const prompt = document.createElement('p');
    prompt.textContent = question.prompt;
    const meta = document.createElement('div');
    meta.className = 'hint';
    meta.textContent = `${question.category} · ${question.difficulty ?? 'Medio'} · ${formatNames[question.media?.type ?? 'text']}`;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'editor-link';
    edit.textContent = 'Editar';
    edit.addEventListener('click', () => {
      if (pending) return;
      selectQuestion(question);
      status();
      $('question-prompt').focus();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'editor-link editor-danger';
    remove.textContent = 'Eliminar';
    remove.addEventListener('click', () => {
      if (pending) return;
      deleting = question;
      $('delete-prompt').textContent = question.prompt;
      removeDialog.returnValue = '';
      removeDialog.showModal();
    });
    const actions = document.createElement('div');
    actions.className = 'editor-actions';
    actions.append(edit, remove);
    row.append(meta, prompt);
    if (question.reference) {
      const reference = document.createElement('p');
      reference.className = 'hint';
      reference.textContent = `Referencia privada: ${question.reference}`;
      row.append(reference);
    }
    if (['audio', 'video', 'image'].includes(question.media?.type)) {
      const attachment = document.createElement('span');
      const state = question.mediaStatus ?? (question.media.src ? 'available' : 'missing');
      attachment.className = 'media-file-status';
      attachment.dataset.state = state;
      attachment.textContent = state === 'available' ? 'Archivo cargado'
        : state === 'external' ? 'Enlace externo' : !question.media.src ? 'Pendiente de cargar archivo · No participa en partidas' : 'Sin archivo disponible';
      row.append(attachment);
    }
    row.append(actions);
    return row;
  }));
}

type.addEventListener('change', () => {
  asset.value = '';
  syncMedia();
  refreshWaveform();
});
for (const control of [filter, mediaFilter]) {
  control.addEventListener('change', () => { page = 0; if (catalog) renderCatalog(); });
}
$('page-prev').addEventListener('click', () => { page--; renderCatalog(); });
$('page-next').addEventListener('click', () => { page++; renderCatalog(); });
$('import-questions').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending || !catalog) return;
  const importForm = event.currentTarget;
  const button = importForm.querySelector('button');
  const message = $('import-status');
  const errors = $('import-errors');
  pending = save.disabled = button.disabled = true;
  message.textContent = 'Validando e importando…';
  errors.replaceChildren();
  try {
    const result = await api('importar', { method: 'POST', body: new FormData(importForm) });
    message.textContent = `${result.imported} importadas · ${result.duplicates} duplicadas omitidas.${result.pending ? ` ${result.pending} pendientes de cargar archivo; no participan en partidas.` : ''}`;
    importForm.reset();
    catalog = await api('datos');
    const importedIds = new Set(result.importedIds ?? []);
    catalog.questions.sort((a, b) => Number(importedIds.has(b.id)) - Number(importedIds.has(a.id)));
    filter.value = '';
    mediaFilter.value = '';
    page = 0;
    renderCatalog();
  } catch (error) {
    message.textContent = error.message;
    errors.replaceChildren(...(error.rows ?? []).map((row) => {
      const item = document.createElement('li');
      item.textContent = row;
      return item;
    }));
  } finally {
    pending = save.disabled = button.disabled = false;
  }
});
$('cancel-edit').addEventListener('click', () => { if (!pending) { selectQuestion(); status(); } });
$('preview-question').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  waveform.stop();
  const data = new FormData(form);
  const currentType = type.value;
  const file = asset.files[0];
  let range;
  if (currentType === 'audio') {
    try { range = audioRange(); }
    catch (error) { status(error.message, true); return; }
  }
  $('preview-category').textContent = category.value;
  $('preview-prompt').textContent = data.get('prompt');
  $('preview-options').replaceChildren(...data.getAll('options[]').map((answer, index) => {
    const item = document.createElement('li');
    const correct = index === Number(data.get('correct'));
    const { picture } = optionFields[index];
    if (!picture.hidden) {
      const image = document.createElement('img');
      image.src = picture.src;
      image.alt = `Imagen de la opción ${'ABCD'[index]}`;
      item.append(image);
    }
    item.append(`${correct ? '✓ ' : ''}${answer || `Opción ${'ABCD'[index]}`}`);
    item.classList.toggle('is-correct', correct);
    return item;
  }));
  if (currentType !== 'text') {
    const media = document.createElement(currentType === 'image' ? 'img' : currentType);
    if (currentType === 'image') media.alt = 'Imagen de la pista';
    else {
      media.controls = true;
      media.playsInline = true;
    }
    previewUrl = file ? URL.createObjectURL(file) : undefined;
    media.src = previewUrl ?? editing.media.src;
    if (range) {
      media.src += `#t=${range.start},${range.end}`;
      media.addEventListener('play', () => {
        if (media.currentTime < range.start || media.currentTime >= range.end) media.currentTime = range.start;
      });
      media.addEventListener('timeupdate', () => { if (media.currentTime >= range.end) media.pause(); });
    }
    $('preview-media').replaceChildren(media);
  }
  preview.showModal();
});
preview.addEventListener('close', () => {
  $('preview-media').replaceChildren();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending || !catalog) return;
  const id = editing?.id;
  const data = new FormData(form);
  if (asset.files[0]?.size > 15 * 1024 * 1024) {
    status('El archivo supera 15 MB.', true);
    return;
  }
  if (optionFields.some(({ upload }) => upload.files[0]?.size > 10 * 1024 * 1024)) {
    status('Cada imagen de respuesta puede pesar hasta 10 MB.', true);
    return;
  }
  pending = save.disabled = true;
  status('Guardando…');
  try {
    if (data.get('type') === 'audio') {
      await checkAudioDuration(audioRange(), asset.files[0], editing?.media?.src);
    }
    const question = await api(id ? `preguntas/${id}` : 'preguntas', { method: 'POST', body: data });
    catalog.questions = catalog.questions.filter((entry) => entry.id !== question.id);
    catalog.questions.unshift(question);
    selectQuestion();
    category.value = question.category;
    renderCatalog();
    status('Pregunta guardada.');
  } catch (error) {
    status(error.message, true);
  } finally {
    pending = save.disabled = false;
  }
});

removeDialog.addEventListener('close', async () => {
  if (removeDialog.returnValue !== 'confirm' || !deleting || pending) return;
  const { id } = deleting;
  pending = save.disabled = true;
  try {
    await api(`preguntas/${id}`, { method: 'DELETE' });
    catalog.questions = catalog.questions.filter((question) => question.id !== id);
    if (editing?.id === id) selectQuestion();
    renderCatalog();
    status('Pregunta eliminada.');
  } catch (error) {
    status(error.message, true);
  } finally {
    pending = save.disabled = false;
  }
});

const waveform = createAudioWaveform({
  readRange: audioRange,
  writeRange: ({ start, end }) => {
    audioStart.value = timeLabel(start);
    audioEnd.value = timeLabel(end);
  },
  formatTime: timeLabel,
});

function refreshWaveform() {
  const active = type.value === 'audio';
  const source = editing?.media?.type === 'audio' ? editing.media.src : null;
  waveform.load(asset.files[0], source, active);
}

asset.addEventListener('change', () => {
  refreshMediaThumbnail();
  refreshWaveform();
});
for (const field of [audioStart, audioEnd]) field.addEventListener('input', waveform.syncFromFields);

save.disabled = true;
syncMedia();
api('datos').then((data) => {
  catalog = data;
  for (const name of catalog.categories) {
    category.add(new Option(name, name));
    filter.add(new Option(name, name));
  }
  for (const name of catalog.levels) level.add(new Option(name, name));
  level.value = 'Medio';
  save.disabled = false;
  renderCatalog();
}).catch((error) => status(error.message, true));

