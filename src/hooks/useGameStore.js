import { create } from "zustand";
import { persist } from "zustand/middleware";
import superjson from "superjson";
import { reportHit } from "@/game/battleEvents";
import {
  areaNameAt,
  laterEvolutionIds,
  checkEvolve,
  calcDamage,
  catchChance,
  createPokemon,
  experienceGain,
  getHexDetails,
  getWildPokemon,
  random,
  homeHex,
  legendaryNameSet,
  pokesByName,
  pokesById,
  fastGrowth,
  slowGrowth,
  erraticGrowth,
  mediumFastGrowth,
  mediumSlowGrowth,
  fluctuatingGrowth,
  spriteFor,
} from "@/utils";

const ballChances = {
  Pokeball: 1,
  "Great Ball": 1.5,
  "Ultra Ball": 2,
  Masterball: 255,
  Diveball: 3.5,
};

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

const catchLegendarySet = new Set([...legendaryNameSet, "cosmog"]);

const BADGE_UNLOCKS = {
  Grass: ["Area 2", "Volcano Town"],
  Fire: ["Area 3", "Area 6", "Swamp Town"],
  Swamp: ["Area 4", "Rock Town"],
  Rock: ["Area 5", "Electric Town"],
  Electric: ["Area 10", "Area 11", "Desert Town"],
  Desert: ["Area 7", "Flying Town"],
  Flying: ["Area 8", "Area 9", "Ice Town"],
  Ice: ["Area 12", "Area 13", "Fossil Town"],
  Fossil: ["Area 14", "Area 15", "Elite 4"],
  Elite4: ["Champion"],
};

// Returns a new items list with one more Gimmighoul Coin. Builds new objects
// rather than editing the existing ones, which belong to the previous state.
const addGimmighoulCoin = (items) => {
  const itemIndex = items.findIndex((i) => i.slug === "gimmighoul-coins");
  if (itemIndex === -1) {
    return [
      ...items,
      {
        name: "Gimmighoul Coins",
        slug: "gimmighoul-coins",
        quantity: 1,
        type: "evolution-item",
      },
    ];
  }
  return items.map((item, i) =>
    i === itemIndex ? { ...item, quantity: item.quantity + 1 } : item
  );
};

// While true, changes aren't saved or passed on to the components showing
// them. See batchUpdates.
let batching = false;
// Tracks whether player.bank has already been cloned in the current batch so
// repeated catches during away catch-up append in O(1) instead of O(N^2).
let batchBankCloned = false;

// Tells the battle screen about a hit, except while catching up on time
// away: thousands of turns play at once then, too many to show.
const showHit = (hit) => {
  if (!batching) reportHit(hit);
};

// Fast SuperJSON-compatible serializer for browser saves. superjson.stringify
// walks every property of every Pokémon in the bank on every write; only four
// fields in the save are Sets, so serializing directly and caching the bank's
// JSON slice when the bank reference hasn't changed cuts save time ~15-1000x.
let cachedBankRef = null;
let cachedBankJson = "[]";

function serializeSave(value) {
  const { state, version } = value;
  const { battle, player, clickMultiplier, events, settings } = state;
  const { bank, pokedex, unlockedAreas, badges, ...restPlayer } = player;

  if (bank !== cachedBankRef) {
    cachedBankRef = bank;
    cachedBankJson = JSON.stringify(bank);
  }

  const restPlayerJson = JSON.stringify({
    ...restPlayer,
    pokedex: {
      seen: [...pokedex.seen],
      caught: [...pokedex.caught],
    },
    unlockedAreas: [...unlockedAreas],
    badges: [...badges],
  });
  const playerJson =
    restPlayerJson.slice(0, -1) + ',"bank":' + cachedBankJson + "}";

  return (
    '{"json":{"state":{"battle":' +
    JSON.stringify(battle) +
    ',"player":' +
    playerJson +
    ',"clickMultiplier":' +
    JSON.stringify(clickMultiplier ?? 1) +
    ',"events":' +
    JSON.stringify(events) +
    ',"settings":' +
    JSON.stringify(settings) +
    '},"version":' +
    JSON.stringify(version ?? SAVE_VERSION) +
    '},"meta":{"values":{"state.player.pokedex.seen":["set"],"state.player.pokedex.caught":["set"],"state.player.unlockedAreas":["set"],"state.player.badges":["set"]}}}'
  );
}

// Mid-battle HP ticks happen many times a second; coalesce their localStorage
// writes to at most once a second (and flush immediately on knockouts, actions,
// or when the tab hides/closes) so rapid clicking never blocks on storage IPC.
const DEFERRED_SAVE_MS = 1000;
let deferNextSave = false;
let pendingSave = null;
let saveTimer = null;

