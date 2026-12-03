import { memo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import useAuth from "@/hooks/useAuth";
import useGameStore from "@/hooks/useGameStore";
import {
  Button,
  Flex,
  FormControl,
  FormLabel,
  Select,
  Stack,
  Switch,
  Text,
  useToast,
} from "@chakra-ui/react";
import Panel from "./Panel";

// One on/off setting. Subscribes only to its own boolean flag so toggling one
// switch doesn't re-render the rest of the settings panel.
const SettingSwitch = memo(function SettingSwitch({
  id,
  label,
  hint,
  setting,
}) {
  const checked = useGameStore((state) => state.settings[setting]);
  return (
    <FormControl
      display="flex"
      alignItems="center"
      justifyContent="space-between"
      gap={2}
    >
      <FormLabel htmlFor={id} mb={0} fontSize="sm" fontWeight={400}>
        {label}
        {hint && (
          <Text as="span" display="block" fontSize="xs" color="sky.700">
            {hint}
          </Text>
        )}
      </FormLabel>
      <Switch
        id={id}
        onChange={() =>
          useGameStore.setState((state) => ({
            settings: {
              ...state.settings,
              [setting]: !state.settings[setting],
            },
          }))
        }
        isChecked={checked}
      />
    </FormControl>
  );
});

// Which wild Pokémon to throw a ball at: any that matches a switch that's on.
function Settings() {
  const selectedBall = useGameStore((state) => state.settings.ball);
  // Subscribe only to the list of owned ball names, not item quantities, so
  // throwing a ball every knockout doesn't re-render Settings.
  const ballNames = useGameStore(
    useShallow((state) =>
      state.player.items
        .filter((item) => item.type === "ball")
        .map((item) => item.name)
    )
  );
  const { user, saveData, loadData } = useAuth();
  const [busy, setBusy] = useState(null);
  const toast = useToast();

  const handleSave = async () => {
    setBusy("save");
    const result = await saveData();
    setBusy(null);
    toast({
      title: result.ok ? "Cloud save complete!" : "Save failed",
      description: result.ok ? undefined : result.message,
      status: result.ok ? "success" : "error",
      duration: 3000,
      isClosable: true,
    });
  };

  const handleLoad = async () => {
    setBusy("load");
    const result = await loadData();
    setBusy(null);
    toast({
      title: result.ok ? "Cloud save loaded!" : "Load failed",
      description: result.ok ? undefined : result.message,
      status: result.ok ? "success" : "error",
      duration: 3000,
      isClosable: true,
    });
  };

  return (
    <Panel title="Settings">
      <Stack spacing={1}>
        <SettingSwitch
          id="setting-repeat"
          label="Repeat Pokémon"
          setting="repeatPokemon"
        />
        <SettingSwitch
          id="setting-new"
          label="New Pokémon"
          setting="newPokemon"
        />
        <SettingSwitch
          id="setting-shiny"
          label="Shiny Pokémon"
          setting="shinyPokemon"
        />
        <SettingSwitch
          id="setting-legendary"
          label="Legendary Pokémon"
          setting="legendaryPokemon"
        />
        <SettingSwitch
          id="setting-missing-evolution"
          label="Missing evolutions"
          hint="Catch repeats that evolve into one you haven't caught"
          setting="missingEvolutionPokemon"
        />
        <FormControl
          display="flex"
          alignItems="center"
          justifyContent="space-between"
        >
          <FormLabel
            htmlFor="setting-ball"
            mb={0}
            fontSize="sm"
            fontWeight={400}
          >
            Ball
          </FormLabel>
          <Select
            id="setting-ball"
            width="140px"
            size="sm"
            borderRadius="full"
            bg="sky.50"
            borderColor="sky.200"
            value={selectedBall}
            onChange={(e) => {
              const ball = e.target.value;
              useGameStore.setState((state) => ({
                settings: {
                  ...state.settings,
                  ball,
                },
              }));
            }}
          >
            {ballNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </FormControl>
      </Stack>
      {user && (
        <Flex direction="row" justify="space-between" pt={3}>
          <Button
            size="xs"
            onClick={handleSave}
            isLoading={busy === "save"}
            isDisabled={busy !== null}
          >
            Save
          </Button>
          <Button
            size="xs"
            onClick={handleLoad}
            isLoading={busy === "load"}
            isDisabled={busy !== null}
          >
            Load
          </Button>
        </Flex>
      )}
    </Panel>
  );
}

export default memo(Settings);
