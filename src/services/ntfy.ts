import { CAREGIVER_WEB_URL } from "./firebase";
import { LocationInfo } from "./location";

export function getNtfyTopic(): string {
  return process.env.EXPO_PUBLIC_NTFY_TOPIC?.trim() ?? "";
}

export const isNtfyConfigured = Boolean(getNtfyTopic());

export interface NtfyAction {
  action: "view";
  label: string;
  url: string;
  clear?: boolean;
}

export async function sendNtfyAlert(params: {
  title: string;
  message: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  click?: string;
  actions?: NtfyAction[];
  topicOverride?: string;
}): Promise<boolean> {
  const topic = params.topicOverride?.trim() || getNtfyTopic();
  if (!topic) return false;

  const response = await fetch("https://ntfy.sh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic,
      title: params.title,
      message: params.message,
      priority: params.priority ?? 5,
      ...(params.tags?.length ? { tags: params.tags } : {}),
      ...(params.click ? { click: params.click } : {}),
      ...(params.actions?.length ? { actions: params.actions } : {}),
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`ntfy 알림 오류 (${response.status}): ${errText || "전송 실패"}`);
  }

  return true;
}

export async function notifyNtfyCallRing(
  contactName: string,
  callUrl?: string,
  ringCount?: number,
  topicOverride?: string
): Promise<boolean> {
  const titleSuffix = ringCount && ringCount > 1 ? ` (${ringCount}회)` : "";
  const actions: NtfyAction[] = [];
  if (callUrl) {
    actions.push({ action: "view", label: "📞 통화 바로 받기", url: callUrl, clear: true });
  }
  actions.push({ action: "view", label: "💼 바쁨 답장 · 가족방", url: CAREGIVER_WEB_URL, clear: true });

  return sendNtfyAlert({
    title: `📞 ${contactName}님! 부모님 전화${titleSuffix}`,
    message: `부모님께서 [${contactName}]님께 전화를 걸고 계세요! 눌러서 받거나, 바쁘시면 가족방에서 답장해 주세요.`,
    priority: 5,
    tags: ["telephone_receiver", "bell"],
    click: callUrl ?? CAREGIVER_WEB_URL,
    actions,
    topicOverride,
  });
}

export async function notifyNtfySos(
  location: LocationInfo | null,
  emergencyCallUrl?: string,
  ringCount?: number,
  topicOverride?: string
): Promise<boolean> {
  const titleSuffix = ringCount && ringCount > 1 ? ` (${ringCount}회)` : "";
  const actions: NtfyAction[] = [];
  if (emergencyCallUrl) {
    actions.push({
      action: "view",
      label: "🚨 긴급 통화 바로 받기",
      url: emergencyCallUrl,
      clear: true,
    });
  }
  actions.push({ action: "view", label: "🏠 가족방 열기", url: CAREGIVER_WEB_URL });
  if (location) {
    actions.push({ action: "view", label: "📍 카카오맵", url: location.kakaoMapUrl });
  }
  return sendNtfyAlert({
    title: `🚨 긴급 SOS 단체 통화!${titleSuffix}`,
    message: location
      ? `부모님 긴급 호출! 누구나 눌러서 바로 통화를 받으세요. 위치: ${location.address}`
      : "부모님 긴급 호출! 3명 중 먼저 확인하신 분이 눌러서 바로 통화를 받으세요!",
    priority: 5,
    tags: ["rotating_light", "sos", "telephone_receiver"],
    click: emergencyCallUrl ?? CAREGIVER_WEB_URL,
    actions,
    topicOverride,
  });
}

export async function notifyNtfyTaxiRequest(
  destination: string,
  location: LocationInfo | null,
  topicOverride?: string
): Promise<boolean> {
  const actions: NtfyAction[] = [
    { action: "view", label: "🚕 가족방에서 차량번호 보내기", url: CAREGIVER_WEB_URL, clear: true },
  ];
  if (location) {
    actions.push({ action: "view", label: "📍 카카오맵 위치", url: location.kakaoMapUrl });
  }
  return sendNtfyAlert({
    title: `🚕 택시 호출 요청 (${destination})`,
    message: location
      ? `위치: ${location.address} — 가족방에서 차량번호를 보내면 부모님 화면에 크게 뜹니다.`
      : "가족방에서 차량번호를 보내면 부모님 화면에 크게 뜹니다.",
    priority: 4,
    tags: ["taxi"],
    click: CAREGIVER_WEB_URL,
    actions,
    topicOverride,
  });
}

export async function notifyNtfyVoiceMessage(
  text: string,
  topicOverride?: string
): Promise<boolean> {
  return sendNtfyAlert({
    title: "💬 부모님 음성 메시지",
    message: text,
    priority: 3,
    tags: ["speech_balloon"],
    click: CAREGIVER_WEB_URL,
    actions: [{ action: "view", label: "💬 가족방에서 답장하기", url: CAREGIVER_WEB_URL, clear: true }],
    topicOverride,
  });
}

export async function notifyNtfyQuietInfo(
  title: string,
  message: string,
  topicOverride?: string
): Promise<boolean> {
  return sendNtfyAlert({
    title,
    message,
    priority: 2,
    tags: ["white_check_mark"],
    click: CAREGIVER_WEB_URL,
    topicOverride,
  });
}
