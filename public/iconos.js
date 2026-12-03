'use strict';
(() => {
  // Local vector artwork: no emoji font, external icon font or network request.
  const paths = {
    '✦': '<path fill="currentColor" stroke="none" d="M16 1Q19 12 31 16Q19 19 16 31Q13 19 1 16Q13 12 16 1Z"/>',
    '✧': '<path d="M16 2Q20 12 30 16Q20 20 16 30Q12 20 2 16Q12 12 16 2Z"/>',
    '✷': '<path d="m16 2 3 9 9-5-5 9 7 3-9 2 3 9-8-6-8 6 3-9-9-2 7-3-5-9 9 5Z"/>',
    '⌛': '<path d="M7 3h18M7 29h18M9 3v5c0 4 5 6 7 8-2 2-7 4-7 8v5M23 3v5c0 4-5 6-7 8 2 2 7 4 7 8v5"/><path fill="currentColor" stroke="none" d="m11 25 5-5 5 5ZM11 8h10l-5 5Z"/>',
    '⚗': '<path d="M12 3h8M14 3v10L5 26q-1 3 3 3h16q4 0 3-3l-9-13V3M10 20h12"/><circle cx="15" cy="24" r="1"/><circle cx="19" cy="9" r="1"/>',
    'π': '<path d="M4 9h24M10 9v11q0 6-4 7M23 9v13q0 5 5 4"/>',
    'Ñ': '<path d="M7 28V10l18 18V10M8 5q4-5 8-1t8-1"/>',
    '♫': '<path d="M11 23V7l15-4v17M11 12l15-4"/><ellipse cx="7" cy="24" rx="4" ry="3" fill="currentColor"/><ellipse cx="22" cy="21" rx="4" ry="3" fill="currentColor"/>',
    '♪': '<path d="M13 24V4q2 7 10 8"/><ellipse cx="9" cy="25" rx="5" ry="4" fill="currentColor"/>',
    '▷': '<path d="m8 3 20 13L8 29Z"/>',
    '◎': '<circle cx="16" cy="16" r="13"/><circle cx="16" cy="16" r="7"/>',
    '⊚': '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="1" fill="currentColor"/>',
    '⚑': '<path d="M8 30V3q8-5 17 0v15q-9-5-17 0" fill="currentColor"/>',
    '⚔': '<path d="m5 3 18 18M3 5l18 18M27 3 9 21M29 5 11 23M3 21l8 8M21 29l8-8M5 27l-2 2M27 27l2 2"/>',
    '↗': '<path d="M6 26 26 6M11 6h15v15"/>',
    '↑': '<path d="M16 29V3M5 14 16 3l11 11"/>',
    '↓': '<path d="M16 3v26M5 18l11 11 11-11"/>',
    '→': '<path d="M3 16h26M18 5l11 11-11 11"/>',
    '←': '<path d="M29 16H3M14 5 3 16l11 11"/>',
    'ϟ': '<path d="m19 2-3 11h9L11 30l3-13H6Z" fill="currentColor"/>',
    '☾': '<path d="M23 4A13 13 0 1 0 27 24 13 13 0 0 1 23 4Z"/>',
    '▦': '<path d="M4 4h24v24H4ZM4 10h24M4 16h24M4 22h24M10 4v24M16 4v24M22 4v24"/>',
    '↟': '<path d="M16 29V3M7 12l9-9 9 9M7 21l9-9 9 9"/>',
    '◇': '<path d="m16 2 14 14-14 14L2 16Z"/>',
    '≋': '<path d="M3 8q6-6 13 0t13 0M3 16q6-6 13 0t13 0M3 24q6-6 13 0t13 0"/>',
    '✓': '<path d="m4 16 8 9L29 6"/>',
    '×': '<path d="m7 7 18 18M25 7 7 25"/>',
    '?': '<path d="M9 10a7 7 0 1 1 11 6q-4 2-4 6"/><circle cx="16" cy="28" r="1.5" fill="currentColor"/>',
    '⛶': '<path d="M3 12V3h9M20 3h9v9M29 20v9h-9M12 29H3v-9"/>',
    '⚙': '<path d="m13 2 6 0 1 5 4 2 4-2 3 5-4 3v4l4 3-3 5-4-2-4 2-1 4h-6l-1-4-4-2-4 2-3-5 4-3v-4l-4-3 3-5 4 2 4-2Z"/><circle cx="16" cy="16" r="5"/>',
    '18': '<path d="m2 11 5-3v19M2 27h10"/><ellipse cx="23" cy="12" rx="6" ry="5"/><ellipse cx="23" cy="23" rx="7" ry="6"/>',
  };
  paths['18+'] = paths['18'];
  '⚀⚁⚂⚃⚄⚅'.split('').forEach((glyph, i) => {
    const points = [[16, 16], [8, 8], [24, 24], [24, 8], [8, 24], [8, 16], [24, 16]];
    const faces = [[0], [1, 2], [1, 0, 2], [1, 3, 4, 2], [1, 3, 0, 4, 2], [1, 3, 5, 6, 4, 2]];
    paths[glyph] = '<rect x="1" y="1" width="30" height="30" rx="5"/>' + faces[i].map(n => `<circle cx="${points[n][0]}" cy="${points[n][1]}" r="2.3" fill="currentColor" stroke="none"/>`).join('');
  });
  const selector = '.mark,.setup-icon,.spark,.category-icon,.category-check,.floating-face,.piece,#game-die,#verdict-symbol,#mystery-icon,#mystery-icon-extra,#fullscreen-button>span:first-child';
  function paint(element) {
    const glyph = element.textContent.trim();
    const shape = paths[glyph];
    if (!shape) { element.classList.remove('vector-glyph'); return; }
    const previous = Array.from(element.children).find(child => child.tagName.toLowerCase() === 'svg');
    if (previous && previous.getAttribute('data-glyph') === glyph) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('width', '32'); svg.setAttribute('height', '32');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.3'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); svg.setAttribute('data-glyph', glyph);
    svg.innerHTML = shape;
    // Keep the original text for labels and existing game logic, at font-size zero.
    element.replaceChildren(document.createTextNode(glyph), svg);
    element.classList.add('vector-glyph');
  }
  function scan(root) {
    if (root.nodeType === 1 && root.matches(selector)) paint(root);
    if (root.querySelectorAll) root.querySelectorAll(selector).forEach(paint);
  }
  scan(document);
  new MutationObserver(records => {
    const targets = new Set();
    records.forEach(record => {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (target && target.matches(selector)) targets.add(target);
      record.addedNodes.forEach(node => { if (node.nodeType === 1 && node.namespaceURI !== 'http://www.w3.org/2000/svg') scan(node); });
    });
    targets.forEach(paint);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.triviaPaintIcons = () => scan(document);
})();