function writeStorage(name, value) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(name, serializeSave(value));
  } catch {
    // Storage can be full or blocked; keep the in-memory game running.
  }
}

function flushPendingSave() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (pendingSave !== null) {
    const { name, value } = pendingSave;
    pendingSave = null;
    writeStorage(name, value);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPendingSave);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) flushPendingSave();
    });
  }
}

const storage = {
  getItem: (name) => {
    if (typeof localStorage === "undefined") return null;
    try {
      const str = localStorage.getItem(name);
      if (!str) return null;
      return superjson.parse(str);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    if (batching) return;
    if (deferNextSave) {
      pendingSave = { name, value };
      if (saveTimer === null) {
        saveTimer = setTimeout(flushPendingSave, DEFERRED_SAVE_MS);
        saveTimer.unref?.();
      }
      return;
    }
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingSave = null;
    writeStorage(name, value);
  },
  removeItem: (name) => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingSave = null;
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(name);
    } catch {
      // Ignore storage removal errors.
    }
  },
};

// Creates the store so batchUpdates can hold back change notifications.
// Components hear about changes through the store's subscribe, so while a
// batch runs their listeners wait.
const createBatchableStore = (initializer) =>
  create((set, get, api) => {
    const subscribe = api.subscribe;
    api.subscribe = (listener) =>
      subscribe((state, previousState) => {
        if (!batching) listener(state, previousState);
      });
    return initializer(set, get, api);
  });

// The saved part of the game state for a new game. A function so every call
// gets its own Sets.
const createInitialData = () => ({
  battle: {
    pokemon: null,
    isTrainer: false,
    turn: 0,
    isComplete: false,
  },
  player: {
    currentHex: { q: 13, r: 2, s: 11 },
    party: [],
    bank: [],
    coins: 1000,
    pokedex: {
      seen: new Set(),
      caught: new Set(),
    },
    unlockedAreas: new Set(["Home"]),
    badges: new Set(),
    isInTown: true,
    items: [
      {
        name: "Pokeball",
        quantity: 10,
        type: "ball",
      },
    ],
    catchingStatus: "ALL",
  },
  clickMultiplier: 1,
  events: {
    pickStarter: 0,
  },
  settings: {
    ball: "Pokeball",
    newPokemon: true,
    repeatPokemon: true,
    shinyPokemon: true,
    legendaryPokemon: true,
    // Off to start, so games that switched repeats off don't start using
    // balls on repeats without being asked.
    missingEvolutionPokemon: false,
    minimumIVPercent: 0,
  },
});

// Bump this when a change to the save's shape needs old saves converted, and
// do the conversion in `migrate` below. Fields that are only added don't need
// a bump: withDefaults fills them in.
const SAVE_VERSION = 1;

const toSet = (value, fallback) =>
  value instanceof Set || Array.isArray(value) ? new Set(value) : fallback;

// Sprites used to be loaded from GitHub and are now served with the game, but
// Pokémon in older saves still point at GitHub. Those get the sprite the game
// serves now.
const withServedSprites = (pokemonList) =>
  Array.isArray(pokemonList)
    ? pokemonList.map((pokemon) => {
        const species = pokesByName[pokemon?.name];
        const isOld =
          typeof pokemon?.image === "string" &&
          pokemon.image.startsWith("https://raw.githubusercontent.com/");
        return isOld && species
          ? { ...pokemon, image: spriteFor(species, pokemon.isShiny) }
          : pokemon;
      })
    : pokemonList;

// Fills in anything an older or partial save is missing from a new game's
// defaults, and keeps only the parts of the state that belong in a save.
const withDefaults = (saved) => {
  const defaults = createInitialData();
  if (!saved || typeof saved !== "object") {
    return defaults;
  }
  const player = { ...defaults.player, ...saved.player };
  const battle = { ...defaults.battle, ...saved.battle };
  return {
    battle: { ...battle, pokemon: withServedSprites(battle.pokemon) },
    player: {
      ...player,
      party: withServedSprites(player.party),
      bank: withServedSprites(player.bank),
      pokedex: {
        seen: toSet(player.pokedex?.seen, defaults.player.pokedex.seen),
        caught: toSet(player.pokedex?.caught, defaults.player.pokedex.caught),
      },
      unlockedAreas: toSet(player.unlockedAreas, defaults.player.unlockedAreas),
      badges: toSet(player.badges, defaults.player.badges),
    },
    clickMultiplier: saved.clickMultiplier ?? defaults.clickMultiplier,
    events: { ...defaults.events, ...saved.events },
    settings: { ...defaults.settings, ...saved.settings },
  };
};

// Anything without a player and party (an empty document, some other data) is
// not a save.
const isValidSave = (data) =>
  !!data &&
  typeof data === "object" &&
  !!data.player &&
  typeof data.player === "object" &&
  Array.isArray(data.player.party);

