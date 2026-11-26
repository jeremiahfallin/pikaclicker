import { memo, useCallback, useEffect, useRef } from "react";
import { Box, Flex, Image, Progress, SimpleGrid, Text } from "@chakra-ui/react";
import useGameStore from "@/hooks/useGameStore";
import { formatName, hpColorScheme } from "@/utils/display";
import Panel from "./Panel";
import {
  fastGrowth,
  slowGrowth,
  erraticGrowth,
  mediumFastGrowth,
  mediumSlowGrowth,
  fluctuatingGrowth,
} from "@/utils";

const levelFormulas = {
  erratic: erraticGrowth,
  fast: fastGrowth,
  "medium-fast": mediumFastGrowth,
  medium: mediumFastGrowth,
  "medium-slow": mediumSlowGrowth,
  slow: slowGrowth,
  fluctuating: fluctuatingGrowth,
  "slow-then-very-fast": fluctuatingGrowth,
};

const PartyCard = memo(function PartyCard({ pokemon, isSelected, onSelect }) {
  const currentLevelXp = levelFormulas[pokemon.growthRate](pokemon.level) || 0;
  const nextLevelXp = levelFormulas[pokemon.growthRate](pokemon.level + 1) || 0;
  const uuid = pokemon.uuid;
  const name = formatName(pokemon.name);
  const hp = (100 * pokemon.currentHP) / pokemon.maxHP;

  return (
    <Flex
      as="button"
      type="button"
      direction="column"
      w="100%"
      bg={isSelected ? "gold.100" : "sky.50"}
      border="2px solid"
      borderColor={isSelected ? "gold.500" : "transparent"}
      _hover={{ borderColor: isSelected ? "gold.500" : "sky.300" }}
      _focusVisible={{ borderColor: "sky.500", outline: "none" }}
      aria-pressed={isSelected}
      aria-label={`Select ${name}, Level ${pokemon.level}`}
      borderRadius="lg"
      onClick={() => onSelect(uuid)}
      p={2}
      textAlign="left"
      transition="all 0.15s"
    >
      {/* Name beside the sprite on wide screens, below it otherwise.
          Decided by screen size so every card matches. */}
      <Flex
        direction={{ base: "column", xl: "row" }}
        align="center"
        justify="center"
        gap={1}
        minW="0"
        maxW="100%"
        textAlign={{ base: "center", xl: "left" }}
      >
        <Image alt="" src={pokemon.image} boxSize="72px" decoding="async" />
        <Box minW="0" maxW="100%" fontSize="sm">
          <Text fontWeight={700} noOfLines={1}>
            {name}
          </Text>
          <Text color="sky.700">Lv {pokemon.level}</Text>
        </Box>
      </Flex>
      <Progress
        size="xs"
        w="100%"
        mt={1}
        colorScheme={hpColorScheme(hp)}
        value={hp}
        aria-label={`${name} HP`}
      />
      <Progress
        size="xs"
        w="100%"
        mt={1}
        colorScheme="purple"
        value={
          (100 * (pokemon.xp - currentLevelXp)) / (nextLevelXp - currentLevelXp)
        }
        aria-label={`${name} experience to next level`}
      />
    </Flex>
  );
});

function Party({ selectedPokemon, setSelectedPokemon }) {
  const swapPokemon = useGameStore((state) => state.swapPokemon);
  const party = useGameStore((state) => state.player.party);

  const selectedRef = useRef(selectedPokemon);
  useEffect(() => {
    selectedRef.current = selectedPokemon;
  }, [selectedPokemon]);

  const setPokemon = useCallback(
    (uuid) => {
      const prev = selectedRef.current;
      if (prev.uuid === null) {
        setSelectedPokemon({ uuid, place: "party" });
      } else if (prev.uuid === uuid && prev.place === "party") {
        setSelectedPokemon({ uuid: null, place: null });
      } else {
        swapPokemon(uuid, "party", prev.uuid, prev.place);
        setSelectedPokemon({ uuid: null, place: null });
      }
    },
    [setSelectedPokemon, swapPokemon]
  );

  return (
    <Panel title="Party" extra={<Text fontSize="sm">{party.length}/6</Text>}>
      {party.length === 0 && (
        <Text fontSize="sm" color="sky.700">
          Choose your starter to begin.
        </Text>
      )}
      <SimpleGrid columns={2} spacing={2}>
        {party.map((pokemon) => (
          <PartyCard
            key={`${pokemon.id}-${pokemon.uuid}`}
            pokemon={pokemon}
            isSelected={
              selectedPokemon.uuid === pokemon.uuid &&
              selectedPokemon.place === "party"
            }
            onSelect={setPokemon}
          />
        ))}
      </SimpleGrid>
    </Panel>
  );
}

export default memo(Party);
