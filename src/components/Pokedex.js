import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Flex,
  Image,
  Text,
  RadioGroup,
  Radio,
  Stack,
  Checkbox,
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverBody,
  PopoverArrow,
  PopoverCloseButton,
  Portal,
} from "@chakra-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import useGameStore from "@/hooks/useGameStore";
import pokes from "../pokes.json";
import { getHexDetails, pokesById } from "@/utils";
import { formatName, formatSlug } from "@/utils/display";
import { scrollbar } from "@/theme";
import Panel from "./Panel";

// TODO: Add more info to the pokedex (e.g. id#, types, etc.)

// One entry: name over sprite. Pokémon seen but not caught are grayed out.
const Entry = memo(function Entry({ poke, isCaught }) {
  const displayName = formatName(poke.name);
  return (
    <Flex
      as="span"
      display="flex"
      direction="column"
      align="center"
      bg="sky.50"
      borderRadius="md"
      p={1}
      h="100%"
      cursor={isCaught ? "help" : "default"}
    >
      <Text
        as="span"
        display="block"
        w="100%"
        fontSize="xs"
        fontWeight={600}
        noOfLines={1}
        textAlign="center"
      >
        {displayName}
      </Text>
      <Image
        alt=""
        src={poke.sprites.front_default}
        boxSize="72px"
        objectFit="contain"
        loading="lazy"
        decoding="async"
        filter={isCaught ? undefined : "grayscale(1)"}
        opacity={isCaught ? 1 : 0.6}
      />
    </Flex>
  );
});

const evolutionTextCache = new Map();

// "Evolves to Ivysaur at level 16." for each way this Pokémon evolves.
function evolutionText(poke) {
  const cached = evolutionTextCache.get(poke.id);
  if (cached !== undefined) return cached;
  if (poke.evolvesTo === null) {
    evolutionTextCache.set(poke.id, "Final evolution.");
    return "Final evolution.";
  }
  const lines = [];
  poke.evolvesTo.forEach((e) => {
    const target = formatName(e.pokemon_name);
    e.evolution_conditions.forEach((c) => {
      if (c.trigger === "level-up") {
        lines.push(`Evolves to ${target} at level ${c.level}.`);
      } else if (c.trigger === "use-item") {
        lines.push(`Evolves to ${target} when using ${formatSlug(c.item)}.`);
      } else if (c.trigger === "other") {
        lines.push(`Evolves to ${target} under special conditions.`);
      }
    });
  });
  const text = lines.join(" ");
  evolutionTextCache.set(poke.id, text);
  return text;
}

const PokedexEntry = memo(function PokedexEntry({ poke, isCaught }) {
  if (!isCaught) {
    return <Entry poke={poke} isCaught={false} />;
  }
  return (
    <Popover trigger="hover" isLazy>
      <PopoverTrigger>
        <Box
          as="button"
          type="button"
          display="block"
          w="100%"
          h="100%"
          minW={0}
          p={0}
          border="none"
          bg="transparent"
          borderRadius="md"
          textAlign="left"
          _focusVisible={{
            outline: "2px solid",
            outlineColor: "sky.600",
            outlineOffset: "1px",
          }}
        >
          <Entry poke={poke} isCaught />
        </Box>
      </PopoverTrigger>
      {/* Render in a Portal so the popover escapes each virtual row's
          transform stacking context and the scroll container's clipping. */}
      <Portal>
        <PopoverContent>
          <PopoverArrow />
          <PopoverCloseButton />
          <PopoverHeader fontFamily="heading">
            {formatName(poke.name)}
          </PopoverHeader>
          <PopoverBody>
            <Text fontSize="sm">{evolutionText(poke)}</Text>
          </PopoverBody>
        </PopoverContent>
      </Portal>
    </Popover>
  );
});

const MIN_CARD_WIDTH = 80;
const GRID_GAP = 4;
const ROW_HEIGHT = 104;