// Returns the same pokedex reference if nothing actually changed, avoiding
// unnecessary Set allocations and Pokédex re-renders.
const addToPokedex = (pokedex, id, isCaught) => {
  const hasSeen = pokedex.seen.has(id);
  const hasCaught = !isCaught || pokedex.caught.has(id);
  if (hasSeen && hasCaught) return pokedex;
  const seen = hasSeen ? pokedex.seen : new Set(pokedex.seen).add(id);
  const caught = hasCaught ? pokedex.caught : new Set(pokedex.caught).add(id);
  return { seen, caught };
};

const appendToBank = (bank, newPokemon) => {
  if (batching) {
    if (batchBankCloned) {
      bank.push(newPokemon);
      return bank;
    }
    batchBankCloned = true;
    return [...bank, newPokemon];
  }
  const nextBank = [...bank, newPokemon];
  if (bank === cachedBankRef) {
    const itemJson = JSON.stringify(newPokemon);
    cachedBankRef = nextBank;
    cachedBankJson =
      cachedBankJson === "[]"
        ? "[" + itemJson + "]"
        : cachedBankJson.slice(0, -1) + "," + itemJson + "]";
  }
  return nextBank;
};

const revertBankForm = (poke) => {
  let baseForm = null;
  if (poke.name === "shaymin-sky") baseForm = "shaymin-land";
  else if (poke.name === "zacian-crowned") baseForm = "zacian";
  else if (poke.name === "zamazenta-crowned") baseForm = "zamazenta";
  if (!baseForm) return poke;
  return createPokemon(
    baseForm,
    poke.level,
    poke.uuid,
    poke.isShiny,
    poke.pokemonKnockedOut,
    poke.bisharpKnockedOut,
    poke.gender,
    poke.happiness,
    poke.affection
  );
};

const applyExperienceToParty = (
  party,
  pokedex,
  defeatedPokemon,
  { addHappiness = false, recordKnockOut = false } = {}
) => {
  let nextPokedex = pokedex;
  const isBisharp = defeatedPokemon.name === "bisharp";
  const newParty = party.map((poke, idx) => {
    const newExperience =
      poke.xp +
      experienceGain(
        defeatedPokemon.baseExperience,
        defeatedPokemon.level,
        poke.level
      );
    const nextLevelExperience = levelFormulas[poke.growthRate](poke.level + 1);
    const newLevel =
      newExperience >= nextLevelExperience ? poke.level + 1 : poke.level;

    let updated;
    if (newLevel > poke.level) {
      const evolutionName = checkEvolve(poke, newLevel);
      if (evolutionName) {
        const evolution = pokesByName[evolutionName];
        nextPokedex = addToPokedex(nextPokedex, evolution.id, true);
        const evolved = createPokemon(
          evolution.name,
          newLevel,
          poke.uuid,
          poke.isShiny,
          poke.pokemonKnockedOut,
          poke.bisharpKnockedOut,
          poke.gender,
          poke.happiness,
          poke.affection
        );
        updated = {
          ...poke,
          ...evolved,
          level: newLevel,
          xp: newExperience,
        };
      } else {
        updated = {
          ...poke,
          ...createPokemon(
            poke.name,
            newLevel,
            poke.uuid,
            poke.isShiny,
            poke.pokemonKnockedOut,
            poke.bisharpKnockedOut,
            poke.gender,
            poke.happiness,
            poke.affection
          ),
          level: newLevel,
          xp: newExperience,
        };
      }
    } else {
      updated = {
        ...poke,
        xp: newExperience,
      };
    }

    if (addHappiness) {
      updated.happiness = Math.min(255, updated.happiness + 1);
    }
    if (recordKnockOut && idx === 0) {
      updated.pokemonKnockedOut = updated.pokemonKnockedOut + 1 || 1;
      if (isBisharp) {
        updated.bisharpKnockedOut = updated.bisharpKnockedOut + 1 || 1;
      }
    }
    return updated;
  });

  return { party: newParty, pokedex: nextPokedex };
};

