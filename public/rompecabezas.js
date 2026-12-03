'use strict';

function createJigsawBoard(puzzle, onSwap) {
  const reference = document.createElement('details');
  reference.className = 'jigsaw-reference';
  const summary = document.createElement('summary');
  summary.textContent = 'Ver imagen de referencia';
  const image = document.createElement('img');
  image.src = puzzle.image;
  image.alt = 'Imagen completa del rompecabezas';
  reference.append(summary, image);

  const grid = document.createElement('div');
  grid.className = 'jigsaw-grid';
  grid.style.setProperty('--jigsaw-size', puzzle.size);
  let selected = null;
  const tiles = puzzle.pieces.map((_, slot) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.style.backgroundImage = `url("${puzzle.image}")`;
    tile.setAttribute('aria-pressed', 'false');
    tile.addEventListener('click', () => {
      if (selected === null) {
        selected = slot;
        tile.setAttribute('aria-pressed', 'true');
        return;
      }
      const from = selected;
      selected = null;
      tiles[from].setAttribute('aria-pressed', 'false');
      if (from !== slot) onSwap(from, slot);
    });
    grid.append(tile);
    return tile;
  });

  return {
    nodes: [grid, reference],
    update(pieces, enabled = true) {
      tiles.forEach((tile, slot) => {
        const piece = pieces[slot];
        const correct = piece === slot;
        const step = 100 / (puzzle.size - 1);
        tile.style.backgroundPosition = `${piece % puzzle.size * step}% ${Math.floor(piece / puzzle.size) * step}%`;
        tile.classList.toggle('jigsaw-correct', correct);
        tile.setAttribute('aria-label', `Casilla ${slot + 1}${correct ? ', pieza en su lugar' : ''}`);
        tile.disabled = !enabled;
      });
    },
  };
}
