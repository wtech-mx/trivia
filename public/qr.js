'use strict';

// QR version 5-L, byte mode. This version uses one Reed–Solomon block.
function drawInviteQr(canvas, url) {
  const payload = new TextEncoder().encode(url);
  if (payload.length > 106) throw new Error('El enlace es demasiado largo para el QR. Compártelo como texto.');
  const size = 37;
  const dataLength = 108;
  const parityLength = 26;
  const bits = [];
  function appendBits(value, length) {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  appendBits(4, 4);
  appendBits(payload.length, 8);
  payload.forEach((byte) => appendBits(byte, 8));
  appendBits(0, 4);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  for (let pad = 0; data.length < dataLength; pad++) data.push(pad % 2 ? 0x11 : 0xec);

  function multiply(x, y) {
    let product = 0;
    while (y) {
      if (y & 1) product ^= x;
      x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
      y >>>= 1;
    }
    return product;
  }
  const generator = Array(parityLength).fill(0);
  generator[parityLength - 1] = 1;
  let root = 1;
  for (let i = 0; i < parityLength; i++) {
    for (let j = 0; j < parityLength; j++) {
      generator[j] = multiply(generator[j], root) ^ (generator[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  const parity = Array(parityLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ parity.shift();
    parity.push(0);
    generator.forEach((coefficient, index) => { parity[index] ^= multiply(coefficient, factor); });
  }
  const codewords = data.concat(parity);

  const modules = Array.from({ length: size }, () => Array(size).fill(null));
  function set(x, y, value) {
    if (x >= 0 && x < size && y >= 0 && y < size) modules[y][x] = Boolean(value);
  }
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(x + dx, y + dy, distance !== 2 && distance !== 4);
      }
    }
  }
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      set(30 + dx, 30 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }

  // BCH-protected format bits for error correction L and mask 0.
  const format = 0x77c4;
  const formatBit = (i) => (format >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, formatBit(i));
  set(8, 7, formatBit(6));
  set(8, 8, formatBit(7));
  set(7, 8, formatBit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, formatBit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, formatBit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, formatBit(i));
  set(8, size - 8, true);

  let bit = 0;
  let upwards = true;
  for (let column = size - 1; column > 0; column -= 2) {
    if (column === 6) column--;
    for (let row = 0; row < size; row++) {
      const y = upwards ? size - 1 - row : row;
      for (const x of [column, column - 1]) {
        if (modules[y][x] !== null) continue;
        const value = ((codewords[bit >>> 3] ?? 0) >>> (7 - bit % 8)) & 1;
        set(x, y, value ^ Number((x + y) % 2 === 0));
        bit++;
      }
    }
    upwards = !upwards;
  }

  const scale = 6;
  canvas.width = canvas.height = (size + 8) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#15111f';
  modules.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) context.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }));
}