const applyCatchAttempt = (player, settings, pokemon) => {
  const { pokedex, party, bank, items } = player;
  const ballName = settings.ball;
  const ball = items.find((item) => item.name === ballName);
  if (!ball || ball.quantity <= 0) {
    return player;
  }

  const ballChance = ballChances[ball.name];
  const chance = catchChance(
    pokemon.captureRate,
    pokemon.currentHP,
    pokemon.maxHP,
    1,
    ballChance,
    pokemon.level
  );
  const randomNum = random(0, 100);
  const {
    newPokemon,
    repeatPokemon,
    shinyPokemon,
    legendaryPokemon,
    missingEvolutionPokemon,
  } = settings;
  const isCaught = pokedex.caught.has(pokemon.id);
  const isShiny = pokemon.isShiny;
  const isLegendary = catchLegendarySet.has(pokemon.name);
  // Could evolve into something the player hasn't caught yet.
  const hasMissingEvolution =
    missingEvolutionPokemon &&
    laterEvolutionIds(pokemon.name).some((id) => !pokedex.caught.has(id));

  if (
    !(
      (isShiny && shinyPokemon) ||
      (isCaught && repeatPokemon) ||
      (newPokemon && !isCaught) ||
      (isLegendary && legendaryPokemon) ||
      hasMissingEvolution
    )
  ) {
    return player;
  }

  let nextParty = party;
  let nextBank = bank;
  let nextPokedex = pokedex;
  if (randomNum <= chance) {
    if (party.length < 6) {
      nextParty = [...party, pokemon];
    } else {
      nextBank = appendToBank(bank, {
        ...pokemon,
        currentHP: pokemon.maxHP,
      });
    }
    nextPokedex = addToPokedex(pokedex, pokemon.id, true);
  } else {
    nextPokedex = addToPokedex(pokedex, pokemon.id, false);
  }

  const nextItems = items.map((item) =>
    item.name === ballName ? { ...item, quantity: item.quantity - 1 } : item
  );

  return {
    ...player,
    party: nextParty,
    bank: nextBank,
    pokedex: nextPokedex,
    items: nextItems,
  };
};

const applyMoveToHex = (player, battle, newHex) => {
  const hex = getHexDetails(newHex.q, newHex.r);
  if (!player.unlockedAreas.has(areaNameAt(hex.q, hex.r))) {
    return null;
  }

  const sameHex =
    player.currentHex.q === hex.q && player.currentHex.r === hex.r;

  if (hex.isTown) {
    const healedParty = player.party.map((poke) => {
      if (poke.name === "mimikyu-busted") {
        const disguised = createPokemon(
          "mimikyu-disguised",
          poke.level,
          poke.uuid,
          poke.isShiny,
          poke.pokemonKnockedOut,
          poke.bisharpKnockedOut,
          poke.gender,
          poke.happiness,
          poke.affection
        );
        return {
          ...poke,
          ...disguised,
          currentHP: disguised.maxHP,
        };
      }
      return {
        ...poke,
        currentHP: poke.maxHP,
      };
    });

    return {
      battle: {
        ...battle,
        pokemon: null,
        isTrainer: false,
        turn: 0,
        isComplete: false,
      },
      player: {
        ...player,
        isInTown: true,
        currentHex: sameHex ? player.currentHex : { q: hex.q, r: hex.r },
        party: healedParty,
      },
    };
  }

  const { caught } = player.pokedex;
  let newPokemon = getWildPokemon(hex);
  // if legendary and already caught, reroll
  while (legendaryNameSet.has(newPokemon.name) && caught.has(newPokemon.id)) {
    newPokemon = getWildPokemon(hex);
  }

  const nextPokedex = addToPokedex(player.pokedex, newPokemon.id, false);

  return {
    // A wild battle, even if the player walked out of a gym battle.
    battle: {
      ...battle,
      pokemon: [newPokemon],
      isTrainer: false,
      isComplete: false,
    },
    player: {
      ...player,
      isInTown: false,
      currentHex: sameHex ? player.currentHex : newHex,
      pokedex: nextPokedex,
    },
  };
};

// Computes the entire next { battle, player } state for a defeated enemy in one
// pass so a knockout triggers a single store update and save instead of 7-10.
const applyKnockout = (state, enemyPokemon) => {
  const { battle, settings } = state;
  let player = state.player;

  const coinReward = Math.floor(
    10 + 5 * Math.sqrt(enemyPokemon.level) * Math.log(enemyPokemon.level)
  );
  const { party: nextParty, pokedex: nextPokedex } = applyExperienceToParty(
    player.party,
    player.pokedex,
    enemyPokemon,
    { addHappiness: true, recordKnockOut: true }
  );
  const nextItems =
    enemyPokemon.name === "gimmighoul"
      ? addGimmighoulCoin(player.items)
      : player.items;

  player = {
    ...player,
    coins: player.coins + coinReward,
    party: nextParty,
    pokedex: nextPokedex,
    items: nextItems,
  };

  if (battle.isTrainer) {
    const battlePokemon = battle.pokemon;
    const newTrainerPokemon = battlePokemon.findIndex(
      (poke) => poke.currentHP > 0
    );
    if (newTrainerPokemon === -1) {
      return {
        handled: true,
        battle: {
          ...battle,
          pokemon: null,
          isTrainer: false,
          turn: 0,
          isComplete: true,
        },
        player,
      };
    }
    return {
      handled: true,
      battle: {
        ...battle,
        pokemon: [
          battlePokemon[newTrainerPokemon],
          ...battlePokemon.slice(0, newTrainerPokemon),
          ...battlePokemon.slice(newTrainerPokemon + 1),
        ],
      },
      player,
    };
  }

  if (player.catchingStatus === "ALL") {
    player = applyCatchAttempt(player, settings, enemyPokemon);
    const moved = applyMoveToHex(player, battle, player.currentHex);
    return {
      handled: true,
      battle: moved ? moved.battle : battle,
      player: moved ? moved.player : player,
    };
  }

  return { handled: false, battle, player };
};

