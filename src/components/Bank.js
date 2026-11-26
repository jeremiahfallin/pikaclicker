import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Image,
  Input,
  RadioGroup,
  Radio,
  Text,
  Stack,
  Flex,
  Checkbox,
} from "@chakra-ui/react";
import useGameStore from "@/hooks/useGameStore";
import { formatName } from "@/utils/display";
import { scrollbar } from "@/theme";
import { panelStyle, PanelTitle } from "./Panel";
import { useVirtualizer } from "@tanstack/react-virtual";

const BankRow = memo(function BankRow({
  pokemon,
  start,
  size,
  isSelected,
  isConfirmingRelease,
  onSelect,
  onReleaseClick,
}) {
  const uuid = pokemon.uuid;
  const name = formatName(pokemon.name);

  return (
    <Flex
      position="absolute"
      top={0}
      left={0}
      width="100%"
      height={`${size}px`}
      transform={`translateY(${start}px)`}
      align="center"
      justify="space-between"
      gap={2}
      px={2}
      borderBottom="1px solid"
      borderColor="sky.100"
    >
      <Flex
        as="button"
        type="button"
        align="center"
        gap={2}
        minW="0"
        flex="1"
        pr={2}
        textAlign="left"
        borderRadius="lg"
        border="2px solid"
        bg={isSelected ? "gold.100" : "transparent"}
        borderColor={isSelected ? "gold.500" : "transparent"}
        _hover={{ bg: isSelected ? "gold.100" : "sky.50" }}
        _focusVisible={{ borderColor: "sky.500", outline: "none" }}
        aria-pressed={isSelected}
        aria-label={`Select ${name}, Level ${pokemon.level}`}
        onClick={() => onSelect(uuid)}
      >
        <Image
          alt=""
          src={pokemon.image}
          boxSize="72px"
          loading="lazy"
          decoding="async"
        />
        <Box minW="0" fontSize="sm">
          <Text fontWeight={700} noOfLines={1}>
            {name}
          </Text>
          <Text color="sky.700">
            Lv {pokemon.level}
            {pokemon.isShiny && (
              <Text as="span" color="gold.500" fontWeight={700}>
                {" "}
                ★ Shiny
              </Text>
            )}
          </Text>
        </Box>
      </Flex>
      <Button
        aria-label={
          isConfirmingRelease
            ? `Confirm release of ${name}`
            : `Release ${name}`
        }
        colorScheme={isConfirmingRelease ? "red" : "gray"}
        variant={isConfirmingRelease ? "solid" : "ghost"}
        size="xs"
        flexShrink={0}
        onClick={() => onReleaseClick(uuid)}
      >
        {isConfirmingRelease ? "Confirm release" : "Release"}
      </Button>
    </Flex>
  );
});

