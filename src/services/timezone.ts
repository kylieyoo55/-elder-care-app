import { FamilyContact } from "../types";

export interface ContactSleepStatus {
  isSleeping: boolean;
  localTimeText: string;
  locationLabel: string;
  wakeUpText: string;
}

function getLocalHourMinute(date: Date, timeZone: string): { hour: number; minute: number } | null {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const hourStr = parts.find((p) => p.type === "hour")?.value;
    const minuteStr = parts.find((p) => p.type === "minute")?.value;
    if (hourStr === undefined || minuteStr === undefined) return null;

    let hour = Number.parseInt(hourStr, 10);
    const minute = Number.parseInt(minuteStr, 10);
    if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
    if (hour === 24) hour = 0;
    return { hour, minute };
  } catch {
    return null;
  }
}

function formatKoreanLocalTime(hour: number, minute: number): string {
  const mm = String(minute).padStart(2, "0");
  if (hour === 0) return `밤 12:${mm}`;
  if (hour < 6) return `새벽 ${hour}:${mm}`;
  if (hour < 12) return `오전 ${hour}:${mm}`;
  if (hour === 12) return `낮 12:${mm}`;
  return `오후 ${hour - 12}:${mm}`;
}

function isHourInWindow(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  if (start < end) {
    return hour >= start && hour < end;
  }
  // Wraps across midnight (e.g., 23:00 to 07:00)
  return hour >= start || hour < end;
}

/**
 * Checks whether a family member is currently in their configured sleep hours
 * in their own local timezone (e.g. NZ / Sydney 00:00-08:00).
 */
export function getContactSleepStatus(
  contact: FamilyContact,
  now: Date = new Date()
): ContactSleepStatus {
  const locationLabel = contact.locationLabel ?? "현지";
  const start = contact.sleepStartHour ?? 0;
  const end = contact.sleepEndHour ?? 8;
  const wakeUpText = end === 0 ? "밤 12시" : end < 12 ? `오전 ${end}시` : end === 12 ? "낮 12시" : `오후 ${end - 12}시`;

  if (contact.sleepEnabled === false || !contact.timeZone) {
    return {
      isSleeping: false,
      localTimeText: "",
      locationLabel,
      wakeUpText,
    };
  }

  const hm = getLocalHourMinute(now, contact.timeZone);
  if (!hm) {
    return {
      isSleeping: false,
      localTimeText: "",
      locationLabel,
      wakeUpText,
    };
  }

  return {
    isSleeping: isHourInWindow(hm.hour, start, end),
    localTimeText: formatKoreanLocalTime(hm.hour, hm.minute),
    locationLabel,
    wakeUpText,
  };
}
