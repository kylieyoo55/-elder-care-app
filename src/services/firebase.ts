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
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { FirebaseStorage, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { CalendarEvent, MedRoutine, MemberProfileOverride } from "../types";
import { LocationInfo } from "./location";

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const FAMILY_ROOM_ID =
  process.env.EXPO_PUBLIC_NTFY_TOPIC?.trim() || "eldercare-family-k7m9p4x2";

export const CAREGIVER_WEB_URL = "https://kylieyoo55.github.io/-elder-care-app/";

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
  try {
    const credential = await signInAnonymously(auth);
    return credential.user.uid;
  } catch {
    // Allow direct Firestore access using FAMILY_ROOM_ID even if Anonymous Auth is disabled
    return null;
  }
}

export async function uploadVoiceRecording(localUri: string): Promise<string | null> {
  if (!storage) return null;
  const uid = (await ensureSignedIn()) ?? FAMILY_ROOM_ID;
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
  await ensureSignedIn();
  await addDoc(collection(db, "families", FAMILY_ROOM_ID, "checkIns"), {
    note: params.note ?? "안부 확인",
    audioUrl: params.audioUrl ?? null,
    transcript: params.transcript ?? null,
    createdAtMs: Date.now(),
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
  await ensureSignedIn();
  await addDoc(collection(db, "families", FAMILY_ROOM_ID, "events"), {
    title: params.title,
    detail: params.detail,
    type: params.type,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });
  return true;
}

export type FamilyChatKind = "message" | "call" | "call_ended" | "sos" | "taxi" | "med" | "schedule" | "reply" | "busy";

export async function postFamilyChatMessage(params: {
  sender: string;
  role: "parent" | "family";
  kind: FamilyChatKind;
  text: string;
  callUrl?: string | null;
  roomId?: string | null;
  targetMemberId?: string | null;
  targetName?: string | null;
  location?: LocationInfo | null;
  destination?: string | null;
}): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await addDoc(collection(db, "families", FAMILY_ROOM_ID, "chat"), {
    sender: params.sender,
    role: params.role,
    kind: params.kind,
    text: params.text,
    ...(params.callUrl ? { callUrl: params.callUrl } : {}),
    ...(params.roomId ? { roomId: params.roomId } : {}),
    ...(params.targetMemberId ? { targetMemberId: params.targetMemberId } : {}),
    ...(params.targetName ? { targetName: params.targetName } : {}),
    ...(params.destination ? { destination: params.destination } : {}),
    ...(params.location
      ? {
          locationAddress: params.location.address,
          kakaoMapUrl: params.location.kakaoMapUrl,
          googleMapsUrl: params.location.googleMapsUrl,
        }
      : {}),
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });
  return true;
}

export async function setActiveFamilyCall(params: {
  isEmergency: boolean;
  contactId?: string;
  contactName: string;
  familyJoinUrl: string;
  roomId: string;
  location?: LocationInfo | null;
}): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "state", "activeCall"),
    {
      active: true,
      status: "ringing",
      direction: "toFamily",
      isEmergency: params.isEmergency,
      contactId: params.contactId ?? (params.isEmergency ? "emergency" : null),
      targetMemberId: params.isEmergency ? null : (params.contactId ?? null),
      contactName: params.contactName,
      familyJoinUrl: params.familyJoinUrl,
      roomId: params.roomId,
      locationAddress: params.location?.address ?? null,
      kakaoMapUrl: params.location?.kakaoMapUrl ?? null,
      googleMapsUrl: params.location?.googleMapsUrl ?? null,
      startedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export async function clearActiveFamilyCall(): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "state", "activeCall"),
    {
      active: false,
      status: "ended",
      endedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export interface ActiveFamilyCallState {
  active?: boolean;
  status?: string;
  direction?: "toFamily" | "toParent";
  contactId?: string | null;
  targetMemberId?: string | null;
  contactName?: string | null;
  roomId?: string;
  parentUrl?: string;
  familyJoinUrl?: string;
  callerId?: string;
  callerName?: string;
  isEmergency?: boolean;
}

export async function markActiveFamilyCallConnected(roomId?: string): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "state", "activeCall"),
    {
      status: "connected",
      answeredBy: "부모님",
      ...(roomId ? { roomId } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export function subscribeActiveFamilyCall(
  onState: (state: ActiveFamilyCallState) => void
): () => void {
  if (!db) return () => {};
  return onSnapshot(
    doc(db, "families", FAMILY_ROOM_ID, "state", "activeCall"),
    (snapshot) => {
      if (!snapshot.exists()) return;
      onState(snapshot.data() as ActiveFamilyCallState);
    },
    () => {}
  );
}

export async function setActiveFamilyTaxi(params: {
  destination: string;
  location?: LocationInfo | null;
}): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "state", "activeTaxi"),
    {
      active: true,
      destination: params.destination,
      locationAddress: params.location?.address ?? null,
      kakaoMapUrl: params.location?.kakaoMapUrl ?? null,
      googleMapsUrl: params.location?.googleMapsUrl ?? null,
      requestedAtMs: Date.now(),
      dispatch: null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export async function recordFamilyMedDone(kind: "insulin" | "medicine"): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "state", "todayMed"),
    {
      dateKey,
      lastKind: kind,
      lastDoneAtMs: Date.now(),
      ...(kind === "insulin" ? { insulinDoneAtMs: Date.now() } : { medicineDoneAtMs: Date.now() }),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export interface FamilyIncomingMessage {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
  type?: "reply" | "busy" | "taxi";
  plate?: string;
  eta?: string | null;
}

export function subscribeFamilyLatestMessage(
  onMessage: (msg: FamilyIncomingMessage) => void
): () => void {
  if (!db) return () => {};
  const msgRef = doc(db, "families", FAMILY_ROOM_ID, "messages", "latest");
  return onSnapshot(
    msgRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      if (!data?.id || !data?.content) return;
      onMessage({
        id: String(data.id),
        authorName: String(data.authorName || "가족"),
        content: String(data.content),
        timestamp: String(data.timestamp || new Date().toISOString()),
        type:
          data.type === "busy" || data.type === "taxi" || data.type === "reply"
            ? data.type
            : "reply",
        plate: data.plate ? String(data.plate) : undefined,
        eta: data.eta ? String(data.eta) : null,
      });
    },
    () => {
      // Ignore permission/offline errors quietly
    }
  );
}

export function subscribeFamilyActiveAlert(
  onAlert: (data: Record<string, unknown>) => void
): () => void {
  if (!db) return () => {};
  const alertRef = doc(db, "families", FAMILY_ROOM_ID, "alerts", "active");
  return onSnapshot(
    alertRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      onAlert(snapshot.data() as Record<string, unknown>);
    },
    () => {}
  );
}

