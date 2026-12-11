// src/context/AuthContext.jsx

import { createContext, useContext, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  getDocs,
  collection,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "../firebase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (currentUser) {
        const profileData = await loadOrCreateProfile(currentUser);
        const fullName = await findFullName(currentUser.email);
        setProfile(profileData ? { ...profileData, fullName } : profileData);
      } else {
        setProfile(null);
      }

      setLoading(false);
    });

    return unsubscribe;
  }, []);

  return (
    <AuthContext.Provider value={{ user, profile, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

async function loadOrCreateProfile(currentUser) {
  const ref = doc(db, "users", currentUser.uid);

  try {
    const snapshot = await getDoc(ref);

    if (snapshot.exists()) {
      return { id: snapshot.id, ...snapshot.data() };
    }

    // First login for this account — create the user record.
    // New accounts always start as developer. An admin promotes them in
    // Administration. (Firestore rules reject any other self-assigned role.)
    const newProfile = {
      email: currentUser.email,
      displayName: currentUser.email.split("@")[0],
      role: "developer",
      status: "active",
      createdAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);

    return { id: currentUser.uid, ...newProfile };
  } catch (err) {
    console.error("Failed to load or create user profile:", err);
    return null;
  }
}

// V2: the login record's displayName is usually just the email prefix.
// If Administration has a record with the same email and a real name, use it.
async function findFullName(email) {
  if (!email) return null;
  try {
    const snap = await getDocs(query(collection(db, "users"), where("email", "==", email)));
    const prefix = email.split("@")[0].toLowerCase();
    const named = snap.docs
      .map((d) => d.data().displayName || "")
      .find((n) => n && n.toLowerCase() !== prefix);
    return named || null;
  } catch (err) {
    console.error("Full name lookup failed:", err);
    return null;
  }
}

export function useAuth() {
  return useContext(AuthContext);
}