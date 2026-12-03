'use strict';

function wordLine(size, from, to) {
  const dx = to % size - from % size;
  const dy = Math.floor(to / size) - Math.floor(from / size);
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return [];
  const step = Math.sign(dy) * size + Math.sign(dx);
  return Array.from({ length: 1 + Math.max(Math.abs(dx), Math.abs(dy)) }, (_, i) => from + step * i);
}

function createWordBoard(puzzle, onSelect) {
  const list = document.createElement('ul');
  list.className = 'word-list';
  list.setAttribute('aria-label', 'Palabras por encontrar');
  const grid = document.createElement('div');
  grid.className = 'word-grid';
  grid.style.setProperty('--word-size', puzzle.size);
  let first = null;
  const words = puzzle.words.map((word) => {
    const label = document.createElement('li');
    label.textContent = word;
    list.append(label);
    return label;
  });
  const cells = puzzle.letters.map((letter, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.textContent = letter;
    cell.setAttribute('aria-label', `${letter}, fila ${Math.floor(index / puzzle.size) + 1}, columna ${index % puzzle.size + 1}`);
    cell.setAttribute('aria-pressed', 'false');
    cell.addEventListener('click', () => {
      if (first === null) {
        first = index;
        cell.setAttribute('aria-pressed', 'true');
        return;
      }
      const from = first;
      first = null;
      cells[from].setAttribute('aria-pressed', 'false');
      if (from !== index) onSelect(from, index);
    });
    grid.append(cell);
    return cell;
  });
  return {
    nodes: [list, grid],
    update(found, lines, enabled = true) {
      const marked = new Set(lines.flat());
      cells.forEach((cell, index) => {
        cell.disabled = !enabled;
        cell.classList.toggle('word-found', marked.has(index));
      });
      words.forEach((word, index) => {
        word.classList.toggle('word-found', found.includes(index));
      });
    },
  };
}
