import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MedPerson, MedRoutine } from "../types";
import {
  fetchMedRoutinesFromFirebase,
  isFirebaseConfigured,
  subscribeMedRoutinesFromFirebase,
  syncMedRoutinesToFirebase,
} from "./firebase";
import { toDateKey } from "./schedule";

const STORAGE_KEY = "@elder_care_med_routines_v1";

export function sortMedRoutines(items: MedRoutine[]): MedRoutine[] {
  return [...items].sort((a, b) => a.time.localeCompare(b.time));
}

export function isRoutineTakenToday(item: MedRoutine, now: Date = new Date()): boolean {
  return item.lastTakenDate === toDateKey(now);
}

export function getPersonLabel(person: MedPerson): string {
  return person === "mom" ? "엄마" : "아빠";
}

/**
 * Finds the most relevant upcoming or currently-due uncompleted medication routine today.
 */
export function findNextPendingRoutine(
  items: MedRoutine[],
  now: Date = new Date(),
  kindFilter?: "insulin" | "medicine"
): MedRoutine | null {
  const today = toDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const pending = sortMedRoutines(items).filter(
    (item) =>
      item.lastTakenDate !== today && (!kindFilter || item.kind === kindFilter)
  );
  if (pending.length === 0) return null;

  let best: MedRoutine = pending[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const item of pending) {
    const [h, m] = item.time.split(":").map(Number);
    const itemMin = (Number.isNaN(h) ? 8 : h) * 60 + (Number.isNaN(m) ? 0 : m);
    const diff = itemMin - nowMinutes;
    const score =
      diff >= -120 && diff <= 0
        ? Math.abs(diff)
        : diff > 0
          ? diff + 150
          : Math.abs(diff) + 1000;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/**
 * Parses a Korean spoken medication routine like:
 * - "엄마 아침 8시 노보래피드 인슐린 10단위"
 * - "아빠 저녁 7시 반 혈압약 식후 1알"
 */
export function parseVoiceMedRoutine(raw: string): Omit<MedRoutine, "id"> {
  let text = raw.trim();
  let person: MedPerson = /아빠|아버지|아버님/.test(text) ? "dad" : "mom";
  const kind: "insulin" | "medicine" = /인슐린|주사|노보|란투스|트레시바|휴마로그/.test(text)
    ? "insulin"
    : person === "dad"
      ? "medicine"
      : /약|혈압|당뇨약|알약|비타민/.test(text)
        ? "medicine"
        : "insulin";

  if (/엄마|어머니|어머님/.test(text)) person = "mom";

  let hour = 8;
  let minute = 0;
  const tm = text.match(/(새벽|아침|오전|낮|오후|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*반)?/);
  if (tm) {
    const period = tm[1] || "";
    let h = Number(tm[2]);
    minute = tm[3] ? Number(tm[3]) : /반/.test(tm[0]) ? 30 : 0;
    if ((period === "오후" || period === "저녁" || period === "밤" || period === "낮") && h < 12) {
      h += 12;
    } else if ((period === "아침" || period === "오전" || period === "새벽") && h === 12) {
      h = 0;
    }
    hour = Math.max(0, Math.min(23, h));
    text = text.replace(tm[0], " ");
  } else if (/저녁|밤/.test(text)) {
    hour = 19;
  } else if (/점심|낮/.test(text)) {
    hour = 12;
  }

  const dosageParts: string[] = [];
  const unitMatch = text.match(/(\d+(?:\.\d+)?\s*(?:단위|유닛|알|정|포|봉|mg|ml))/i);
  if (unitMatch) {
    dosageParts.push(unitMatch[1].trim());
    text = text.replace(unitMatch[0], " ");
  }
  const mealMatch = text.match(/(식전|식후|공복|취침\s*전)/);
  if (mealMatch) {
    dosageParts.push(mealMatch[1].trim());
    text = text.replace(mealMatch[0], " ");
  }

  const cleanedName = text
    .replace(/^(엄마|어머니|어머님|아빠|아버지|아버님)\s*/g, "")
    .replace(/(매일|하루에|맞아야\s*해|먹어야\s*해|복용|시간|등록해\s*줘|올려\s*줘)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const name = cleanedName || (kind === "insulin" ? "인슐린" : "복용 약");
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  return {
    person,
    kind,
    name,
    dosage: dosageParts.join(" · "),
    time,
    lastTakenDate: null,
    lastTakenAtMs: null,
  };
}

export function useMedRoutines() {
  const [routines, setRoutines] = useState<MedRoutine[]>([]);
  const routinesRef = useRef<MedRoutine[]>([]);

  const persist = useCallback((next: MedRoutine[]) => {
    const sorted = sortMedRoutines(next);
    routinesRef.current = sorted;
    setRoutines(sorted);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted)).catch(() => {});
    if (isFirebaseConfigured) syncMedRoutinesToFirebase(sorted).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && !cancelled) {
          const parsed = sortMedRoutines(JSON.parse(raw) as MedRoutine[]);
          routinesRef.current = parsed;
          setRoutines(parsed);
        }
      } catch {
        // ignore corrupted cache
      }
      if (isFirebaseConfigured) {
        try {
          const remote = await fetchMedRoutinesFromFirebase();
          if (remote && !cancelled) {
            const sorted = sortMedRoutines(remote);
            routinesRef.current = sorted;
            setRoutines(sorted);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted)).catch(() => {});
          }
        } catch {
          // offline
        }
      }
    })();

    const unsubscribe = isFirebaseConfigured
      ? subscribeMedRoutinesFromFirebase((remote) => {
          if (cancelled) return;
          const sorted = sortMedRoutines(remote);
          if (JSON.stringify(sorted) !== JSON.stringify(routinesRef.current)) {
            routinesRef.current = sorted;
            setRoutines(sorted);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted)).catch(() => {});
          }
        })
      : () => {};

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const addRoutine = useCallback(
    (input: Omit<MedRoutine, "id">): MedRoutine => {
      const created: MedRoutine = {
        id: `med-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ...input,
      };
      persist([...routinesRef.current, created]);
      return created;
    },
    [persist]
  );

  const markRoutineTaken = useCallback(
    (id: string, taken: boolean) => {
      const today = toDateKey(new Date());
      persist(
        routinesRef.current.map((r) =>
          r.id === id
            ? {
                ...r,
                lastTakenDate: taken ? today : null,
                lastTakenAtMs: taken ? Date.now() : null,
              }
            : r
        )
      );
    },
    [persist]
  );

  const removeRoutine = useCallback(
    (id: string) => {
      persist(routinesRef.current.filter((r) => r.id !== id));
    },
    [persist]
  );

  return { routines, addRoutine, markRoutineTaken, removeRoutine };
}
