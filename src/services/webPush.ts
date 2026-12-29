import {
  FAMILY_ROOM_ID,
  fetchFamilyExpoPushTokens,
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
  targetMemberId?: string;
  roomId?: string;
}

/**
 * Sends a Web Push notification to every subscribed family device via our Vercel relay server.
 * Automatically removes expired (404/410) subscriptions from Firestore.
 */
export async function sendWebPushToFamily(payload: WebPushPayload): Promise<boolean> {
  const pushUrl = getWebPushUrl();
  let anySent = false;

  // 1. Send to Web Push (PWA on iPhone Safari / Desktop / Android Chrome)
  if (pushUrl) {
    try {
      const subscriptions = await fetchFamilyPushSubscriptions(payload.targetMemberId);
      if (subscriptions.length > 0) {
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
        if (response.ok) {
          const data = (await response.json()) as {
            ok?: boolean;
            sent?: number;
            expiredEndpoints?: string[];
          };
          if (Array.isArray(data?.expiredEndpoints) && data.expiredEndpoints.length > 0) {
            removeExpiredPushSubscriptions(data.expiredEndpoints).catch(() => {});
          }
          if (data?.ok && (data.sent ?? 0) > 0) anySent = true;
        }
      }
    } catch {
      // ignore web push error
    }
  }

  // 2. Send to native Android APK (우리가족 안부방) via Expo Push API with custom cute ringtone!
  try {
    const expoTokens = await fetchFamilyExpoPushTokens(payload.targetMemberId);
    if (expoTokens.length > 0) {
      const isSos = payload.tag === "eldercare-sos";
      const channelId = isSos ? "sos_cute" : payload.isCall ? "calls_cute" : "messages_cute_v2";
      const sound = isSos ? "sos_ringtone.wav" : payload.isCall ? "cute_ringtone.wav" : "msg_chime.wav";
      const messages = expoTokens.map((to) => ({
        to,
        title: payload.title,
        body: payload.body,
        sound,
        channelId,
        priority: payload.urgent ? "high" : "default",
        data: {
          url: payload.url || "",
          targetMemberId: payload.targetMemberId || "",
          roomId: payload.roomId || "",
          isEmergency: payload.tag === "eldercare-sos",
        },
      }));
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
      });
      if (res.ok) anySent = true;
    }
  } catch {
    // ignore native expo push error
  }

  return anySent;
}
