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
}