export async function syncSchedulesToFirebase(items: CalendarEvent[]): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "schedules", "default"),
    { items, updatedAtMs: Date.now(), updatedAt: serverTimestamp() },
    { merge: true }
  );
  return true;
}

export async function fetchSchedulesFromFirebase(): Promise<CalendarEvent[] | null> {
  if (!db) return null;
  await ensureSignedIn();
  const snapshot = await getDoc(doc(db, "families", FAMILY_ROOM_ID, "schedules", "default"));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return Array.isArray(data?.items) ? (data.items as CalendarEvent[]) : null;
}

export function subscribeSchedulesFromFirebase(
  onItems: (items: CalendarEvent[]) => void
): () => void {
  if (!db) return () => {};
  const schedRef = doc(db, "families", FAMILY_ROOM_ID, "schedules", "default");
  return onSnapshot(
    schedRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      if (Array.isArray(data?.items)) {
        onItems(data.items as CalendarEvent[]);
      }
    },
    () => {}
  );
}

export async function syncMedRoutinesToFirebase(items: MedRoutine[]): Promise<boolean> {
  if (!db) return false;
  await ensureSignedIn();
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "medications", "routines"),
    { items, updatedAtMs: Date.now(), updatedAt: serverTimestamp() },
    { merge: true }
  );
  return true;
}

export async function fetchMedRoutinesFromFirebase(): Promise<MedRoutine[] | null> {
  if (!db) return null;
  await ensureSignedIn();
  const snapshot = await getDoc(doc(db, "families", FAMILY_ROOM_ID, "medications", "routines"));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return Array.isArray(data?.items) ? (data.items as MedRoutine[]) : null;
}

