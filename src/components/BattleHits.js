import { memo, useCallback, useEffect, useRef, useState } from "react";
import { keyframes } from "@emotion/react";
import { Box } from "@chakra-ui/react";
import { onHit } from "@/game/battleEvents";
import { formatDamage } from "@/utils/display";

// Fast clicking can land many hits a second; only the newest few numbers
// stay on screen.
const MAX_NUMBERS = 8;

const NUMBER_MS = 800;

const floatUp = keyframes`
  0%   { opacity: 0; transform: translate(-50%, 0) scale(0.7); }
  15%  { opacity: 1; transform: translate(-50%, -10px) scale(1.15); }
  30%  { transform: translate(-50%, -16px) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -56px) scale(1); }
`;

// For players who ask their system for less motion: the number fades in
// and out where it is.
const fadeInPlace = keyframes`
  0%   { opacity: 0; transform: translate(-50%, -16px); }
  15%  { opacity: 1; transform: translate(-50%, -16px); }
  100% { opacity: 0; transform: translate(-50%, -16px); }
`;

// Cache the reduced-motion media query once instead of querying matchMedia on
// every single click/hit.
let reducedMotion = false;
if (typeof window !== "undefined" && window.matchMedia) {
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion = mql.matches;
  mql.addEventListener?.("change", (e) => {
    reducedMotion = e.matches;
  });
}

// A quick side-to-side shake with a bright flash, or just the flash for
// players who want less motion.
const shake = [
  { transform: "translateX(0)", filter: "brightness(1)" },
  { transform: "translateX(-6px)", filter: "brightness(2.2)" },
  { transform: "translateX(5px)", filter: "brightness(1.6)" },
  { transform: "translateX(-3px)", filter: "brightness(1.2)" },
  { transform: "translateX(0)", filter: "brightness(1)" },
];
const flash = [
  { filter: "brightness(1)" },
  { filter: "brightness(2.2)" },
  { filter: "brightness(1)" },
];

const hitContainerStyles = {
  "& .hit-num": {
    position: "absolute",
    top: "45%",
    zIndex: 2,
    pointerEvents: "none",
    whiteSpace: "nowrap",
    fontFamily: "heading",
    fontWeight: 600,
    lineHeight: 1,
    textShadow: "0 2px 0 rgba(0,0,0,0.45), 0 0 4px rgba(0,0,0,0.6)",
    animation: `${floatUp} ${NUMBER_MS}ms ease-out forwards`,
    willChange: "transform, opacity",
  },
  "@media (prefers-reduced-motion: reduce)": {
    "& .hit-num": {
      animation: `${fadeInPlace} ${NUMBER_MS}ms ease-out forwards`,
    },
  },
};

const FONT_SIZES = {
  critical: "1.875rem",
  turn: "1.5rem",
  click: "1.125rem",
};

let nextId = 0;

/**
 * Shakes the sprite ref whenever `target` is hit without triggering React
 * state updates or re-rendering the fighter card.
 * @param {"player"|"enemy"} target
 */
export function useSpriteShake(target) {
  const spriteRef = useRef(null);
  const animRef = useRef(null);

  useEffect(
    () =>
      onHit((hit) => {
        if (hit.target !== target) return;
        const el = spriteRef.current;
        if (!el?.animate) return;
        // Cancel any previous shake so rapid clicking doesn't pile up WAAPI animations.
        animRef.current?.cancel();
        animRef.current = el.animate(reducedMotion ? flash : shake, {
          duration: 300,
          easing: "ease-out",
        });
      }),
    [target]
  );

  return spriteRef;
}

/**
 * Isolated overlay for floating damage numbers so hits never re-render the
 * parent fighter card or inject dynamic Emotion CSS rules per offset.
 * @param {{ target: "player"|"enemy" }} props
 */
export const HitNumbers = memo(function HitNumbers({ target }) {
  const [numbers, setNumbers] = useState([]);

  useEffect(
    () =>
      onHit((hit) => {
        if (hit.target !== target) return;
        const number = {
          ...hit,
          id: nextId++,
          // Spread the numbers out a little so quick hits don't stack.
          offset: Math.round((Math.random() - 0.5) * 40),
        };
        setNumbers((list) => [...list.slice(-(MAX_NUMBERS - 1)), number]);
      }),
    [target]
  );

  const removeNumber = useCallback((id) => {
    setNumbers((list) => list.filter((n) => n.id !== id));
  }, []);

  if (numbers.length === 0) return null;

  return (
    <Box
      position="absolute"
      inset={0}
      pointerEvents="none"
      sx={hitContainerStyles}
    >
      {numbers.map((n) => (
        <span
          key={n.id}
          className="hit-num"
          aria-hidden="true"
          style={{
            left: `calc(50% + ${n.offset}px)`,
            fontSize: n.critical
              ? FONT_SIZES.critical
              : n.source === "click"
                ? FONT_SIZES.click
                : FONT_SIZES.turn,
            color: n.critical
              ? "#ffd23f"
              : n.target === "player"
                ? "#ff6b5e"
                : "white",
          }}
          onAnimationEnd={() => removeNumber(n.id)}
        >
          {formatDamage(n.damage)}
          {n.critical && "!"}
        </span>
      ))}
    </Box>
  );
});