const useGameStore = createBatchableStore(
  persist(
    (set, get) => {
      const setDeferred = (updater) => {
        deferNextSave = true;
        try {
          set(updater);
        } finally {
          deferNextSave = false;
        }
      };

      return {
        ...createInitialData(),
        attemptCatch: (pokemon) => {
          set((state) => {
            const nextPlayer = applyCatchAttempt(
              state.player,
              state.settings,
              pokemon
            );
            if (nextPlayer === state.player) return state;
            return { player: nextPlayer };
          });
        },
        updateCurrentHex: (newHex) => {
          set((state) => {
            const moved = applyMoveToHex(state.player, state.battle, newHex);
            if (!moved) return state;
            return moved;
          });
        },
        updateParty: (newParty) => {
          set((state) => ({
            player: {
              ...state.player,
              party: newParty,
            },
          }));
        },
        updateBank: (newBank) => {
          set((state) => ({
            player: {
              ...state.player,
              bank: newBank,
            },
          }));
        },
        updateCoins: (newCoins) => {
          set((state) => ({
            player: {
              ...state.player,
              coins: newCoins,
            },
          }));
        },
        updateItems: (newItems) => {
          set((state) => ({
            player: {
              ...state.player,
              items: newItems,
            },
          }));
        },
        updatePokedex: (newPokedex) => {
          set((state) => ({
            player: {
              ...state.player,
              pokedex: newPokedex,
            },
          }));
        },
        updateEvent: (event, value) => {
          set((state) => ({
            events: {
              ...state.events,
              [event]: value,
            },
          }));
        },
        updateBattle: (payload) => {
          set((state) => ({
            battle: {
              ...state.battle,
              ...payload,
            },
          }));
        },
        updatePlayer: (payload) => {
          set((state) => ({
            player: {
              ...state.player,
              ...payload,
            },
          }));
        },
        swapPokemon: (uuid1, place1, uuid2, place2) => {
          // swaps pokemon, may swap between just party, just bank, or party and bank
          const state = get();
          const { isInTown, party, bank } = state.player;
          const battleLength = state.battle.pokemon?.length || 0;
          if (!isInTown || battleLength !== 0) return;

          if (place1 === "party" && place2 === "party") {
            const idx1 = party.findIndex((poke) => poke.uuid === uuid1);
            const idx2 = party.findIndex((poke) => poke.uuid === uuid2);
            if (idx1 === -1 || idx2 === -1) return;
            const newParty = [...party];
            newParty[idx1] = party[idx2];
            newParty[idx2] = party[idx1];
            set((s) => ({ player: { ...s.player, party: newParty } }));
          } else if (place1 === "bank" && place2 === "bank") {
            const idx1 = bank.findIndex((poke) => poke.uuid === uuid1);
            const idx2 = bank.findIndex((poke) => poke.uuid === uuid2);
            if (idx1 === -1 || idx2 === -1) return;
            const newBank = [...bank];
            newBank[idx1] = bank[idx2];
            newBank[idx2] = bank[idx1];
            set((s) => ({ player: { ...s.player, bank: newBank } }));
          } else if (place1 === "party" && place2 === "bank") {
            const idx1 = party.findIndex((poke) => poke.uuid === uuid1);
            const idx2 = bank.findIndex((poke) => poke.uuid === uuid2);
            if (idx1 === -1 || idx2 === -1) return;
            const newParty = [...party];
            const newBank = [...bank];
            newParty[idx1] = bank[idx2];
            newBank[idx2] = revertBankForm(party[idx1]);
            set((s) => ({
              player: { ...s.player, party: newParty, bank: newBank },
            }));
          } else if (place1 === "bank" && place2 === "party") {
            const idx1 = bank.findIndex((poke) => poke.uuid === uuid1);
            const idx2 = party.findIndex((poke) => poke.uuid === uuid2);
            if (idx1 === -1 || idx2 === -1) return;
            const newParty = [...party];
            const newBank = [...bank];
            newBank[idx1] = party[idx2];
            newParty[idx2] = revertBankForm(bank[idx1]);
            set((s) => ({
              player: { ...s.player, party: newParty, bank: newBank },
            }));
          }
        },
        releasePokemon: (uuid) => {
          set((state) => {
            const { bank, party, pokedex } = state.player;
            const idx = bank.findIndex((poke) => poke.uuid === uuid);
            if (idx === -1) return state;
            const releasedPokemon = bank[idx];
            const newBank = [...bank];
            newBank.splice(idx, 1);
            const { party: newParty, pokedex: nextPokedex } =
              applyExperienceToParty(party, pokedex, releasedPokemon);
            return {
              player: {
                ...state.player,
                bank: newBank,
                party: newParty,
                pokedex: nextPokedex,
              },
            };
          });
        },
        updateExperience: (pokemon) => {
          set((state) => {
            const { party, pokedex } = applyExperienceToParty(
              state.player.party,
              state.player.pokedex,
              pokemon
            );
            return {
              player: {
                ...state.player,
                party,
                pokedex,
              },
            };
          });
        },
        updateHappiness: () => {
          set((state) => ({
            player: {
              ...state.player,
              party: state.player.party.map((poke) => ({
                ...poke,
                happiness: Math.min(255, poke.happiness + 1),
              })),
            },
          }));
        },
        updateKnockedOut: (pokemon) => {
          set((state) => {
            const party = state.player.party;
            const leadPokemon = party[0];
            const updatedLead =
              pokemon === "bisharp"
                ? {
                    ...leadPokemon,
                    pokemonKnockedOut: leadPokemon.pokemonKnockedOut + 1 || 1,
                    bisharpKnockedOut: leadPokemon.bisharpKnockedOut + 1 || 1,
                  }
                : {
                    ...leadPokemon,
                    pokemonKnockedOut: leadPokemon.pokemonKnockedOut + 1 || 1,
                  };
            return {
              player: {
                ...state.player,
                party: [updatedLead, ...party.slice(1)],
              },
            };
          });
        },
        applyItemOnPokemon: (item, uuid, place) => {
          set((state) => {
            const list = state.player[place];
            const idx = list.findIndex((poke) => poke.uuid === uuid);
            const items = state.player.items;
            const itemIndex = items.findIndex((i) => i.name === item.name);
            if (idx === -1 || itemIndex === -1) return state;

            const pokemon = list[idx];
            if (
              item.type !== "evolution-item" ||
              items[itemIndex].quantity < 0
            ) {
              return state;
            }
            const basePokemon = pokesById[pokemon.id];
            const evolutionName = checkEvolve(
              basePokemon,
              null,
              null,
              item.slug
            );
            const itemsNeeded = evolutionName === "gholdengo" ? 999 : 1;
            if (!evolutionName || items[itemIndex].quantity < itemsNeeded) {
              return state;
            }

            const evolution = pokesByName[evolutionName];
            const newPokemon = createPokemon(
              evolution.name,
              pokemon.level,
              pokemon.uuid,
              pokemon.isShiny,
              pokemon.pokemonKnockedOut,
              pokemon.bisharpKnockedOut,
              pokemon.gender,
              pokemon.happiness,
              pokemon.affection
            );
            const newPlace = [...list];
            newPlace[idx] = {
              ...pokemon,
              ...newPokemon,
            };
            const newItems = [...items];
            const remaining = newItems[itemIndex].quantity - itemsNeeded;
            if (remaining <= 0) {
              newItems.splice(itemIndex, 1);
            } else {
              newItems[itemIndex] = {
                ...newItems[itemIndex],
                quantity: remaining,
              };
            }
            const nextPokedex = addToPokedex(
              state.player.pokedex,
              evolution.id,
              true
            );
            return {
              player: {
                ...state.player,
                [place]: newPlace,
                items: newItems,
                pokedex: nextPokedex,
              },
            };
          });
        },
        updateClickMultiplier: (multiplier) => {
          set({ clickMultiplier: multiplier });
        },
        handleClick: () => {
          const state = get();
          const { battle, player } = state;
          const { pokemon } = battle;
          if (!pokemon) {
            return;
          }

          const enemyPokemon = pokemon[0];
          if (enemyPokemon.currentHP === 0) {
            const ko = applyKnockout(state, enemyPokemon);
            if (ko.handled) {
              set({ battle: ko.battle, player: ko.player });
              return;
            }
            // Fall through with updated rewards if catchingStatus !== "ALL"
            set({ battle: ko.battle, player: ko.player });
          }

          const currentState = get();
          const clickMultiplier = currentState.clickMultiplier || 1;
          const currentEnemy = currentState.battle.pokemon[0];
          const currentLead = currentState.player.party[0];
          const dmgDealt =
            (clickMultiplier / 10) *
            calcDamage(
              currentLead.level,
              Math.max(currentLead.attack, currentLead.spAttack),
              20,
              currentLead.attack > currentLead.spAttack
                ? currentEnemy.defense
                : currentEnemy.spDefense,
              1,
              1
            );
          const newEnemyHP = Math.max(currentEnemy.currentHP - dmgDealt, 0);
          const newEnemyPokemon = {
            ...currentEnemy,
            currentHP: newEnemyHP,
          };
          const newPokemon = [
            newEnemyPokemon,
            ...currentState.battle.pokemon.slice(1),
          ];
          const patch = {
            battle: {
              ...currentState.battle,
              pokemon: newPokemon,
            },
          };
          if (!currentState.clickMultiplier) {
            patch.clickMultiplier = 1;
          }
          setDeferred(patch);
          if (currentEnemy.currentHP > 0) {
            showHit({
              target: "enemy",
              damage: dmgDealt,
              critical: false,
              source: "click",
            });
          }
        },
        handleTurn: (initiative) => {
          const isPlayerTurn = initiative === "player";
          const state = get();
          const { battle, player } = state;
          const battlePokemon = battle.pokemon;
          if (!battlePokemon) {
            return;
          }

          const { party } = player;
          const enemyPokemon = battlePokemon[0];

          if (party[0].currentHP === 0) {
            const newLeadPokemon = party.findIndex(
              (poke) => poke.currentHP > 0
            );
            if (newLeadPokemon === -1) {
              const moved = applyMoveToHex(player, battle, homeHex);
              if (moved) set(moved);
              return;
            }
            set({
              player: {
                ...player,
                party: [
                  party[newLeadPokemon],
                  ...party.slice(0, newLeadPokemon),
                  ...party.slice(newLeadPokemon + 1),
                ],
              },
            });
            return;
          }

          if (enemyPokemon.currentHP === 0) {
            const ko = applyKnockout(state, enemyPokemon);
            if (ko.handled) {
              set({ battle: ko.battle, player: ko.player });
              return;
            }
            set({ battle: ko.battle, player: ko.player });
          }

          const currentState = get();
          const currentBattle = currentState.battle;
          const currentPlayer = currentState.player;
          const currentParty = currentPlayer.party;
          let playerPokemon = currentParty[0];
          const activeEnemy = currentBattle.pokemon[0];

          if (isPlayerTurn) {
            const criticalAttack = random(0, 25) === 0 ? 1.5 : 1;
            const dmgDealt =
              calcDamage(
                playerPokemon.level,
                Math.max(playerPokemon.attack, playerPokemon.spAttack),
                20,
                playerPokemon.attack > playerPokemon.spAttack
                  ? activeEnemy.defense
                  : activeEnemy.spDefense,
                1,
                1
              ) * criticalAttack;

            let nextPlayer = null;
            if (
              playerPokemon.name === "aegislash-shield" &&
              criticalAttack === 1.5
            ) {
              const newPokemon = createPokemon(
                "aegislash-blade",
                playerPokemon.level,
                playerPokemon.uuid,
                playerPokemon.isShiny,
                playerPokemon.pokemonKnockedOut,
                playerPokemon.bisharpKnockedOut,
                playerPokemon.gender,
                playerPokemon.happiness,
                playerPokemon.affection
              );
              const updatedLead = {
                ...playerPokemon,
                ...newPokemon,
                currentHP: playerPokemon.currentHP,
              };
              nextPlayer = {
                ...currentPlayer,
                party: [updatedLead, ...currentParty.slice(1)],
                pokedex: addToPokedex(
                  currentPlayer.pokedex,
                  newPokemon.id,
                  true
                ),
              };
            }

            const nextBattle = {
              ...currentBattle,
              turn: currentBattle.turn + 1,
              pokemon: [
                {
                  ...activeEnemy,
                  currentHP: Math.max(activeEnemy.currentHP - dmgDealt, 0),
                },
                ...currentBattle.pokemon.slice(1),
              ],
            };

            if (nextPlayer) {
              set({ battle: nextBattle, player: nextPlayer });
            } else {
              setDeferred({ battle: nextBattle });
            }

            showHit({
              target: "enemy",
              damage: dmgDealt,
              critical: criticalAttack > 1,
              source: "turn",
            });
          } else {
            const criticalDefense = random(0, 25) === 0 ? 1.5 : 1;
            const dmgTaken =
              calcDamage(
                activeEnemy.level,
                Math.max(activeEnemy.attack, activeEnemy.spAttack),
                20,
                activeEnemy.attack > activeEnemy.spAttack
                  ? playerPokemon.defense
                  : playerPokemon.spDefense,
                1,
                1
              ) / criticalDefense;

            let nextPokedex = currentPlayer.pokedex;
            let formChanged = false;
            if (
              playerPokemon.name === "aegislash-blade" &&
              initiative === undefined &&
              criticalDefense === 1.5
            ) {
              const newPokemon = createPokemon(
                "aegislash-shield",
                playerPokemon.level,
                playerPokemon.uuid,
                playerPokemon.isShiny,
                playerPokemon.pokemonKnockedOut,
                playerPokemon.bisharpKnockedOut,
                playerPokemon.gender,
                playerPokemon.happiness,
                playerPokemon.affection
              );
              nextPokedex = addToPokedex(nextPokedex, newPokemon.id, true);
              playerPokemon = newPokemon;
              formChanged = true;
            }
            if (
              initiative === undefined &&
              dmgTaken > 0 &&
              playerPokemon.name === "mimikyu-disguised"
            ) {
              const newPokemon = createPokemon(
                "mimikyu-busted",
                playerPokemon.level,
                playerPokemon.uuid,
                playerPokemon.isShiny,
                playerPokemon.pokemonKnockedOut,
                playerPokemon.bisharpKnockedOut,
                playerPokemon.gender,
                playerPokemon.happiness,
                playerPokemon.affection
              );
              nextPokedex = addToPokedex(nextPokedex, newPokemon.id, true);
              playerPokemon = newPokemon;
              formChanged = true;
            }

            const newPlayerHP = Math.max(playerPokemon.currentHP - dmgTaken, 0);
            const updatedLead = {
              ...playerPokemon,
              currentHP:
                newPlayerHP > 0
                  ? Math.min(playerPokemon.maxHP, newPlayerHP)
                  : 0,
            };
            const nextPlayer = {
              ...currentPlayer,
              party: [updatedLead, ...currentParty.slice(1)],
              pokedex: nextPokedex,
            };

            if (formChanged) {
              set({ player: nextPlayer });
            } else {
              setDeferred({ player: nextPlayer });
            }

            showHit({
              target: "player",
              damage: dmgTaken,
              critical: false,
              source: "turn",
            });
          }
        },
      };
    },
    {
      name: "pokeclicker",
      storage,
      version: SAVE_VERSION,
      partialize: (state) => pickSaveData(state),
      // Version 0 saves have the same shape as version 1.
      migrate: (persistedState) => persistedState,
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...withDefaults(persistedState),
      }),
    }
  )
);

