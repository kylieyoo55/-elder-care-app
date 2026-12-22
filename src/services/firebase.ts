import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  // @ts-ignore: getReactNativePersistence is exported in React Native bundle of firebase/auth
  getReactNativePersistence,
  getAuth,
  initializeAuth,
  signInAnonymously,
} from "firebase/auth";
import {
  Firestore,
  addDoc,
  collection,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { FirebaseStorage, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { CalendarEvent } from "../types";

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  const isNewApp = getApps().length === 0;
  app = isNewApp ? initializeApp(firebaseConfig) : getApp();
  auth =
    isNewApp && Platform.OS !== "web"
      ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })
      : getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
}

export async function ensureSignedIn(): Promise<string | null> {
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser.uid;
  const credential = await signInAnonymously(auth);
  return credential.user.uid;
}

export async function uploadVoiceRecording(localUri: string): Promise<string | null> {
  if (!storage) return null;
  const uid = (await ensureSignedIn()) ?? "anonymous";
  const response = await fetch(localUri);
  const blob = await response.blob();
  const storageRef = ref(storage, `voices/${uid}/${Date.now()}.m4a`);
  await uploadBytes(storageRef, blob, { contentType: "audio/m4a" });
  return getDownloadURL(storageRef);
}

export async function saveCheckIn(params: {
  note?: string;
  audioUrl?: string | null;
  transcript?: string | null;
}): Promise<boolean> {
  if (!db) return false;
  const uid = (await ensureSignedIn()) ?? "anonymous";
  await addDoc(collection(db, "elders", uid, "checkIns"), {
    note: params.note ?? "안부 확인",
    audioUrl: params.audioUrl ?? null,
    transcript: params.transcript ?? null,
    createdAt: serverTimestamp(),
  });
  return true;
}

export async function logCaregiverEvent(params: {
  title: string;
  detail: string;
  type: "info" | "success" | "warning" | "danger";
}): Promise<boolean> {
  if (!db) return false;
  const uid = (await ensureSignedIn()) ?? "anonymous";
  await addDoc(collection(db, "elders", uid, "events"), {
    title: params.title,
    detail: params.detail,
    type: params.type,
    createdAt: serverTimestamp(),
  });
  return true;
}

export async function syncSchedulesToFirebase(items: CalendarEvent[]): Promise<boolean> {
  if (!db) return false;
  const uid = (await ensureSignedIn()) ?? "anonymous";
  await setDoc(
    doc(db, "elders", uid, "schedules", "default"),
    { items, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return true;
}

export async function fetchSchedulesFromFirebase(): Promise<CalendarEvent[] | null> {
  if (!db) return null;
  const uid = (await ensureSignedIn()) ?? "anonymous";
  const snapshot = await getDoc(doc(db, "elders", uid, "schedules", "default"));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return Array.isArray(data?.items) ? (data.items as CalendarEvent[]) : null;
}

export { app, auth, db, storage };
