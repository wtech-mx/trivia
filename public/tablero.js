'use strict';

function triviaBoardSize(minutes) {
  return minutes <= 10 ? minutes + 10 : Math.min(120, minutes * 2);
}

function triviaMysteryCells(size) {
  if (size === 20) return [3, 7, 12, 16];
  const count = Math.round(size / 5);
  return Array.from({ length: count }, (_, index) => Math.round((index + 1) * (size - 1) / (count + 1)));
}

const circuitWidth = 1000;
const circuitHeight = 590;

function triviaProjectPlatforms(groundCells, groundTurns, spacing) {
  const rise = Math.min(22, spacing * .28);
  const peak = Math.min(5, Math.floor(groundCells.length / 3));
  const top = Math.min(...groundCells.map(([, y]) => y));
  const bottom = Math.max(...groundCells.map(([, y]) => y));
  const levels = groundCells.map(([, y]) => Math.round(peak * (bottom - y) / (bottom - top)));
  const project = ([x, y], level) => [
    500 + (x - 500) * .94 + (y - 295) * .105 - level * rise * .14,
    166 + (y - 100) * .74 - level * rise,
  ];
  const cells = groundCells.map((point, index) => project(point, levels[index]));
  const turns = groundTurns.map((vertices, index) => {
    let previous = groundCells[index];
    let traveled = 0;
    return vertices.map((vertex) => {
      traveled += Math.hypot(vertex[0] - previous[0], vertex[1] - previous[1]);
      previous = vertex;
      const fraction = Math.min(1, traveled / spacing);
      return project(vertex, levels[index] + (levels[index + 1] - levels[index]) * fraction);
    });
  });
  const heights = levels.map((level) => level * rise);
  return { cells, turns, heights };
}

const boardShapes = [
  { name: 'Escalonado', points: [[104,465],[276,465],[276,390],[381,390],[381,310],[496,310],[496,225],
    [615,225],[615,140],[848,140],[848,284],[764,284],[764,361],[669,361],[669,439],[572,439],[572,511],[464,511]] },
  { name: 'Cuadrado', points: [[282,457],[282,112],[632,112],[632,457],[404,457],[404,374],[516,374]] },
  { name: 'Rectangular', points: [[114,443],[114,141],[865,141],[865,443],[299,443],[299,346],
    [442,346],[442,254],[681,254]] },
  { name: 'Triangular', points: [[137,450],[499,100],[863,450],[331,450],[331,374],
    [467,374],[467,299],[579,299]] },
  { name: 'Hexagonal', points: [[127,295],[306,118],[694,118],[873,295],[694,472],[335,472],
    [335,378],[462,378],[462,295],[559,295]] },
  { name: 'En zigzag', points: [[109,445],[109,154],[298,154],[298,417],[478,417],[478,154],
    [658,154],[658,417],[875,417],[875,154]] },
];

function triviaExtendedBoard(shape, size) {
  const lanes = Math.min(8, Math.ceil(size / 13));
  const points = [];
  for (let lane = 0; lane < lanes; lane++) {
    const progress = lane / (lanes - 1);
    const y = 477 - progress * 345;
    let left = 114;
    let right = 886;
    switch (shape.name) {
      case 'Escalonado':
        left += Math.round(progress * 4) * 68;
        right -= Math.round((1 - progress) * 4) * 52;
        break;
      case 'Cuadrado':
        left = 260;
        right = 740;
        break;
      case 'Triangular':
        left += progress * 250;
        right -= progress * 250;
        break;
      case 'Hexagonal': {
        const inset = 155 * Math.abs(2 * progress - 1);
        left += inset;
        right -= inset;
        break;
      }
      case 'En zigzag':
        left += lane % 2 ? 126 : 0;
        right -= lane % 2 ? 0 : 126;
        break;
    }
    if (lane % 2 === 0) points.push([left, y], [right, y]);
    else points.push([right, y], [left, y]);
  }
  return points;
}

function triviaBoardLayout(size, seed = null) {
  let state = seed ?? 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const shape = seed === null ? boardShapes[0] : boardShapes[Math.floor(random() * boardShapes.length)];
  const mirror = seed !== null && random() < .5;
  const reverse = seed !== null && random() < .5;
  const scale = seed === null ? 1 : .94 + random() * .09;
  const path = size > 36 ? triviaExtendedBoard(shape, size) : shape.points;
  const points = path.map(([x, y]) => [500 + ((mirror ? 1000 - x : x) - 500) * scale, y]);
  if (reverse) points.reverse();

  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = distances.at(-1);
  const cells = [];
  const turns = [];
  let segment = 1;
  for (let i = 0; i < size; i++) {
    const target = i * length / (size - 1);
    const previousSegment = segment;
    while (distances[segment] + 1e-6 < target) segment++;
    const weight = (target - distances[segment - 1]) / (distances[segment] - distances[segment - 1]);
    const [ax, ay] = points[segment - 1];
    const [bx, by] = points[segment];
    cells.push([ax + (bx - ax) * weight, ay + (by - ay) * weight]);
    if (i) turns.push(points.slice(previousSegment, segment));
  }

  const projected = triviaProjectPlatforms(cells, turns, length / (size - 1));
  const separations = Array(size).fill(Infinity);
  projected.cells.forEach(([x, y], i) => {
    for (let j = i + 1; j < projected.cells.length; j++) {
      const distance = Math.hypot(x - projected.cells[j][0], y - projected.cells[j][1]);
      separations[i] = Math.min(separations[i], distance);
      separations[j] = Math.min(separations[j], distance);
    }
  });
  return {
    name: shape.name, ...projected,
    tileWidth: Math.min(80, Math.min(...separations) * .78) / 10,
    tileWidths: size > 36 ? separations.map((gap) => Math.min(65, gap * .76, length / (size - 1) * .83) / 10) : null,
  };
}