// Runs `fn`, then saves and updates the screen once. Normally the game does
// both after every change; catching up on time away makes thousands of
// changes, and saving and re-rendering for each one would take seconds.
function batchUpdates(fn) {
  batching = true;
  batchBankCloned = false;
  try {
    return fn();
  } finally {
    batching = false;
    batchBankCloned = false;
    // Any change saves the current state and notifies every component.
    useGameStore.setState({});
  }
}

function pickSaveData(state) {
  return {
    battle: state.battle,
    player: state.player,
    clickMultiplier: state.clickMultiplier,
    events: state.events,
    settings: state.settings,
  };
}

// Returns only the persisted game fields (without store action functions).
function getSaveData() {
  return pickSaveData(useGameStore.getState());
}

// Loads a save from the cloud. If the data isn't a save, returns false and
// leaves the current game alone.
function loadSave(data) {
  if (!isValidSave(data)) {
    return false;
  }
  useGameStore.setState(withDefaults(data));
  return true;
}

// Function to update the Pokédex
function updatePokedex(id, isCaught) {
  useGameStore.setState((state) => {
    const nextPokedex = addToPokedex(state.player.pokedex, id, isCaught);
    if (nextPokedex === state.player.pokedex) return state;
    return {
      player: {
        ...state.player,
        pokedex: nextPokedex,
      },
    };
  });
}

