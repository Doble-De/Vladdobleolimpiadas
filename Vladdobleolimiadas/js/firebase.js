import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getDatabase, ref, onValue, set, push, remove, update } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { firebaseConfig, adminUid } from "./firebase-config.js";

const requiredConfig = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
export const isConfigured = requiredConfig.every((key) => {
  const value = firebaseConfig[key];
  return typeof value === "string" && value.length > 0 && !value.includes("REEMPLAZAR");
});

let app = null;
export let auth = null;
export let db = null;
if (isConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getDatabase(app);
}

export { adminUid, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, ref, onValue, set, push, remove, update };