export function subscribeMedRoutinesFromFirebase(
  onItems: (items: MedRoutine[]) => void
): () => void {
  if (!db) return () => {};
  const medRef = doc(db, "families", FAMILY_ROOM_ID, "medications", "routines");
  return onSnapshot(
    medRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      if (Array.isArray(data?.items)) {
        onItems(data.items as MedRoutine[]);
      }
    },
    () => {}
  );
}

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  memberId?: string;
}

export async function fetchFamilyPushSubscriptions(
  targetMemberId?: string
): Promise<StoredPushSubscription[]> {
  if (!db) return [];
  await ensureSignedIn();
  const snap = await getDocs(collection(db, "families", FAMILY_ROOM_ID, "pushSubs"));
  const subs: StoredPushSubscription[] = [];
  snap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const keys = data.keys as { p256dh?: string; auth?: string } | undefined;
    const memberId = typeof data.memberId === "string" ? data.memberId : undefined;
    if (targetMemberId && memberId && memberId !== targetMemberId) return;
    if (targetMemberId && !memberId) return;
    if (typeof data.endpoint === "string" && keys?.p256dh && keys?.auth) {
      subs.push({
        endpoint: data.endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
        ...(memberId ? { memberId } : {}),
      });
    }
  });
  return subs;
}

export async function removeExpiredPushSubscriptions(endpoints: string[]): Promise<void> {
  if (!db || endpoints.length === 0) return;
  const expiredSet = new Set(endpoints);
  await ensureSignedIn();
  const snap = await getDocs(collection(db, "families", FAMILY_ROOM_ID, "pushSubs"));
  const removals: Array<Promise<void>> = [];
  snap.forEach((d) => {
    const ep = d.data()?.endpoint;
    if (typeof ep === "string" && expiredSet.has(ep)) {
      removals.push(deleteDoc(d.ref));
    }
  });
  await Promise.allSettled(removals);
}

export async function fetchFamilyExpoPushTokens(targetMemberId?: string): Promise<string[]> {
  if (!db) return [];
  await ensureSignedIn();
  const snap = await getDocs(collection(db, "families", FAMILY_ROOM_ID, "expoPushSubs"));
  const tokens: string[] = [];
  snap.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const token = data?.token;
    const memberId = typeof data?.memberId === "string" ? data.memberId : undefined;
    if (targetMemberId && memberId && memberId !== targetMemberId) return;
    if (targetMemberId && !memberId) return;
    if (typeof token === "string" && token.startsWith("ExponentPushToken")) {
      tokens.push(token);
    }
  });
  return tokens;
}

export function subscribeFamilyMemberProfiles(
  onProfiles: (profiles: Record<string, MemberProfileOverride>) => void
): () => void {
  if (!db) return () => {};
  const profRef = doc(db, "families", FAMILY_ROOM_ID, "profiles", "members");
  return onSnapshot(
    profRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Record<string, unknown>;
      const result: Record<string, MemberProfileOverride> = {};
      for (const id of ["yeseul", "bora", "jaekwon"]) {
        const entry = data[id];
        if (entry && typeof entry === "object") {
          const obj = entry as Record<string, unknown>;
          result[id] = {
            ...(typeof obj.photoDataUrl === "string" && obj.photoDataUrl ? { photoDataUrl: obj.photoDataUrl } : {}),
            ...(typeof obj.timeZone === "string" && obj.timeZone ? { timeZone: obj.timeZone } : {}),
            ...(typeof obj.locationLabel === "string" && obj.locationLabel ? { locationLabel: obj.locationLabel } : {}),
            ...(typeof obj.sleepEnabled === "boolean" ? { sleepEnabled: obj.sleepEnabled } : {}),
            ...(typeof obj.sleepStartHour === "number" ? { sleepStartHour: obj.sleepStartHour } : {}),
            ...(typeof obj.sleepEndHour === "number" ? { sleepEndHour: obj.sleepEndHour } : {}),
          };
        }
      }
      onProfiles(result);
    },
    () => {}
  );
}

export { app, auth, db, storage };
