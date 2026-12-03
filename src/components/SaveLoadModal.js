import { useState, useRef } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Button,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Image,
  Box,
  Center,
  SimpleGrid,
  Text,
  useToast,
} from "@chakra-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import useSave from "@/hooks/useSave";
import pokes from "../pokes";
import { pokesByName } from "@/utils";
import { formatName } from "@/utils/display";

const selectablePokemon = pokes
  .filter((p) => p.evolvesTo === null)
  .filter((p) => !p.name.includes("-"))
  .map((p) => ({
    id: p.id,
    name: p.name,
    label: formatName(p.name),
    image: p.sprites.front_default,
  }));

const PokemonWheel = ({ selectPokemon, selected, idx }) => {
  const parentRef = useRef(null);
  const virtualizer = useVirtualizer({
    count: selectablePokemon.length,
    getScrollElement: () => parentRef.current,
    overscan: 5,
    estimateSize: () => 120,
  });
  return (
    <Box
      role="group"
      aria-label={`Slot ${idx + 1} Pokémon`}
      overflowY="scroll"
      scrollBehavior="smooth"
      ref={parentRef}
      height="360px"
      sx={{
        "&::-webkit-scrollbar": { width: "9px" },
        "&::-webkit-scrollbar-track": { background: "transparent" },
        "&::-webkit-scrollbar-thumb": {
          backgroundColor: "gray.400",
          borderRadius: "24px",
          border: "2px solid transparent",
        },
      }}
    >
      <Box
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const pokemon = selectablePokemon[item.index];
          const isSelected = selected === pokemon.name;
          return (
            <Center
              key={`${item.key}`}
              position="absolute"
              top={0}
              left={0}
              width="100%"
              height={`${item.size}px`}
              transform={`translateY(${item.start}px)`}
              px={1}
            >
              <Box
                as="button"
                type="button"
                onClick={() => selectPokemon(pokemon.name, idx)}
                aria-pressed={isSelected}
                display="flex"
                flexDir="column"
                alignItems="center"
                justifyContent="center"
                w="100%"
                py={1}
                borderRadius="lg"
                border="2px solid"
                borderColor={isSelected ? "sky.500" : "transparent"}
                bg={isSelected ? "sky.50" : "transparent"}
                _hover={{ bg: "sky.50", borderColor: "sky.300" }}
                _focusVisible={{
                  outline: "2px solid",
                  outlineColor: "sky.600",
                  outlineOffset: "2px",
                }}
              >
                <Image
                  src={pokemon.image}
                  alt=""
                  boxSize="80px"
                  objectFit="contain"
                />
                <Text fontSize="xs" fontWeight={isSelected ? 700 : 500} noOfLines={1}>
                  {pokemon.label}
                </Text>
              </Box>
            </Center>
          );
        })}
      </Box>
    </Box>
  );
};

const SaveLoadModal = ({ isOpen, onClose }) => {
  const [selectedPokemon, setSelectedPokemon] = useState([null, null, null]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const { saveData, loadData } = useSave();
  const toast = useToast();

  const selectPokemon = (pokemon, idx) => {
    setError(null);
    // Select Pokemon at index. Unselect if already selected.
    setSelectedPokemon((prev) => {
      const newSelected = [...prev];
      if (newSelected[idx] === pokemon) {
        newSelected[idx] = null;
      } else {
        newSelected[idx] = pokemon;
      }
      return newSelected;
    });
  };

  const handleSave = async () => {
    setError(null);
    setBusy("save");
    const result = await saveData(selectedPokemon);
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast({
      title: "Game saved!",
      description: `Saved to ${selectedPokemon.map(formatName).join(" – ")}.`,
      status: "success",
      duration: 3000,
      isClosable: true,
    });
    onClose();
  };

  const handleLoad = async () => {
    setError(null);
    setBusy("load");
    const result = await loadData(selectedPokemon);
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast({
      title: "Game loaded!",
      description: `Loaded ${selectedPokemon.map(formatName).join(" – ")}.`,
      status: "success",
      duration: 3000,
      isClosable: true,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnOverlayClick={busy === null}
      closeOnEsc={busy === null}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Save / Load Game</ModalHeader>
        <ModalCloseButton isDisabled={busy !== null} />
        <ModalBody>
          <Text fontSize="sm" color="sky.700" mb={2}>
            Pick 3 Pokémon as your save code.
          </Text>
          <SimpleGrid columns={3} spacing={2}>
            <PokemonWheel
              selectPokemon={selectPokemon}
              selected={selectedPokemon[0]}
              idx={0}
            />
            <PokemonWheel
              selectPokemon={selectPokemon}
              selected={selectedPokemon[1]}
              idx={1}
            />
            <PokemonWheel
              selectPokemon={selectPokemon}
              selected={selectedPokemon[2]}
              idx={2}
            />
          </SimpleGrid>
          <Text mt={4} mb={2} fontSize="sm" fontWeight={600}>
            Selected Pokémon:
          </Text>
          <SimpleGrid columns={3} spacing={2}>
            {selectedPokemon.map((pokemon, idx) => (
              <Center
                key={idx}
                minH="96px"
                borderRadius="lg"
                border="2px"
                borderStyle={pokemon ? "solid" : "dashed"}
                borderColor={pokemon ? "sky.300" : "gray.300"}
                bg={pokemon ? "sky.50" : "transparent"}
                p={1}
              >
                {pokemon ? (
                  <Box
                    as="button"
                    type="button"
                    onClick={() => selectPokemon(pokemon, idx)}
                    aria-label={`Remove ${formatName(pokemon)} from slot ${idx + 1}`}
                    display="flex"
                    flexDir="column"
                    alignItems="center"
                    w="100%"
                    borderRadius="md"
                    _focusVisible={{
                      outline: "2px solid",
                      outlineColor: "sky.600",
                      outlineOffset: "2px",
                    }}
                  >
                    <Image
                      src={pokesByName[pokemon].sprites.front_default}
                      alt=""
                      boxSize="64px"
                      objectFit="contain"
                    />
                    <Text fontSize="xs" fontWeight={600} noOfLines={1}>
                      {formatName(pokemon)}
                    </Text>
                  </Box>
                ) : (
                  <Text fontSize="xs" color="gray.500">
                    Slot {idx + 1}
                  </Text>
                )}
              </Center>
            ))}
          </SimpleGrid>
          {error && (
            <Alert status="error" borderRadius="md" mt={3} role="alert">
              <AlertIcon />
              <AlertDescription fontSize="sm">{error}</AlertDescription>
            </Alert>
          )}
        </ModalBody>
        <ModalFooter>
          <Button
            type="button"
            colorScheme="blue"
            mr={3}
            onClick={handleSave}
            isLoading={busy === "save"}
            loadingText="Saving"
            isDisabled={busy !== null}
          >
            Save
          </Button>
          <Button
            type="button"
            colorScheme="green"
            onClick={handleLoad}
            isLoading={busy === "load"}
            loadingText="Loading"
            isDisabled={busy !== null}
          >
            Load
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default SaveLoadModal;
