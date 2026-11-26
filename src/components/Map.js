import { memo, useCallback, useEffect, useRef } from "react";
import { keyframes } from "@emotion/react";
import { Box, Flex, useToast } from "@chakra-ui/react";
import useGameStore from "@/hooks/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { areaNameAt, areasAt } from "@/utils";
import { areaLabel } from "@/utils/display";
import {
  HEX_CORNERS,
  HEX_HALF_H,
  HEX_POINTS,
  HEX_SIZE,
  MAP_VIEWBOX,
  hexToPixel,
  hitTestHex,
} from "@/game/mapGeometry";

import axial from "../map_axial";
import hex from "../hex";

const tileImages = new Map();
hex.tiles.forEach((tile) => {
  tileImages.set(Number(tile.id), tile.image);
});

// What a hex is called on the map: the area and the levels of the wild
// Pokémon there. A hex on the border of two areas spawns at the levels of
// the last one listing it (see getHexDetails), so that one names it.
const labelAt = (q, r) => areaLabel(areasAt(q, r).at(-1));

// Precompute all 1,200 map cells and their viewBox positions once at module
// load. Ids 0 and -1 are empty space.
const cells = [];
const cellsByCoord = new Map();
const usedTileIds = new Set();

axial.forEach((item) => {
  const numericId = parseInt(item.id, 10);
  if (numericId === 0 || numericId === -1) return;
  const fill = numericId < -1 ? numericId + 2147483648 : numericId;
  const { x: cx, y: cy } = hexToPixel(item.q, item.r);
  const cell = {
    index: cells.length,
    q: item.q,
    r: item.r,
    cx,
    cy,
    flipped: numericId < -1,
    fill,
    label: labelAt(item.q, item.r),
    // Whether the player can go here depends on this area.
    lockArea: areaNameAt(item.q, item.r),
  };
  cells.push(cell);
  cellsByCoord.set(`${item.q},${item.r}`, cell);
  if (tileImages.has(fill)) {
    usedTileIds.add(fill);
  }
});

// Shared image cache so tile PNGs are fetched once and reused across mounts.
const loadedTileImages = new Map();
const pendingImageListeners = new Set();
let tilesStarted = false;

function ensureTilesLoaded(onTileReady) {
  pendingImageListeners.add(onTileReady);
  if (!tilesStarted && typeof window !== "undefined") {
    tilesStarted = true;
    usedTileIds.forEach((fillId) => {
      const src = tileImages.get(fillId);
      if (!src) return;
      const img = new window.Image();
      img.decoding = "async";
      img.onload = () => {
        loadedTileImages.set(fillId, img);
        pendingImageListeners.forEach((fn) => fn());
      };
      img.src = src;
    });
  }
  return () => {
    pendingImageListeners.delete(onTileReady);
  };
}

let cachedHexPath = null;
function getHexPath() {
  if (cachedHexPath || typeof Path2D === "undefined") return cachedHexPath;
  const path = new Path2D();
  path.moveTo(HEX_CORNERS[0].x, HEX_CORNERS[0].y);
  for (let i = 1; i < HEX_CORNERS.length; i++) {
    path.lineTo(HEX_CORNERS[i].x, HEX_CORNERS[i].y);
  }
  path.closePath();
  cachedHexPath = path;
  return cachedHexPath;
}

const LOCKED_TOAST = "area-locked";

// The marker on the player's hex: a white edge under a gold one, so it shows
// up on any tile. It doesn't block clicks on the hexes around it.
const markerEdge = {
  fill: "none",
  stroke: "white",
  strokeWidth: 1.4,
  strokeLinejoin: "round",
  pointerEvents: "none",
};
const markerLine = {
  ...markerEdge,
  stroke: "#ffd23f",
  strokeWidth: 0.7,
};

const pulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
`;

const mapStyles = {
  "& .current-hex": {
    animation: `${pulse} 1.6s ease-in-out infinite`,
    willChange: "opacity",
  },
  "@media (prefers-reduced-motion: reduce)": {
    "& .current-hex": { animation: "none" },
  },
};

const pill = {
  bg: "whiteAlpha.900",
  borderRadius: "full",
  boxShadow: "sm",
  px: 3,
  py: 0.5,
  whiteSpace: "nowrap",
};

// Draws the 1,200-hex map onto a single HiDPI canvas instead of mounting 4,800+
// SVG nodes and 1,200 store subscriptions. Only redraws when tiles arrive,
// the container resizes, or a badge unlocks a new area.
const MapCanvas = memo(function MapCanvas({ unlockedAreas }) {
  const canvasRef = useRef(null);
  const unlockedRef = useRef(unlockedAreas);
  const hoveredRef = useRef(null);
  const toast = useToast();

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cssWidth = canvas.clientWidth;
    if (cssWidth <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssHeight = (cssWidth * MAP_VIEWBOX.height) / MAP_VIEWBOX.width;
    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);

    const scaleX = targetW / MAP_VIEWBOX.width;
    const scaleY = targetH / MAP_VIEWBOX.height;
    ctx.setTransform(
      scaleX,
      0,
      0,
      scaleY,
      -MAP_VIEWBOX.minX * scaleX,
      -MAP_VIEWBOX.minY * scaleY
    );

    const unlocked = unlockedRef.current;
    const hexPath = getHexPath();

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const img = loadedTileImages.get(cell.fill);
      if (!img) continue;

      const isLocked = !unlocked.has(cell.lockArea);
      ctx.save();
      ctx.translate(cell.cx, cell.cy);
      if (cell.flipped) {
        ctx.scale(-1, 1);
      }
      if (isLocked) {
        ctx.globalAlpha = 0.35;
      }
      if (hexPath) {
        ctx.clip(hexPath);
      } else {
        ctx.beginPath();
        ctx.moveTo(HEX_CORNERS[0].x, HEX_CORNERS[0].y);
        for (let j = 1; j < HEX_CORNERS.length; j++) {
          ctx.lineTo(HEX_CORNERS[j].x, HEX_CORNERS[j].y);
        }
        ctx.closePath();
        ctx.clip();
      }
      // Matches react-hexgrid's <Pattern size={{ x: 4, y: 4 }}>: an 8x8 image
      // anchored at the polygon's top-left bounding box (-4, -HEX_HALF_H).
      ctx.drawImage(img, -HEX_SIZE, -HEX_HALF_H, HEX_SIZE * 2, HEX_SIZE * 2);
      ctx.restore();
    }
  }, []);

  // Coalesce bursty tile onload callbacks into at most one redraw per frame.
  const rafRef = useRef(0);
  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      draw();
    });
  }, [draw]);

  useEffect(() => {
    const unsubscribe = ensureTilesLoaded(scheduleDraw);
    scheduleDraw();

    const canvas = canvasRef.current;
    let observer;
    if (canvas && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(scheduleDraw);
      observer.observe(canvas);
    }

    return () => {
      unsubscribe();
      observer?.disconnect();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [scheduleDraw]);

  useEffect(() => {
    unlockedRef.current = unlockedAreas;
    scheduleDraw();
  }, [unlockedAreas, scheduleDraw]);

  const cellFromEvent = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const vx =
      MAP_VIEWBOX.minX + ((e.clientX - rect.left) / rect.width) * MAP_VIEWBOX.width;
    const vy =
      MAP_VIEWBOX.minY + ((e.clientY - rect.top) / rect.height) * MAP_VIEWBOX.height;
    return hitTestHex(vx, vy, cellsByCoord);
  };

  const handleMouseMove = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cell = cellFromEvent(e);
    if (cell === hoveredRef.current) return;
    hoveredRef.current = cell;
    if (!cell) {
      canvas.title = "";
      canvas.style.cursor = "";
      return;
    }
    const isLocked = !unlockedRef.current.has(cell.lockArea);
    canvas.title = isLocked ? `${cell.label} · Locked` : cell.label;
    canvas.style.cursor = "pointer";
  };

  const handleMouseLeave = () => {
    hoveredRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.title = "";
      canvas.style.cursor = "";
    }
  };

  const handleClick = (e) => {
    const cell = cellFromEvent(e);
    if (!cell) return;
    const isLocked = !unlockedRef.current.has(cell.lockArea);
    if (isLocked) {
      // One message at a time, however often a locked hex is clicked.
      if (!toast.isActive(LOCKED_TOAST)) {
        toast({
          id: LOCKED_TOAST,
          title: "Area locked.",
          description: "You have not unlocked this area yet.",
          status: "error",
          duration: 1000,
          isClosable: true,
        });
      }
      return;
    }
    useGameStore.getState().updateCurrentHex({ q: cell.q, r: cell.r });
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        display: "block",
        width: "100%",
        aspectRatio: `${MAP_VIEWBOX.width} / ${MAP_VIEWBOX.height}`,
      }}
    />
  );
});

function WorldMap() {
  const currentHex = useGameStore(
    useShallow((state) => state.player.currentHex)
  );
  const unlockedAreas = useGameStore((state) => state.player.unlockedAreas);
  const { q, r } = currentHex;
  const { x: markerX, y: markerY } = hexToPixel(q, r);

  // The caption needs no z-index: being positioned already puts it above
  // the map. Giving it one would put it level with the battle scene pinned
  // above the map, and it would then show on top of the scene as the map
  // scrolls up under it.
  return (
    <Box position="relative" sx={mapStyles}>
      <MapCanvas unlockedAreas={unlockedAreas} />
      {/* Lightweight 2-polygon overlay for the pulsing current-hex marker so
          moving around the map never redraws the 1,200-hex canvas. */}
      <svg
        viewBox={`${MAP_VIEWBOX.minX} ${MAP_VIEWBOX.minY} ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      >
        <g
          className="current-hex"
          transform={`translate(${markerX}, ${markerY})`}
        >
          <polygon points={HEX_POINTS} style={markerEdge} />
          <polygon points={HEX_POINTS} style={markerLine} />
        </g>
      </svg>
      <Flex
        position="absolute"
        top={2}
        left={2}
        right={2}
        justify="space-between"
        align="center"
        wrap="wrap"
        gap={2}
        pointerEvents="none"
      >
        <Box {...pill} fontSize="sm" fontWeight={700}>
          Here: {labelAt(q, r)}
        </Box>
        <Box {...pill} fontSize="xs" color="sky.700">
          Faded areas are locked
        </Box>
      </Flex>
    </Box>
  );
}

export default memo(WorldMap);
