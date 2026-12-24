import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CalendarEvent, EventCategory } from "../types";
import {
  fetchSchedulesFromFirebase,
  isFirebaseConfigured,
  subscribeSchedulesFromFirebase,
  syncSchedulesToFirebase,
} from "./firebase";
import {
  deleteEventFromGoogleCalendar,
  fetchGoogleCalendarEvents,
  isGoogleCalendarConfigured,
  pushEventToGoogleCalendar,
} from "./googleCalendar";

const STORAGE_KEY = "@elder_care_events_v2";
const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

export const CATEGORY_META: Record<EventCategory, { emoji: string; color: string; label: string }> = {
  insulin: { emoji: "💉", color: "#10B981", label: "인슐린" },
  medicine: { emoji: "💊", color: "#3B82F6", label: "약" },
  hospital: { emoji: "🏥", color: "#F59E0B", label: "병원" },
  general: { emoji: "📌", color: "#8B5CF6", label: "일정" },
};

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatTimeShort(time: string | null): string {
  if (!time) return "하루종일";
  const [h, m] = time.split(":").map(Number);
  return `${h >= 12 ? "오후" : "오전"} ${h % 12 || 12}:${pad(m)}`;
}

export function formatTimeSpoken(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  return `${h >= 12 ? "오후" : "오전"} ${h % 12 || 12}시${m ? ` ${m}분` : ""}`;
}

export function formatDateKo(key: string, now: Date = new Date()): string {
  const target = parseDateKey(key);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  if (diff === 2) return "모레";
  return `${target.getMonth() + 1}월 ${target.getDate()}일 (${DAY_NAMES[target.getDay()]})`;
}

export function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.time ?? "00:00").localeCompare(b.time ?? "00:00");
  });
}

export function getNextEvent(events: CalendarEvent[], now: Date = new Date()): CalendarEvent | null {
  const todayKey = toDateKey(now);
  const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return (
    sortEvents(events).find(
      (e) =>
        !e.done &&
        (e.date > todayKey || (e.date === todayKey && (e.time === null || e.time >= nowTime)))
    ) ?? null
  );
}

export function findPendingMedEvent(
  events: CalendarEvent[],
  now: Date = new Date(),
  kind?: "insulin" | "medicine"
): CalendarEvent | null {
  const todayKey = toDateKey(now);
  return (
    sortEvents(events).find(
      (e) =>
        !e.done &&
        e.date === todayKey &&
        (e.category === "insulin" || e.category === "medicine") &&
        (!kind || e.category === kind)
    ) ?? null
  );
}

export interface ParsedSchedule {
  title: string;
  date: string;
  time: string | null;
  category: EventCategory;
}

