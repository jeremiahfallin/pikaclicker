import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import superjson from "superjson";
import useGameStore, { getSaveData } from "@/hooks/useGameStore";
import { pokemon, startGame } from "@/test/helpers";

vi.mock("@/config", () => ({
  loadFirebase: vi.fn(),
}));

import { loadFirebase } from "@/config";
import { loadAccountSave, saveAccountSave } from "@/hooks/useAuth";

const makeFirebaseMock = ({
  getDocImpl = vi.fn(),
  setDocImpl = vi.fn().mockResolvedValue(undefined),
} = {}) => {
  const db = { __db: true };
  const doc = vi.fn((dbArg, col, id) => ({ db: dbArg, col, id }));
  loadFirebase.mockResolvedValue({
    db,
    doc,
    getDoc: getDocImpl,
    setDoc: setDocImpl,
  });
  return { db, doc, getDoc: getDocImpl, setDoc: setDocImpl };
};

beforeEach(() => {
  startGame();
  loadFirebase.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("account cloud saves", () => {
  it("requires a uid to save or load", async () => {
    expect(await saveAccountSave(null)).toMatchObject({
      ok: false,
      reason: "signed-out",
    });
    expect(await loadAccountSave(undefined)).toMatchObject({
      ok: false,
      reason: "signed-out",
    });
    expect(loadFirebase).not.toHaveBeenCalled();
  });

  it("saves only persisted game state to /{uid}/{uid}", async () => {
    startGame({ player: { party: [pokemon("bulbasaur", 10)], coins: 3210 } });
    const { db, doc, setDoc } = makeFirebaseMock();

    const result = await saveAccountSave("user-123");

    expect(result).toEqual({ ok: true });
    expect(doc).toHaveBeenCalledWith(db, "user-123", "user-123");
    const [, payload, options] = setDoc.mock.calls[0];
    expect(Object.keys(payload)).toEqual(["data"]);
    expect(options).toEqual({ merge: true });
    const parsed = superjson.parse(payload.data);
    expect(parsed.player.coins).toBe(3210);
    expect(parsed.handleClick).toBeUndefined();
  });

  it("loads an account save and updates the store", async () => {
    startGame({ player: { party: [pokemon("charmander", 14)], coins: 4567 } });
    const serialized = superjson.stringify(getSaveData());

    startGame({ player: { coins: 10 } });
    makeFirebaseMock({
      getDocImpl: vi.fn().mockResolvedValue({
        data: () => ({ data: serialized }),
      }),
    });

    const result = await loadAccountSave("user-123");

    expect(result).toEqual({ ok: true });
    expect(useGameStore.getState().player.coins).toBe(4567);
    expect(useGameStore.getState().player.party[0].name).toBe("charmander");
  });

  it("returns not-found when the account has no saved document", async () => {
    makeFirebaseMock({
      getDocImpl: vi.fn().mockResolvedValue({ data: () => undefined }),
    });

    expect(await loadAccountSave("user-123")).toMatchObject({
      ok: false,
      reason: "not-found",
    });
  });

  it("returns error cleanly when Firestore rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    makeFirebaseMock({
      setDocImpl: vi.fn().mockRejectedValue(new Error("network")),
      getDocImpl: vi.fn().mockRejectedValue(new Error("network")),
    });

    expect(await saveAccountSave("user-123")).toMatchObject({
      ok: false,
      reason: "error",
    });
    expect(await loadAccountSave("user-123")).toMatchObject({
      ok: false,
      reason: "error",
    });
  });
});