function Pokedex() {
  const [sortBy, setSortBy] = useState("id");
  const [inArea, setInArea] = useState(false);
  const [filterBy, setFilterBy] = useState("seen");
  const [columns, setColumns] = useState(3);
  const scrollRef = useRef(null);

  const { caught, seen } = useGameStore((state) => state.player.pokedex);
  // Only subscribe to currentHex while filtering by "This area" so moving on
  // the map doesn't re-render the Pokédex otherwise.
  const currentHex = useGameStore((state) =>
    inArea ? state.player.currentHex : null
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateCols = () => {
      const w = el.clientWidth;
      if (w > 0) {
        const next = Math.max(
          1,
          Math.floor((w + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP))
        );
        setColumns((prev) => (prev === next ? prev : next));
      }
    };
    updateCols();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateCols);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const areaPokemonSet = useMemo(() => {
    if (!inArea || !currentHex) return null;
    return new Set(getHexDetails(currentHex.q, currentHex.r).pokemon);
  }, [inArea, currentHex]);

  const entries = useMemo(() => {
    const idSet = new Set(seen);
    caught.forEach((id) => idSet.add(id));

    const list = [];
    idSet.forEach((id) => {
      if (!id) return;
      const poke = pokesById[id];
      if (!poke) return;
      if (filterBy === "caught" && !caught.has(id)) return;
      if (areaPokemonSet && !areaPokemonSet.has(poke.name)) return;
      list.push(poke);
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "id":
          return a.id - b.id;
        case "name":
          return a.name.localeCompare(b.name);
        default:
          return a.id - b.id;
      }
    });
    return list;
  }, [seen, caught, sortBy, filterBy, areaPokemonSet]);

  const rowCount = Math.ceil(entries.length / columns);
  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 2,
  });

  const handleAreaCheckbox = useCallback((e) => {
    setInArea(e.target.checked);
  }, []);

  return (
    <Panel
      title="Pokédex"
      extra={
        <Text fontSize="sm">
          {caught.size}/{pokes.length} caught
        </Text>
      }
    >
      {/* Wraps onto more lines when the column is narrow. */}
      <Flex wrap="wrap" align="center" columnGap={4} rowGap={1} mb={2}>
        <RadioGroup value={sortBy} onChange={setSortBy}>
          <Stack direction="row" gap={3} align="center">
            <Radio value="id">Number</Radio>
            <Radio value="name">Name</Radio>
          </Stack>
        </RadioGroup>
        <RadioGroup value={filterBy} onChange={setFilterBy}>
          <Stack direction="row" gap={3} align="center">
            <Radio value="seen">Seen</Radio>
            <Radio value="caught">Caught</Radio>
          </Stack>
        </RadioGroup>
        <Checkbox isChecked={inArea} onChange={handleAreaCheckbox}>
          This area
        </Checkbox>
      </Flex>

      {/* Virtualized responsive grid: mounts only visible rows instead of up
          to 374 Popover trees and eager sprite images. */}
      <Box
        ref={scrollRef}
        maxH="300px"
        overflowY="auto"
        scrollBehavior="smooth"
        sx={scrollbar}
      >
        <Box
          position="relative"
          width="100%"
          height={`${rowVirtualizer.getTotalSize()}px`}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const startIdx = virtualRow.index * columns;
            const rowPokes = entries.slice(startIdx, startIdx + columns);
            return (
              <Box
                key={virtualRow.key}
                position="absolute"
                top={0}
                left={0}
                width="100%"
                height={`${ROW_HEIGHT - GRID_GAP}px`}
                transform={`translateY(${virtualRow.start}px)`}
                display="grid"
                gridTemplateColumns={`repeat(${columns}, minmax(0, 1fr))`}
                gap={`${GRID_GAP}px`}
              >
                {rowPokes.map((poke) => (
                  <PokedexEntry
                    key={poke.id}
                    poke={poke}
                    isCaught={caught.has(poke.id)}
                  />
                ))}
              </Box>
            );
          })}
        </Box>
      </Box>
    </Panel>
  );
}

export default memo(Pokedex);