function Bank({ selectedPokemon, setSelectedPokemon }) {
  const parentRef = useRef(null);
  const [sortBy, setSortBy] = useState("id");
  const [isShiny, setIsShiny] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [release, setRelease] = useState(null);
  const swapPokemon = useGameStore((state) => state.swapPokemon);
  const bank = useGameStore((state) => state.player.bank);
  const releasePokemon = useGameStore((state) => state.releasePokemon);

  const selectedRef = useRef(selectedPokemon);
  const releaseRef = useRef(release);
  useEffect(() => {
    selectedRef.current = selectedPokemon;
  }, [selectedPokemon]);
  useEffect(() => {
    releaseRef.current = release;
  }, [release]);

  const setPokemon = useCallback(
    (uuid) => {
      const prev = selectedRef.current;
      if (prev.uuid === null) {
        setSelectedPokemon({ uuid, place: "bank" });
      } else if (prev.uuid === uuid && prev.place === "bank") {
        setSelectedPokemon({ uuid: null, place: null });
      } else {
        swapPokemon(uuid, "bank", prev.uuid, prev.place);
        setSelectedPokemon({ uuid: null, place: null });
      }
    },
    [setSelectedPokemon, swapPokemon]
  );

  const handleReleaseClick = useCallback(
    (uuid) => {
      setSelectedPokemon({ uuid: null, place: null });
      if (uuid !== releaseRef.current) {
        setRelease(uuid);
      } else {
        releasePokemon(uuid);
        setRelease(null);
      }
    },
    [releasePokemon, setSelectedPokemon]
  );

  // Filter first, then sort a copy (never mutating the store's bank array) so
  // scrolling or selecting never re-sorts thousands of Pokémon.
  const pokemonBank = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = bank.filter((poke) => {
      if (isShiny && !poke.isShiny) return false;
      if (!term) return true;
      return (
        poke.name.includes(term) ||
        formatName(poke.name).toLowerCase().includes(term)
      );
    });
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "id":
          return a.id - b.id;
        case "level":
          return b.level - a.level;
        case "name":
          return a.name.localeCompare(b.name);
        default:
          return a.id - b.id;
      }
    });
    return filtered;
  }, [bank, sortBy, searchTerm, isShiny]);

  const rowVirtualizer = useVirtualizer({
    count: pokemonBank.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 84,
    overscan: 5,
  });

  const handleSearch = useCallback((e) => {
    setSearchTerm(e.target.value);
  }, []);

  const handleShinyToggle = useCallback(() => {
    setIsShiny((prev) => !prev);
  }, []);

  // The whole panel is the scroll area (the list is virtualized against it),
  // with the heading and filters pinned at the top.
  return (
    <Box
      {...panelStyle}
      w="100%"
      flex={{ md: "1" }}
      minH="0"
      // On phones the bank sits in the page, so it needs its own height
      // to scroll in.
      maxH={{ base: "70vh", md: "none" }}
      overflowY={"auto"}
      scrollBehavior={"smooth"}
      ref={parentRef}
      sx={scrollbar}
    >
      <Box
        position={"sticky"}
        top={0}
        zIndex={1}
        bg="white"
        px={3}
        pt={3}
        pb={2}
        borderBottom="1px solid"
        borderColor="sky.100"
      >
        <PanelTitle
          title="Bank"
          extra={<Text fontSize="sm">{bank.length}</Text>}
        />
        <Flex wrap="wrap" align="center" columnGap={4} rowGap={1} mb={2}>
          <RadioGroup value={sortBy} onChange={setSortBy}>
            <Stack direction="row" gap={3} align="center">
              <Radio value={"id"}>ID</Radio>
              <Radio value={"level"}>Level</Radio>
              <Radio value={"name"}>Name</Radio>
            </Stack>
          </RadioGroup>
          <Checkbox isChecked={isShiny} onChange={handleShinyToggle}>
            Shiny only
          </Checkbox>
        </Flex>
        <Input
          value={searchTerm}
          onChange={handleSearch}
          size="sm"
          borderRadius="full"
          bg="sky.50"
          borderColor="sky.200"
          placeholder="Search Pokémon"
          aria-label="Search Pokémon"
        />
      </Box>
      {bank.length === 0 && (
        <Text fontSize="sm" color="sky.700" px={3} py={2}>
          Pokémon you catch when your party is full are kept here.
        </Text>
      )}
      <Box
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {rowVirtualizer.getVirtualItems().map((item) => {
          const pokemon = pokemonBank[item.index];
          return (
            <BankRow
              key={pokemon.uuid}
              pokemon={pokemon}
              start={item.start}
              size={item.size}
              isSelected={
                selectedPokemon.uuid === pokemon.uuid &&
                selectedPokemon.place === "bank"
              }
              isConfirmingRelease={pokemon.uuid === release}
              onSelect={setPokemon}
              onReleaseClick={handleReleaseClick}
            />
          );
        })}
      </Box>
    </Box>
  );
}

export default memo(Bank);
