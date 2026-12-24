import { CalendarEvent } from "../types";

export function getGoogleCalendarScriptUrl(): string {
  return process.env.EXPO_PUBLIC_GOOGLE_CALENDAR_SCRIPT_URL?.trim() ?? "";
}

export const isGoogleCalendarConfigured = Boolean(getGoogleCalendarScriptUrl());

/**
 * Fetches upcoming events from the linked Google Calendar via Google Apps Script Web App.
 */
export async function fetchGoogleCalendarEvents(): Promise<CalendarEvent[]> {
  const url = getGoogleCalendarScriptUrl();
  if (!url) return [];

  const response = await fetch(url, { method: "GET" });
  if (!response.ok) return [];

  const data = (await response.json()) as { ok?: boolean; events?: CalendarEvent[] };
  if (!data?.ok || !Array.isArray(data.events)) return [];
  return data.events.filter((e) => e && typeof e.title === "string" && typeof e.date === "string");
}

/**
 * Pushes a newly created app event to the linked Google Calendar.
 */
export async function pushEventToGoogleCalendar(event: CalendarEvent): Promise<boolean> {
  const url = getGoogleCalendarScriptUrl();
  if (!url) return false;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action: "add",
      title: event.title,
      date: event.date,
      time: event.time,
      category: event.category,
    }),
  });
  return response.ok;
}

/**
 * Deletes an event from the linked Google Calendar matching title & date.
 */
export async function deleteEventFromGoogleCalendar(event: CalendarEvent): Promise<boolean> {
  const url = getGoogleCalendarScriptUrl();
  if (!url) return false;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action: "delete",
      title: event.title,
      date: event.date,
    }),
  });
  return response.ok;
}
