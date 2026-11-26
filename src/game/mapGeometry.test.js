import { describe, expect, it } from "vitest";
import {
  HEX_HALF_H,
  HEX_SIZE,
  hexToPixel,
  hitTestHex,
  pixelToHex,
  pointInHex,
} from "@/game/mapGeometry";

describe("mapGeometry", () => {
  it("round-trips hex coordinates through hexToPixel and pixelToHex", () => {
    const coords = [
      [0, 0],
      [13, 2],
      [10, 4],
      [25, -8],
      [1, 15],
    ];
    for (const [q, r] of coords) {
      const pt = hexToPixel(q, r);
      expect(pixelToHex(pt.x, pt.y)).toEqual({ q, r });
    }
  });

  it("checks flat-top hexagon containment accurately", () => {
    expect(pointInHex(0, 0)).toBe(true);
    expect(pointInHex(HEX_SIZE - 0.01, 0)).toBe(true);
    expect(pointInHex(HEX_SIZE + 0.01, 0)).toBe(false);
    expect(pointInHex(0, HEX_HALF_H - 0.01)).toBe(true);
    expect(pointInHex(0, HEX_HALF_H + 0.01)).toBe(false);
    // Corner at (3, HEX_HALF_H) is inside bounding box but outside the hex.
    expect(pointInHex(3, HEX_HALF_H)).toBe(false);
    expect(pointInHex(1.9, HEX_HALF_H - 0.01)).toBe(true);
  });

  it("picks the topmost cell in draw order when overlapping hexes match", () => {
    const aPos = hexToPixel(0, 0);
    const bPos = hexToPixel(1, 0);
    const cellA = { index: 0, q: 0, r: 0, cx: aPos.x, cy: aPos.y };
    const cellB = { index: 1, q: 1, r: 0, cx: bPos.x, cy: bPos.y };
    const byCoord = new Map([
      ["0,0", cellA],
      ["1,0", cellB],
    ]);

    // Midpoint between (0,0) and (1,0) lies inside both hexes because spacing = 0.85.
    const midX = (aPos.x + bPos.x) / 2;
    const midY = (aPos.y + bPos.y) / 2;
    expect(hitTestHex(midX, midY, byCoord)).toBe(cellB);
    expect(hitTestHex(aPos.x, aPos.y, byCoord)).toBe(cellA);
    expect(hitTestHex(999, 999, byCoord)).toBeNull();
  });
});
