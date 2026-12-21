import { LocationInfo } from "./location";

const COLOR_INFO = 0x3b82f6;
const COLOR_SUCCESS = 0x10b981;
const COLOR_WARNING = 0xf59e0b;
const COLOR_DANGER = 0xdc2626;

export function getDiscordWebhookUrl(): string {
  return process.env.EXPO_PUBLIC_DISCORD_WEBHOOK_URL?.trim() ?? "";
}

export const isDiscordConfigured = Boolean(getDiscordWebhookUrl());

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

export async function notifyDiscordCallRequest(
  contactName: string,
  callUrl?: string
): Promise<boolean> {
  return sendDiscordAlert({
    content: "@everyone",
    title: `📞 ${contactName}님, 통화 요청!`,
    description: callUrl
      ? `부모님께서 [${contactName}] 버튼을 누르셨어요. 아래 링크를 누르면 바로 무료 음성통화가 연결됩니다!`
      : `부모님께서 [${contactName}] 버튼을 누르셨어요. 카카오톡/전화로 바로 연락해 주세요.`,
    color: COLOR_INFO,
    ...(callUrl
      ? {
          fields: [
            {
              name: "📞 무료 음성통화 바로 받기",
              value: `[여기를 눌러 바로 통화 연결하기](${callUrl})`,
            },
          ],
        }
      : {}),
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
  });
}

export async function notifyDiscordSos(location: LocationInfo | null): Promise<boolean> {
  return sendDiscordAlert({
    content: "@everyone",
    title: "🚨 긴급 SOS 호출!",
    description: "부모님께서 긴급 버튼을 누르셨습니다. 즉시 연락 및 확인해 주세요!",
    color: COLOR_DANGER,
    location,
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