/** 한국어 음성 문장("내일 오후 3시 병원 가야 해")을 일정으로 변환합니다. */
export function parseVoiceSchedule(raw: string, now: Date = new Date()): ParsedSchedule {
  let text = raw.trim();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(base);

  const md = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  const rel = text.match(/(\d{1,2})\s*일\s*(뒤|후)/);
  const wk = text.match(/(다음\s*주|담주|이번\s*주)?\s*([일월화수목금토])요일/);

  if (md) {
    target = new Date(base.getFullYear(), Number(md[1]) - 1, Number(md[2]));
    if (target < base) target.setFullYear(target.getFullYear() + 1);
    text = text.replace(md[0], " ");
  } else if (rel) {
    target.setDate(target.getDate() + Number(rel[1]));
    text = text.replace(rel[0], " ");
  } else if (/모레/.test(text)) {
    target.setDate(target.getDate() + 2);
    text = text.replace("모레", " ");
  } else if (/글피/.test(text)) {
    target.setDate(target.getDate() + 3);
    text = text.replace("글피", " ");
  } else if (/내일/.test(text)) {
    target.setDate(target.getDate() + 1);
    text = text.replace("내일", " ");
  } else if (/오늘/.test(text)) {
    text = text.replace("오늘", " ");
  } else if (wk) {
    const targetDow = DAY_NAMES.indexOf(wk[2]);
    const dow = base.getDay();
    if (wk[1] && /다음|담/.test(wk[1])) {
      const mondayOffset = (dow + 6) % 7;
      target.setDate(base.getDate() - mondayOffset + 7 + ((targetDow + 6) % 7));
    } else {
      target.setDate(base.getDate() + ((targetDow - dow + 7) % 7));
    }
    text = text.replace(wk[0], " ");
  }

  let time: string | null = null;
  const tm = text.match(/(오전|오후|아침|점심|저녁|밤|새벽)?\s*(\d{1,2})\s*시\s*(?:(반)|(\d{1,2})\s*분)?/);
  if (tm) {
    let hour = Number(tm[2]);
    const minute = tm[3] ? 30 : tm[4] ? Number(tm[4]) : 0;
    const period = tm[1];
    if (period === "오후" || period === "저녁" || period === "밤") {
      if (hour < 12) hour += 12;
    } else if (period === "점심") {
      if (hour < 11) hour += 12;
    } else if (!period && hour >= 1 && hour <= 6) {
      hour += 12; // "2시 병원" → 오후 2시로 해석
    }
    if (hour === 24) hour = 0;
    time = `${pad(hour % 24)}:${pad(minute)}`;
    text = text.replace(tm[0], " ");
  } else if (/아침/.test(raw)) {
    time = "08:00";
  } else if (/점심/.test(raw)) {
    time = "12:30";
  } else if (/저녁/.test(raw)) {
    time = "18:30";
  }

  let category: EventCategory = "general";
  if (/인슐린/.test(raw)) category = "insulin";
  else if (/약|복용|알약/.test(raw)) category = "medicine";
  else if (/병원|진료|의원|검진|정형외과|치과|내과|안과|한의원/.test(raw)) category = "hospital";

  let title = text
    .replace(/(일정|스케줄)(을|도|은|이)?/g, " ")
    .replace(/(올려|추가|등록|저장|넣어|적어|기록)\s*(해\s*)?(줘요?|주세요|줘)?/g, " ")
    .replace(/(있어요|있어|있습니다|있다|있는\s*날)/g, " ")
    .replace(/(가야\s*(해요?|돼요?|합니다|해)|해야\s*(해요?|돼요?|합니다|해)|예요|이에요|입니다)/g, " ")
    .replace(/[.,!?~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  title = title.replace(/^(에|은|는|이|가)\s+/, "").replace(/\s+(에|은|는)$/, "").trim();
  if (!title) title = raw.trim();

  return { title, date: toDateKey(target), time, category };
}

export function useEvents() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const eventsRef = useRef<CalendarEvent[]>([]);

  const persist = useCallback((next: CalendarEvent[]) => {
    eventsRef.current = next;
    setEvents(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
    if (isFirebaseConfigured) syncSchedulesToFirebase(next).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as CalendarEvent[];
          eventsRef.current = parsed;
          setEvents(parsed);
        }
      } catch {
        // ignore corrupted local data
      }
      if (isFirebaseConfigured) {
        try {
          const remote = await fetchSchedulesFromFirebase();
          if (remote && remote.length > 0 && !cancelled && remote[0]?.date) {
            eventsRef.current = remote;
            setEvents(remote);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(remote)).catch(() => {});
          }
        } catch {
          // offline: keep local data
        }
      }
      if (isGoogleCalendarConfigured) {
        try {
          const gEvents = await fetchGoogleCalendarEvents();
          if (gEvents.length > 0 && !cancelled) {
            const seen = new Set(eventsRef.current.map((e) => `${e.date}|${e.time ?? ""}|${e.title}`));
            const additions = gEvents.filter((g) => !seen.has(`${g.date}|${g.time ?? ""}|${g.title}`));
            if (additions.length > 0) {
              const merged = sortEvents([...eventsRef.current, ...additions]);
              eventsRef.current = merged;
              setEvents(merged);
              AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged)).catch(() => {});
              if (isFirebaseConfigured) syncSchedulesToFirebase(merged).catch(() => {});
            }
          }
        } catch {
          // ignore Google Calendar fetch errors
        }
      }
    })();

    const unsubscribe = isFirebaseConfigured
      ? subscribeSchedulesFromFirebase((remote) => {
          if (cancelled) return;
          if (JSON.stringify(remote) !== JSON.stringify(eventsRef.current)) {
            eventsRef.current = remote;
            setEvents(remote);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(remote)).catch(() => {});
          }
        })
      : () => {};

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const addEvent = useCallback(
    (input: ParsedSchedule): CalendarEvent => {
      const created: CalendarEvent = {
        id: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        done: false,
        ...input,
      };
      persist([...eventsRef.current, created]);
      if (isGoogleCalendarConfigured) {
        pushEventToGoogleCalendar(created).catch(() => {});
      }
      return created;
    },
    [persist]
  );

  const setDone = useCallback(
    (id: string, done: boolean) => {
      persist(eventsRef.current.map((e) => (e.id === id ? { ...e, done } : e)));
    },
    [persist]
  );

  const removeEvent = useCallback(
    (id: string) => {
      const target = eventsRef.current.find((e) => e.id === id);
      persist(eventsRef.current.filter((e) => e.id !== id));
      if (target && isGoogleCalendarConfigured) {
        deleteEventFromGoogleCalendar(target).catch(() => {});
      }
    },
    [persist]
  );

  return { events, addEvent, setDone, removeEvent };
}
