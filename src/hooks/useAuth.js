import { useSyncExternalStore } from "react";
import superjson from "superjson";
import { loadFirebase } from "@/config";
import { getSaveData, loadSave } from "@/hooks/useGameStore";
import { MAX_SAVE_CHARS } from "@/hooks/useSave";

// Share one Firebase auth subscription across every component that calls
// useAuth (Layout and Settings) instead of subscribing twice.
let currentUser = null;
const authListeners = new Set();
let authInitialized = false;

function ensureAuthSubscription() {
  if (authInitialized) return;
  authInitialized = true;
  loadFirebase()
    .then(({ auth, onAuthStateChanged }) => {
      onAuthStateChanged(auth, (user) => {
        currentUser = user;
        authListeners.forEach((listener) => listener());
      });
    })
    .catch((error) => {
      authInitialized = false;
      console.error("Could not load Firebase", error);
    });
}

function subscribeAuth(listener) {
  authListeners.add(listener);
  ensureAuthSubscription();
  return () => {
    authListeners.delete(listener);
  };
}

const getAuthUser = () => currentUser;
const getServerAuthUser = () => null;

export async function loadAccountSave(uid) {
  if (!uid) {
    return {
      ok: false,
      reason: "signed-out",
      message: "Please sign in first.",
    };
  }
  try {
    const { db, doc, getDoc } = await loadFirebase();
    const dataDoc = doc(db, uid, uid);
    const docSnap = await getDoc(dataDoc);
    const data = docSnap.data();
    if (!data || typeof data.data !== "string") {
      return {
        ok: false,
        reason: "not-found",
        message: "No cloud save found for your account.",
      };
    }
    const loaded = loadSave(superjson.parse(data.data));
    if (!loaded) {
      return {
        ok: false,
        reason: "invalid-save",
        message: "Your cloud save appears to be invalid.",
      };
    }
    return { ok: true };
  } catch (error) {
    console.error("Failed to load cloud save", error);
    return {
      ok: false,
      reason: "error",
      message: "Could not load your cloud save. Please try again.",
    };
  }
}

export async function saveAccountSave(uid) {
  if (!uid) {
    return {
      ok: false,
      reason: "signed-out",
      message: "Please sign in first.",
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
    const dataDoc = doc(db, uid, uid);
    await setDoc(dataDoc, { data: payload }, { merge: true });
    return { ok: true };
  } catch (error) {
    console.error("Failed to save to cloud", error);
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
      message: "Could not save to the cloud. Please try again.",
    };
  }
}

export default function useAuth() {
  const user = useSyncExternalStore(
    subscribeAuth,
    getAuthUser,
    getServerAuthUser
  );

  return {
    user,
    loadData: () => loadAccountSave(user?.uid),
    saveData: () => saveAccountSave(user?.uid),
  };
}
