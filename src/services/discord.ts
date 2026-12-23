import { LocationInfo } from "./location";
import { isNtfyConfigured } from "./ntfy";

const COLOR_INFO = 0x3b82f6;
const COLOR_SUCCESS = 0x10b981;
const COLOR_WARNING = 0xf59e0b;
const COLOR_DANGER = 0xdc2626;
const COLOR_MESSAGE = 0x8b5cf6;

/** Discord message flag SUPPRESS_NOTIFICATIONS (1 << 12): delivers quietly without Discord ding */
const DISCORD_FLAG_SUPPRESS_NOTIFICATIONS = 4096;

const dmChannelCache = new Map<string, string>();

export interface DiscordReply {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
}

export interface TaxiDispatchInfo {
  plate: string;
  eta: string | null;
  raw: string;
  sender: string;
}

/**
 * Parses family Discord replies like "택시 12가 3456 5분" or "배차 완료 123허 4567 곧 도착".
 */
export function parseTaxiDispatchMessage(content: string, sender: string): TaxiDispatchInfo | null {
  const text = content.trim();
  if (!text) return null;

  const plateMatch = text.match(/([가-힣]{0,2}\s*\d{2,3}\s*[가-힣]\s*\d{4})/);
  const startsWithTaxi = /^택시(?:\s|$)/.test(text);
  const mentionsTaxi = /택시|차량|배차/.test(text);

  if (!startsWithTaxi && !(plateMatch && mentionsTaxi)) {
    return null;
  }

  let eta: string | null = null;
  const minMatch = text.match(/(\d{1,2})\s*분(?:\s*(?:뒤|후)?(?:\s*도착(?:\s*예정)?)?)?/);
  if (minMatch) {
    eta = `${minMatch[1]}분 뒤 도착 예정`;
  } else if (/곧\s*도착/.test(text)) {
    eta = "곧 도착 예정";
  } else if (/도착/.test(text)) {
    eta = "도착했어요";
  }

  let plate = "";
  if (plateMatch) {
    plate = plateMatch[1].replace(/\s+/g, "").replace(/(\d{2,3}[가-힣])(\d{4})/, "$1 $2");
  } else {
    plate = text
      .replace(/^택시\s*/, "")
      .replace(/(\d{1,2})\s*분(?:\s*(?:뒤|후)?(?:\s*도착(?:\s*예정)?)?)?/g, "")
      .replace(/곧\s*도착|도착(?:\s*예정)?/g, "")
      .replace(/차량번호|배차|완료/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  if (!plate) return null;
  return { plate, eta, raw: text, sender };
}

export function getDiscordWebhookUrl(): string {
  return process.env.EXPO_PUBLIC_DISCORD_WEBHOOK_URL?.trim() ?? "";
}

export function getDiscordBotConfig() {
  const botToken = process.env.EXPO_PUBLIC_DISCORD_BOT_TOKEN?.trim() ?? "";
  const channelId = process.env.EXPO_PUBLIC_DISCORD_CHANNEL_ID?.trim() ?? "";
  return { botToken, channelId };
}

export const isDiscordConfigured = Boolean(getDiscordWebhookUrl());
export const isDiscordReplyConfigured = Boolean(
  getDiscordBotConfig().botToken && getDiscordBotConfig().channelId
);

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export async function sendDiscordAlert(params: {
  content?: string;
  title: string;
  description: string;
  color: number;
  location?: LocationInfo | null;
  fields?: DiscordEmbedField[];
  silent?: boolean;
}): Promise<boolean> {
  const webhookUrl = getDiscordWebhookUrl();
  if (!webhookUrl) return false;

  const fields: DiscordEmbedField[] = [...(params.fields ?? [])];
  if (params.location) {
    fields.push(
      {
        name: "📍 현재 위치",
        value: params.location.address,
      },
      {
        name: "🗺️ 지도 바로 열기",
        value: `[카카오맵으로 보기](${params.location.kakaoMapUrl})  |  [구글지도로 보기](${params.location.googleMapsUrl})`,
      }
    );
  }

  const payload = {
    username: "오늘의 안부 효도앱",
    ...(params.content ? { content: params.content } : {}),
    ...(params.silent ? { flags: DISCORD_FLAG_SUPPRESS_NOTIFICATIONS } : {}),
    embeds: [
      {
        title: params.title,
        description: params.description,
        color: params.color,
        ...(fields.length > 0 ? { fields } : {}),
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Discord 알림 오류 (${response.status}): ${errText || "전송 실패"}`);
  }

  return true;
}

async function getOrCreateDmChannelId(userId: string): Promise<string | null> {
  const { botToken } = getDiscordBotConfig();
  const trimmedId = userId.trim();
  if (!botToken || !trimmedId) return null;

  const cached = dmChannelCache.get(trimmedId);
  if (cached) return cached;

  try {
    const dmRes = await fetch("https://discord.com/api/v10/users/@me/channels", {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ recipient_id: trimmedId }),
    });
    if (!dmRes.ok) return null;
    const dmData = (await dmRes.json()) as { id?: string };
    if (!dmData?.id) return null;
    dmChannelCache.set(trimmedId, dmData.id);
    return dmData.id;
  } catch {
    return null;
  }
}

async function sendDiscordDirectMessage(
  userId: string,
  embed: {
    title: string;
    description: string;
    color: number;
    fields?: DiscordEmbedField[];
  },
  options?: { silent?: boolean }
): Promise<boolean> {
  const { botToken } = getDiscordBotConfig();
  if (!botToken) return false;

  try {
    const dmChannelId = await getOrCreateDmChannelId(userId);
    if (!dmChannelId) return false;

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${dmChannelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...(options?.silent ? { flags: DISCORD_FLAG_SUPPRESS_NOTIFICATIONS } : {}),
        embeds: [
          {
            ...embed,
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
    return msgRes.ok;
  } catch {
    return false;
  }
}

export async function notifyDiscordCallRequest(
  contactName: string,
  callUrl?: string,
  ringCount?: number,
  discordUserId?: string
): Promise<boolean> {
  const isRepeat = Boolean(ringCount && ringCount > 1);
  // Suppress Discord's regular message ding when ntfy handles distinct phone ringing
  const silent = isNtfyConfigured;
  const title = isRepeat
    ? `🔔🔔🔔 ${contactName}님, 전화 울리는 중! (${ringCount}회차)`
    : `📞 ${contactName}님, 통화 요청!`;
  const description = isRepeat
    ? "부모님께서 기다리고 계세요! 아래 링크를 눌러 바로 받아주세요."
    : callUrl
      ? `부모님께서 [${contactName}] 버튼을 누르셨어요. 아래 링크를 누르면 바로 무료 음성통화가 연결됩니다!`
      : `부모님께서 [${contactName}] 버튼을 누르셨어요. 카카오톡/전화로 바로 연락해 주세요.`;
  const color = isRepeat ? COLOR_DANGER : COLOR_INFO;
  const fields: DiscordEmbedField[] = [];
  if (callUrl) {
    fields.push({
      name: "📞 무료 음성통화 바로 받기",
      value: `[여기를 눌러 바로 통화 연결하기](${callUrl})`,
    });
  }
  if (!isRepeat) {
    fields.push({
      name: "💼 일하는 중이라면? (전화 끊고 메시지 전달)",
      value: "이 채팅에 답장(예: `일하는 중이라 이따 전화할게요`)을 보내시면 부모님 전화가 자동으로 끊기고 메시지가 큰 글씨+음성으로 전달됩니다!",
    });
  }

  if (discordUserId?.trim()) {
    const dmSent = await sendDiscordDirectMessage(
      discordUserId,
      {
        title,
        description,
        color,
        ...(fields.length > 0 ? { fields } : {}),
      },
      { silent }
    );
    if (dmSent) return true;
  }

  return sendDiscordAlert({
    content: "@everyone",
    title,
    description,
    color,
    ...(fields.length > 0 ? { fields } : {}),
    silent,
  });
}

export async function notifyDiscordTaxiRequest(
  destination: string,
  location: LocationInfo | null
): Promise<boolean> {
  return sendDiscordAlert({
    content: "@everyone",
    title: `🚕 택시 호출 요청 (${destination})`,
    description: "카카오T 등으로 배차 후 차량번호를 안내해 주세요.",
    color: COLOR_WARNING,
    location,
    fields: [
      {
        name: "💡 배차 안내 보내기",
        value: "배차 후 이 채널에 `택시 12가 3456 5분` 처럼 입력하시면 부모님 노란색 택시 화면에 크게 뜹니다!",
      },
    ],
  });
}

export async function notifyDiscordSos(
  location: LocationInfo | null,
  emergencyCallUrl?: string
): Promise<boolean> {
  const fields: DiscordEmbedField[] = [];
  if (emergencyCallUrl) {
    fields.push({
      name: "🚨 단체 긴급 음성통화 바로 받기 (3명 중 누구나!)",
      value: `[여기를 눌러 바로 긴급 통화 연결하기](${emergencyCallUrl})`,
    });
  }
  return sendDiscordAlert({
    content: "@everyone",
    title: "🚨 긴급 SOS 단체 통화 호출!",
    description:
      "부모님께서 긴급 버튼을 누르셨습니다! 3명 중 먼저 확인하신 분이 아래 링크를 눌러 바로 통화를 받아주세요!",
    color: COLOR_DANGER,
    location,
    ...(fields.length > 0 ? { fields } : {}),
    silent: isNtfyConfigured,
  });
}

export async function notifyDiscordMedDone(kind: "insulin" | "medicine"): Promise<boolean> {
  const isInsulin = kind === "insulin";
  return sendDiscordAlert({
    title: isInsulin ? "✅ 인슐린 투여 완료" : "✅ 약 복용 완료",
    description: isInsulin
      ? "부모님께서 인슐린 맞으셨다고 알려주셨어요."
      : "부모님께서 약 드셨다고 알려주셨어요.",
    color: COLOR_SUCCESS,
  });
}

export async function notifyDiscordScheduleAdded(
  whenLabel: string,
  title: string,
  rawText: string
): Promise<boolean> {
  return sendDiscordAlert({
    title: "📅 새 일정 등록",
    description: "부모님께서 음성으로 새 일정을 등록하셨어요.",
    color: COLOR_INFO,
    fields: [
      { name: "일시", value: whenLabel, inline: true },
      { name: "내용", value: title, inline: true },
      { name: "음성 원문", value: rawText },
    ],
  });
}

export async function notifyDiscordVoiceMessage(text: string): Promise<boolean> {
  return sendDiscordAlert({
    content: "@everyone",
    title: "💬 부모님 음성 메시지",
    description: text,
    color: COLOR_MESSAGE,
    fields: [
      {
        name: "💡 답장 방법",
        value: "이 채널에 바로 답장하시면 부모님 화면 맨 앞에 크게 뜨고 음성으로 읽어드려요!",
      },
    ],
  });
}

interface RawDiscordMessage {
  id: string;
  content?: string;
  timestamp: string;
  webhook_id?: string;
  author?: {
    bot?: boolean;
    username?: string;
    global_name?: string | null;
  };
}

/**
 * Fetches the most recent human (non-bot, non-webhook) reply from the Discord family channel.
 */
export async function fetchLatestFamilyReply(): Promise<DiscordReply | null> {
  const { botToken, channelId } = getDiscordBotConfig();
  if (!botToken || !channelId) return null;

  try {
    const response = await fetch(
      `https://discord.com/api/v10/channels/${channelId}/messages?limit=10`,
      {
        headers: {
          Authorization: `Bot ${botToken}`,
        },
      }
    );
    if (!response.ok) return null;

    const messages = (await response.json()) as RawDiscordMessage[];
    if (!Array.isArray(messages)) return null;

    const reply = messages.find(
      (m) =>
        !m.webhook_id &&
        !m.author?.bot &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    );
    if (!reply || !reply.content) return null;

    return {
      id: reply.id,
      authorName: reply.author?.global_name || reply.author?.username || "가족",
      content: reply.content.trim(),
      timestamp: reply.timestamp,
    };
  } catch {
    return null;
  }
}

/**
 * Polls a family member's 1:1 Discord DM channel for a fresh human reply sent after `afterTimestampMs`.
 * Used while a 1:1 call is ringing so a busy sibling can type a quick message to auto-hang-up and notify parents.
 */
export async function fetchLatestDirectReply(
  userId: string,
  afterTimestampMs: number
): Promise<DiscordReply | null> {
  const { botToken } = getDiscordBotConfig();
  if (!botToken || !userId.trim()) return null;

  try {
    const dmChannelId = await getOrCreateDmChannelId(userId);
    if (!dmChannelId) return null;

    const response = await fetch(
      `https://discord.com/api/v10/channels/${dmChannelId}/messages?limit=5`,
      {
        headers: {
          Authorization: `Bot ${botToken}`,
        },
      }
    );
    if (!response.ok) return null;

    const messages = (await response.json()) as RawDiscordMessage[];
    if (!Array.isArray(messages)) return null;

    const reply = messages.find((m) => {
      if (m.webhook_id || m.author?.bot) return false;
      if (typeof m.content !== "string" || m.content.trim().length === 0) return false;
      const msgTime = Date.parse(m.timestamp);
      return !Number.isNaN(msgTime) && msgTime > afterTimestampMs;
    });
    if (!reply || !reply.content) return null;

    return {
      id: reply.id,
      authorName: reply.author?.global_name || reply.author?.username || "가족",
      content: reply.content.trim(),
      timestamp: reply.timestamp,
    };
  } catch {
    return null;
  }
}
