'use strict';

const scanner = el('replay-scanner');
const cameraPreview = el('scanner-preview');
const photoInput = el('scanner-photo');
const scanStatus = el('scanner-status');
const scanCanvas = document.createElement('canvas');
const scanContext = scanCanvas.getContext('2d', { willReadFrequently: true });
let scannerStream;
let scanTimer;
let scanSession = 0;

function enterScannedRoom(code) {
  const url = new URL('sala.html', location.href);
  url.searchParams.set('codigo', code.toUpperCase());
  scanner.close();
  location.assign(url);
}

function scanImage(source, width, height) {
  const scale = Math.min(1, 1400 / Math.max(width, height));
  scanCanvas.width = Math.max(1, Math.round(width * scale));
  scanCanvas.height = Math.max(1, Math.round(height * scale));
  scanContext.drawImage(source, 0, 0, scanCanvas.width, scanCanvas.height);
  const pixels = scanContext.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
  const result = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' });
  if (!result) return false;

  try {
    const url = new URL(result.data);
    const expected = new URL('sala.html', location.href);
    const code = url.searchParams.get('codigo') ?? '';
    if (url.origin === expected.origin && url.pathname === expected.pathname && /^[A-F0-9]{8}$/i.test(code)) {
      enterScannedRoom(code);
      return true;
    }
  } catch {
    // An unrelated code can contain plain text instead of a URL.
  }
  scanStatus.textContent = 'Ese QR no corresponde a una invitación de este Trivia Rift.';
  return false;
}

function stopScanner() {
  scanSession++;
  clearInterval(scanTimer);
  scannerStream?.getTracks().forEach((track) => track.stop());
  scannerStream = undefined;
  cameraPreview.srcObject = null;
  cameraPreview.hidden = true;
}

el('play-again').addEventListener('click', async () => {
  scanner.showModal();
  scanStatus.textContent = 'Apunta al QR de la nueva partida.';
  if (!navigator.mediaDevices?.getUserMedia) {
    photoInput.click();
    return;
  }

  const session = ++scanSession;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    if (!scanner.open || session !== scanSession) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    scannerStream = stream;
    cameraPreview.srcObject = stream;
    cameraPreview.hidden = false;
    await cameraPreview.play();
    if (!scanner.open || session !== scanSession) return;
    scanTimer = setInterval(() => {
      if (cameraPreview.videoWidth) scanImage(cameraPreview, cameraPreview.videoWidth, cameraPreview.videoHeight);
    }, 230);
  } catch {
    if (session !== scanSession) return;
    stopScanner();
    scanStatus.textContent = 'Puedes tomar una foto del QR o escribir el código de sala.';
  }
});

el('scanner-capture').addEventListener('click', () => photoInput.click());
photoInput.addEventListener('change', async () => {
  const [file] = photoInput.files;
  photoInput.value = '';
  if (!file) return;
  const session = scanSession;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!scanner.open || session !== scanSession) return;
    scanStatus.textContent = 'Acerca la cámara al QR completo y vuelve a intentar.';
    scanImage(image, image.naturalWidth, image.naturalHeight);
  } catch {
    if (scanner.open && session === scanSession) scanStatus.textContent = 'No se pudo leer esa imagen.';
  } finally {
    URL.revokeObjectURL(url);
  }
});

el('scanner-code').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = el('next-room-code').value.trim();
  if (/^[A-F0-9]{8}$/i.test(code)) enterScannedRoom(code);
});
scanner.addEventListener('close', stopScanner);
