import { ImageSourcePropType } from "react-native";

export type EventCategory = "insulin" | "medicine" | "hospital" | "general";

export interface CalendarEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD (local) */
  date: string;
  /** HH:MM (24h) or null for all-day */
  time: string | null;
  category: EventCategory;
  done: boolean;
}

export interface FamilyContact {
  id: string;
  name: string;
  phone: string;
  photo: ImageSourcePropType;
  discordUserId?: string;
  ntfyTopic?: string;
  /** IANA timezone name (e.g., "Pacific/Auckland", "Australia/Sydney") */
  timeZone?: string;
  /** Short Korean location label shown on sleep screen */
  locationLabel?: string;
  /** Local 24h hour when sleep-time call blocking starts (inclusive, default 0 = midnight) */
  sleepStartHour?: number;
  /** Local 24h hour when sleep-time call blocking ends (exclusive, default 8 = 8:00 AM) */
  sleepEndHour?: number;
  /** Whether sleep-time call blocking is enabled for this contact (default true) */
  sleepEnabled?: boolean;
}

export interface MemberProfileOverride {
  photoDataUrl?: string;
  timeZone?: string;
  locationLabel?: string;
  sleepEnabled?: boolean;
  sleepStartHour?: number;
  sleepEndHour?: number;
}

export type MedPerson = "mom" | "dad";

export interface MedRoutine {
  id: string;
  /** "mom" = 엄마, "dad" = 아빠 */
  person: MedPerson;
  /** "insulin" = 인슐린, "medicine" = 약 */
  kind: "insulin" | "medicine";
  /** Detailed medication name (e.g., "노보래피드 속효성 인슐린", "아침 혈압약 · 당뇨약") */
  name: string;
  /** Optional dosage / instructions (e.g., "10단위 식전", "식후 1알") */
  dosage: string;
  /** Daily time in 24h HH:MM format (e.g., "08:00") */
  time: string;
  /** YYYY-MM-DD when most recently marked done */
  lastTakenDate?: string | null;
  lastTakenAtMs?: number | null;
}
