import { useSyncExternalStore } from "react";
import superjson from "superjson";
import { loadFirebase } from "@/config";
import useGameStore, { loadSave } from "@/hooks/useGameStore";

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

export default function useAuth() {
  const user = useSyncExternalStore(
    subscribeAuth,
    getAuthUser,
    getServerAuthUser
  );

  async function loadData() {
    const { db, doc, getDoc } = await loadFirebase();
    const dataDoc = doc(db, user.uid, user.uid);
    // read the data
    const docSnap = await getDoc(dataDoc);
    const data = docSnap.data();
    if (data) {
      loadSave(superjson.parse(data.data));
    }
  }

  async function saveData() {
    const { db, doc, setDoc } = await loadFirebase();
    const dataDoc = doc(db, user.uid, user.uid);
    const data = useGameStore.getState();
    await setDoc(
      dataDoc,
      { data: superjson.stringify(data) },
      { merge: true }
    );
  }

  return { user, loadData, saveData };
}
