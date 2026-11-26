import { memo, useEffect, useRef } from "react";
import { Box, Flex, Image, Progress, Text } from "@chakra-ui/react";
import useGameStore from "@/hooks/useGameStore";
import useBattleClock from "@/hooks/useBattleClock";
import { getTurnProgress, onBattleFrame } from "@/game/battleClock";
import { homeHex } from "@/utils";
import { formatName, hpColorScheme } from "@/utils/display";
import SceneFrame from "./SceneFrame";
import { HitNumbers, useSpriteShake } from "./BattleHits";

/**
 * One fighter: a name plate (name, level, HP bar) above its sprite, which
 * shakes when hit, with the damage floating up from it. Subscribes directly to
 * its own fighter slot so clicks only re-render the enemy and enemy turns only
 * re-render the player.
 * @param {"left"|"right"} side - Which bottom corner of the scene it stands in.
 * @param {"player"|"enemy"} target - Whose Pokémon this is, to pick its hits.
 */
const Pokemon = memo(function Pokemon({ side, target }) {
  const details = useGameStore((state) =>
    target === "player" ? state.player.party[0] : state.battle?.pokemon?.[0]
  );
  const spriteRef = useSpriteShake(target);
  // Return null if no details are provided to prevent rendering errors.
  if (!details) return null;
  const name = formatName(details.name);
  const hp = (100 * details.currentHP) / details.maxHP;

  // The sprite grows with the scene, so a big scene doesn't leave it tiny.
  // Sprites are pixel art, so scale them without blurring.
  return (
    <Flex
      direction="column"
      position="absolute"
      bottom={2}
      {...{ [side]: 2 }}
      w="clamp(120px, 30%, 200px)"
    >
      <Box
        position="relative"
        zIndex={1}
        bg="whiteAlpha.900"
        borderRadius="lg"
        boxShadow="md"
        px={2}
        py={1}
      >
        <Flex justify="space-between" align="baseline" gap={2} fontSize="xs">
          <Text fontWeight={700} noOfLines={1}>
            {name}
          </Text>
          <Text flexShrink={0} color="sky.700" fontWeight={600}>
            Lv {details.level}
          </Text>
        </Flex>
        <Progress
          value={hp}
          size="sm"
          mt={1}
          colorScheme={hpColorScheme(hp)}
          aria-label={`${name} HP`}
        />
      </Box>
      {/* Sprites have empty space at the top; tuck the plate into it so it
          sits just above the Pokémon. */}
      <Box position="relative" mt="-22%">
        <Image
          ref={spriteRef}
          src={details.image}
          alt={name}
          w="100%"
          decoding="async"
          sx={{ imageRendering: "pixelated" }}
        />
        <HitNumbers target={target} />
      </Box>
    </Flex>
  );
});

const SPRITE_SIZE = 40;

/**
 * Shows how close each side is to its next turn: each sprite crosses the bar
 * once per turn, so the faster Pokémon crosses more often. The battle clock
 * decides when turns happen; this only draws it using GPU transforms on the
 * battle clock's animation frame loop (zero per-frame layout reads or paints).
 */
const InitiativeSlider = memo(function InitiativeSlider() {
  // Subscribe only to sprite image & name strings so HP ticks don't re-render.
  const playerImage = useGameStore((state) => state.player.party[0]?.image);
  const playerName = useGameStore((state) => state.player.party[0]?.name);
  const enemyImage = useGameStore((state) => state.battle?.pokemon?.[0]?.image);
  const enemyName = useGameStore((state) => state.battle?.pokemon?.[0]?.name);
  const trackRef = useRef(null);
  const widthRef = useRef(0);
  const playerRef = useRef(null);
  const enemyRef = useRef(null);

  // Cache track width via ResizeObserver and move sprites via translate3d.
  useEffect(() => {
    const track = trackRef.current;
    if (track) {
      widthRef.current = track.clientWidth;
    }

    const draw = (progress) => {
      const span = widthRef.current + SPRITE_SIZE;
      if (playerRef.current) {
        const px = -SPRITE_SIZE + progress.player * span;
        playerRef.current.style.transform = `translate3d(${px}px, 0, 0)`;
      }
      if (enemyRef.current) {
        const ex = -SPRITE_SIZE + progress.enemy * span;
        enemyRef.current.style.transform = `translate3d(${ex}px, 0, 0)`;
      }
    };

    let observer;
    if (track && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width;
        if (typeof w === "number") {
          widthRef.current = w;
          draw(getTurnProgress());
        }
      });
      observer.observe(track);
    }

    draw(getTurnProgress());
    const unsubscribe = onBattleFrame(draw);
    return () => {
      unsubscribe();
      observer?.disconnect();
    };
  }, []);

  if (!playerImage || !enemyImage) return null;

  return (
    <Flex
      ref={trackRef}
      position="relative"
      h="50px"
      align="center"
      overflow="hidden"
    >
      <Image
        ref={playerRef}
        src={playerImage}
        alt={playerName}
        boxSize={`${SPRITE_SIZE}px`}
        position="absolute"
        left={0}
        decoding="async"
        style={{
          transform: `translate3d(${-SPRITE_SIZE}px, 0, 0)`,
          willChange: "transform",
        }}
      />
      <Image
        ref={enemyRef}
        src={enemyImage}
        alt={enemyName}
        boxSize={`${SPRITE_SIZE}px`}
        position="absolute"
        left={0}
        decoding="async"
        style={{
          transform: `translate3d(${-SPRITE_SIZE}px, 0, 0)`,
          willChange: "transform",
        }}
      />
    </Flex>
  );
});

/**
 * The Battle component represents the battle scene between the player's and enemy's Pokémon.
 * @param {string} background - The background image for the battle scene.
 * @returns A Box component representing the battle scene.
 */
function Battle({ background = "forest" }) {
  // Play turns while the battle is on screen.
  useBattleClock();
  // Subscribe only to whether fighters exist so Battle & SceneFrame never
  // re-render on clicks or battle turns.
  const hasPlayer = useGameStore((state) => !!state.player.party[0]);
  const hasEnemy = useGameStore((state) => !!state.battle?.pokemon?.[0]);
  const updateCurrentHex = useGameStore((state) => state.updateCurrentHex);
  const handleClick = useGameStore((state) => state.handleClick);

  // With nothing to fight, send the player home. This changes game state, so
  // it runs in an effect after rendering rather than during it.
  useEffect(() => {
    if (!hasEnemy) {
      updateCurrentHex(homeHex);
    }
  }, [hasEnemy, updateCurrentHex]);

  if (!hasPlayer || !hasEnemy) return null;

  // Render the battle scene with the player's and enemy's Pokémon.
  return (
    <SceneFrame
      background={background}
      userSelect={"none"}
      onClick={handleClick}
      overflow="hidden"
      id="battle"
    >
      <InitiativeSlider />
      <Pokemon side="left" target="player" />
      <Pokemon side="right" target="enemy" />
    </SceneFrame>
  );
}

export default memo(Battle);
