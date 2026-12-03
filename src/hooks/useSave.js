import superjson from "superjson";
import { loadFirebase } from "@/config";
import { getSaveData, loadSave } from "@/hooks/useGameStore";

const SAVE_CODE_PART = /^[a-z]+$/;
// Matches the 1,000,000-character cap in firestore.rules (under Firestore's 1 MiB limit).
export const MAX_SAVE_CHARS = 1_000_000;

export function formatSaveCode(selectedPokemon) {
  if (!Array.isArray(selectedPokemon) || selectedPokemon.length !== 3) {
    return null;
  }
  const parts = selectedPokemon.map((name) =>
    typeof name === "string" ? name.trim().toLowerCase() : ""
  );
  if (parts.some((part) => !SAVE_CODE_PART.test(part))) {
    return null;
  }
  return parts.join("-");
}

export async function loadSaveCode(selectedPokemon) {
  const pokemonString = formatSaveCode(selectedPokemon);
  if (!pokemonString) {
    return {
      ok: false,
      reason: "invalid-code",
      message: "Please select 3 Pokémon first.",
    };
  }
  try {
    const { db, doc, getDoc } = await loadFirebase();
    const dataDoc = doc(db, "saves", pokemonString);
    const docSnap = await getDoc(dataDoc);
    const data = docSnap.data();
    if (!data || typeof data.data !== "string") {
      return {
        ok: false,
        reason: "not-found",
        message: "No save found for those 3 Pokémon.",
      };
    }
    const loaded = loadSave(superjson.parse(data.data));
    if (!loaded) {
      return {
        ok: false,
        reason: "invalid-save",
        message: "That save file appears to be invalid.",
      };
    }
    return { ok: true };
  } catch (error) {
    console.error("Failed to load save code", error);
    if (error?.code === "permission-denied") {
      return {
        ok: false,
        reason: "permission-denied",
        message:
          "Missing permissions to load saves. Make sure the Firestore rules have been deployed.",
      };
    }
    return {
      ok: false,
      reason: "error",
      message: "Could not load your save. Please try again.",
    };
  }
}

export async function saveSaveCode(selectedPokemon) {
  const pokemonString = formatSaveCode(selectedPokemon);
  if (!pokemonString) {
    return {
      ok: false,
      reason: "invalid-code",
      message: "Please select 3 Pokémon first.",
    };
  }
  try {
    const payload = superjson.stringify(getSaveData());
    if (payload.length > MAX_SAVE_CHARS) {
      return {
        ok: false,
        reason: "too-large",
        message:
          "Your save is too large to upload. Try releasing some Pokémon from your bank.",
      };
    }
    const { db, doc, setDoc } = await loadFirebase();
    const dataDoc = doc(db, "saves", pokemonString);
    await setDoc(dataDoc, { data: payload }, { merge: true });
    return { ok: true };
  } catch (error) {
    console.error("Failed to save game code", error);
    if (error?.code === "permission-denied") {
      return {
        ok: false,
        reason: "permission-denied",
        message:
          "Could not save to this code. It may be locked to another account, or Firestore rules need to be deployed.",
      };
    }
    if (error?.code === "invalid-argument") {
      return {
        ok: false,
        reason: "too-large",
        message:
          "Your save is too large to upload. Try releasing some Pokémon from your bank.",
      };
    }
    return {
      ok: false,
      reason: "error",
      message: "Could not save your game. Please try again.",
    };
  }
}

export default function useSave() {
  return { loadData: loadSaveCode, saveData: saveSaveCode };
}
