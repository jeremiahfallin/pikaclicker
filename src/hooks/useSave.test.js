import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import superjson from "superjson";
import useGameStore, { getSaveData } from "@/hooks/useGameStore";
import { pokemon, startGame } from "@/test/helpers";

vi.mock("@/config", () => ({
  loadFirebase: vi.fn(),
}));

import { loadFirebase } from "@/config";
import { formatSaveCode, loadSaveCode, saveSaveCode } from "@/hooks/useSave";

const makeFirebaseMock = ({
  getDocImpl = vi.fn(),
  setDocImpl = vi.fn().mockResolvedValue(undefined),
  currentUser = null,
} = {}) => {
  const db = { __db: true };
  const doc = vi.fn((dbArg, col, id) => ({ db: dbArg, col, id }));
  const getDoc = getDocImpl;
  const setDoc = setDocImpl;
  loadFirebase.mockResolvedValue({
    auth: { currentUser },
    db,
    doc,
    getDoc,
    setDoc,
  });
  return { db, doc, getDoc, setDoc };
};

beforeEach(() => {
  startGame();
  loadFirebase.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formatSaveCode", () => {
  it("formats 3 valid Pokémon names into a save code", () => {
    expect(formatSaveCode(["venusaur", "charizard", "blastoise"])).toBe(
      "venusaur-charizard-blastoise"
    );
    expect(formatSaveCode([" Venusaur ", "CHARIZARD", "blastoise"])).toBe(
      "venusaur-charizard-blastoise"
    );
  });

  it.each([
    ["all nulls", [null, null, null]],
    ["a missing slot", ["venusaur", null, "blastoise"]],
    ["empty strings", ["", "", ""]],
    ["fewer than 3 names", ["venusaur", "charizard"]],
    ["more than 3 names", ["venusaur", "charizard", "blastoise", "pikachu"]],
    ["a hyphenated name", ["mr-mime", "charizard", "blastoise"]],
    ["non-array input", "venusaur-charizard-blastoise"],
    ["null", null],
  ])("rejects %s", (_, input) => {
    expect(formatSaveCode(input)).toBeNull();
  });
});

describe("saveSaveCode", () => {
  it("rejects incomplete selections without contacting Firebase", async () => {
    const result = await saveSaveCode([null, null, null]);
    expect(result).toMatchObject({ ok: false, reason: "invalid-code" });
    expect(loadFirebase).not.toHaveBeenCalled();
  });

  it("saves the game while signed out without an owner field", async () => {
    startGame({
      player: {
        party: [pokemon("bulbasaur", 12)],
        coins: 2468,
        pokedex: { seen: [1], caught: [1] },
        badges: ["Grass"],
      },
    });
    const { db, doc, setDoc } = makeFirebaseMock({ currentUser: null });

    const result = await saveSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toEqual({ ok: true });
    expect(doc).toHaveBeenCalledWith(db, "saves", "venusaur-charizard-blastoise");
    expect(setDoc).toHaveBeenCalledTimes(1);
    const [docRef, payload, options] = setDoc.mock.calls[0];
    expect(docRef).toEqual({
      db,
      col: "saves",
      id: "venusaur-charizard-blastoise",
    });
    expect(Object.keys(payload)).toEqual(["data"]);
    expect(options).toEqual({ merge: true });

    const parsed = superjson.parse(payload.data);
    expect(parsed.player.coins).toBe(2468);
    expect(parsed.player.badges).toEqual(new Set(["Grass"]));
    expect(parsed.handleClick).toBeUndefined();
  });

  it("returns permission-denied when Firestore rejects the write", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error("Missing or insufficient permissions"), {
      code: "permission-denied",
    });
    makeFirebaseMock({ setDocImpl: vi.fn().mockRejectedValue(err) });

    const result = await saveSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "permission-denied" });
  });

  it("returns too-large without calling Firebase when payload exceeds rules limit", async () => {
    vi.spyOn(superjson, "stringify").mockReturnValue("x".repeat(1_000_001));

    const result = await saveSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "too-large" });
    expect(loadFirebase).not.toHaveBeenCalled();
  });

  it("returns too-large when Firestore reports invalid-argument", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error("Document exceeds 1 MiB"), {
      code: "invalid-argument",
    });
    makeFirebaseMock({ setDocImpl: vi.fn().mockRejectedValue(err) });

    const result = await saveSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "too-large" });
  });
});

describe("loadSaveCode", () => {
  it("rejects incomplete selections without contacting Firebase", async () => {
    const result = await loadSaveCode(["venusaur", null, "blastoise"]);
    expect(result).toMatchObject({ ok: false, reason: "invalid-code" });
    expect(loadFirebase).not.toHaveBeenCalled();
  });

  it("loads a saved game while signed out", async () => {
    startGame({
      player: {
        party: [pokemon("pikachu", 18)],
        coins: 9999,
        pokedex: { seen: [25], caught: [25] },
        badges: ["Grass", "Fire"],
      },
    });
    const serialized = superjson.stringify(getSaveData());

    startGame({ player: { coins: 100 } });
    const { db, doc } = makeFirebaseMock({
      currentUser: null,
      getDocImpl: vi.fn().mockResolvedValue({
        data: () => ({ data: serialized }),
      }),
    });

    const result = await loadSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toEqual({ ok: true });
    expect(doc).toHaveBeenCalledWith(db, "saves", "venusaur-charizard-blastoise");
    expect(useGameStore.getState().player.coins).toBe(9999);
    expect(useGameStore.getState().player.party[0].name).toBe("pikachu");
    expect(useGameStore.getState().player.badges).toEqual(
      new Set(["Grass", "Fire"])
    );
  });

  it("returns not-found when no document exists for the code", async () => {
    makeFirebaseMock({
      getDocImpl: vi.fn().mockResolvedValue({ data: () => undefined }),
    });

    const result = await loadSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "not-found" });
  });

  it("returns invalid-save and preserves current game when save shape is invalid", async () => {
    startGame({ player: { coins: 555 } });
    makeFirebaseMock({
      getDocImpl: vi.fn().mockResolvedValue({
        data: () => ({ data: superjson.stringify({ notASave: true }) }),
      }),
    });

    const result = await loadSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "invalid-save" });
    expect(useGameStore.getState().player.coins).toBe(555);
  });

  it("returns permission-denied when Firestore rejects the read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(
      new Error("Request failed with error: Missing or insufficient permissions."),
      { code: "permission-denied" }
    );
    makeFirebaseMock({ getDocImpl: vi.fn().mockRejectedValue(err) });

    const result = await loadSaveCode(["venusaur", "charizard", "blastoise"]);

    expect(result).toMatchObject({ ok: false, reason: "permission-denied" });
  });
});
