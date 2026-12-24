import {
  FAMILY_ROOM_ID,
  fetchFamilyPushSubscriptions,
  removeExpiredPushSubscriptions,
} from "./firebase";

export function getWebPushUrl(): string {
  return process.env.EXPO_PUBLIC_WEB_PUSH_URL?.trim() ?? "";
}

export const isWebPushConfigured = Boolean(getWebPushUrl());

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
  isCall?: boolean;
}

/**
 * Sends a Web Push notification to every subscribed family device via our Vercel relay server.
 * Automatically removes expired (404/410) subscriptions from Firestore.
 */
export async function sendWebPushToFamily(payload: WebPushPayload): Promise<boolean> {
  const pushUrl = getWebPushUrl();
  if (!pushUrl) return false;

  try {
    const subscriptions = await fetchFamilyPushSubscriptions();
    if (subscriptions.length === 0) return false;

    const response = await fetch(pushUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-push-secret": FAMILY_ROOM_ID,
      },
      body: JSON.stringify({
        ...payload,
        subscriptions,
      }),
    });

    if (!response.ok) return false;
    const data = (await response.json()) as {
      ok?: boolean;
      sent?: number;
      expiredEndpoints?: string[];
    };

    if (Array.isArray(data?.expiredEndpoints) && data.expiredEndpoints.length > 0) {
      removeExpiredPushSubscriptions(data.expiredEndpoints).catch(() => {});
    }

    return Boolean(data?.ok && (data.sent ?? 0) > 0);
  } catch {
    return false;
  }
}