// Function to unlock new game areas
function unlockArea(area) {
  useGameStore.setState((state) => {
    if (state.player.unlockedAreas.has(area)) return state;
    return {
      player: {
        ...state.player,
        unlockedAreas: new Set(state.player.unlockedAreas).add(area),
      },
    };
  });
}

// Function to update player badges
function updateBadges(badge) {
  useGameStore.setState((state) => {
    const areasToUnlock = BADGE_UNLOCKS[badge] ?? [];
    const hasBadge = state.player.badges.has(badge);
    const hasAllAreas = areasToUnlock.every((a) =>
      state.player.unlockedAreas.has(a)
    );
    if (hasBadge && hasAllAreas) return state;

    const unlockedAreas = hasAllAreas
      ? state.player.unlockedAreas
      : new Set(state.player.unlockedAreas);
    if (!hasAllAreas) {
      for (const area of areasToUnlock) {
        unlockedAreas.add(area);
      }
    }
    const badges = hasBadge
      ? state.player.badges
      : new Set(state.player.badges).add(badge);

    return {
      player: {
        ...state.player,
        unlockedAreas,
        badges,
      },
    };
  });
}

export {
  getSaveData,
  loadSave,
  unlockArea,
  updatePokedex,
  updateBadges,
  batchUpdates,
  flushPendingSave,
};
export default useGameStore;
