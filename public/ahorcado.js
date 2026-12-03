'use strict';

const hangmanAlphabet = Array.from('ABCDEFGHIJKLMNÑOPQRSTUVWXYZ');

function createHangmanBoard(onGuess) {
  const board = document.createElement('div');
  board.className = 'hangman-board';
  const hint = document.createElement('p');
  hint.className = 'hangman-hint';
  const attempts = document.createElement('p');
  attempts.setAttribute('role', 'status');
  attempts.className = 'hangman-attempts';
  const drawing = document.createElement('div');
  drawing.className = 'hangman-drawing';
  drawing.setAttribute('aria-hidden', 'true');
  const figure = ['head', 'body', 'arm-left', 'arm-right', 'leg-left', 'leg-right'].map((part) => {
    const item = document.createElement('i');
    item.className = part;
    drawing.append(item);
    return item;
  });
  const slots = document.createElement('div');
  slots.className = 'hangman-slots';
  const keys = document.createElement('div');
  keys.className = 'hangman-keys';
  const buttons = hangmanAlphabet.map((letter) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = letter;
    key.addEventListener('click', () => onGuess(letter));
    keys.append(key);
    return key;
  });
  board.append(hint, drawing, slots, attempts, keys);
  let previousSlots;

  return {
    node: board,
    update(state, enabled = true) {
      hint.textContent = `Pista · ${state.hint}`;
      const remaining = state.limit - state.mistakes;
      const status = remaining === 1 ? 'Queda 1 intento' : `Quedan ${remaining} intentos`;
      if (attempts.textContent !== status) attempts.textContent = status;
      figure.forEach((part, index) => { part.hidden = index >= state.mistakes; });
      const mask = state.slots.map((letter) => letter ?? '•');
      const key = mask.join('');
      if (key !== previousSlots) {
        previousSlots = key;
        slots.setAttribute('aria-label', `Palabra: ${mask.map((letter) => letter === '•' ? 'espacio' : letter).join(', ')}`);
        slots.replaceChildren(...mask.map((letter) => {
          const slot = document.createElement('span');
          slot.textContent = letter;
          slot.setAttribute('aria-hidden', 'true');
          return slot;
        }));
      }
      buttons.forEach((button, index) => {
        const letter = hangmanAlphabet[index];
        const guessed = state.guessed.includes(letter);
        button.disabled = guessed || !enabled || remaining <= 0;
        button.classList.toggle('hangman-hit', guessed && state.slots.includes(letter));
        button.classList.toggle('hangman-miss', guessed && !state.slots.includes(letter));
      });
    },
  };
}
