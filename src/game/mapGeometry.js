// Pure hex-grid geometry matching react-hexgrid's flat-top Layout
// (size = { x: 4, y: 4 }, spacing = 0.85, viewBox = "-5 -5 160 190").

export const MAP_VIEWBOX = {
  minX: -5,
  minY: -5,
  width: 160,
  height: 190,
};

export const HEX_SIZE = 4;
export const HEX_SPACING = 0.85;
export const SQRT3 = Math.sqrt(3);
export const HEX_HALF_H = (HEX_SIZE * SQRT3) / 2;

const SCALED_SIZE = HEX_SIZE * HEX_SPACING;

// Six vertices of a flat-top hexagon centered at (0, 0).
export const HEX_CORNERS = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 3) * i;
  return {
    x: HEX_SIZE * Math.cos(angle),
    y: HEX_SIZE * Math.sin(angle),
  };
});

export const HEX_POINTS = HEX_CORNERS.map((p) => `${p.x},${p.y}`).join(" ");

// Axial coordinates of the 6 immediate neighbors of a hex.
const NEIGHBORS = [
  [0, 0],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

/** Center of hex (q, r) in SVG viewBox coordinates. */
export function hexToPixel(q, r) {
  return {
    x: 1.5 * q * SCALED_SIZE,
    y: SQRT3 * (0.5 * q + r) * SCALED_SIZE,
  };
}

/** Nearest axial hex (q, r) to viewBox coordinates (x, y). */
export function pixelToHex(x, y) {
  const px = x / SCALED_SIZE;
  const py = y / SCALED_SIZE;
  const fq = (2 / 3) * px;
  const fr = (-1 / 3) * px + (SQRT3 / 3) * py;
  const fs = -fq - fr;

  let rq = Math.round(fq);
  let rr = Math.round(fr);
  const rs = Math.round(fs);

  const qDiff = Math.abs(rq - fq);
  const rDiff = Math.abs(rr - fr);
  const sDiff = Math.abs(rs - fs);

  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }

  return { q: rq, r: rr };
}

/** Whether point (dx, dy) relative to a hex center lies inside the hex. */
export function pointInHex(dx, dy) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return ax <= HEX_SIZE && ay <= HEX_HALF_H && SQRT3 * ax + ay <= 2 * HEX_HALF_H;
}

/**
 * Finds the topmost cell in draw order containing viewBox point (x, y).
 * Because spacing < 1 causes adjacent hexes to overlap slightly, checks the
 * nearest hex and its 6 neighbors and returns the one drawn last.
 */
export function hitTestHex(x, y, cellsByCoord) {
  const center = pixelToHex(x, y);
  let hit = null;
  for (let i = 0; i < NEIGHBORS.length; i++) {
    const cell = cellsByCoord.get(
      `${center.q + NEIGHBORS[i][0]},${center.r + NEIGHBORS[i][1]}`
    );
    if (!cell) continue;
    if (pointInHex(x - cell.cx, y - cell.cy)) {
      if (!hit || cell.index > hit.index) {
        hit = cell;
      }
    }
  }
  return hit;
}
