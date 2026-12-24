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
  return sendNtfyAlert({
    title: `📞 ${contactName}님! 부모님 전화${titleSuffix}`,
    message: `부모님께서 [${contactName}]님께 전화를 걸고 계세요! 눌러서 받거나, 바쁘시면 디스코드에 답장해 주세요.`,
    priority: 5,
    tags: ["telephone_receiver", "bell"],
    click: callUrl,
    actions: callUrl
      ? [{ action: "view", label: "📞 통화 바로 받기", url: callUrl, clear: true }]
      : undefined,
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
  if (location) {
    actions.push(
      { action: "view", label: "카카오맵 열기", url: location.kakaoMapUrl },
      { action: "view", label: "구글지도 열기", url: location.googleMapsUrl }
    );
  }
  return sendNtfyAlert({
    title: `🚨 긴급 SOS 단체 통화!${titleSuffix}`,
    message: location
      ? `부모님 긴급 호출! 누구나 눌러서 바로 통화를 받으세요. 위치: ${location.address}`
      : "부모님 긴급 호출! 3명 중 먼저 확인하신 분이 눌러서 바로 통화를 받으세요!",
    priority: 5,
    tags: ["rotating_light", "sos", "telephone_receiver"],
    click: emergencyCallUrl ?? location?.kakaoMapUrl,
    actions: actions.length > 0 ? actions : undefined,
    topicOverride,
  });
}

export async function notifyNtfyTaxiRequest(
  destination: string,
  location: LocationInfo | null
): Promise<boolean> {
  const actions: NtfyAction[] = [];
  if (location) {
    actions.push({ action: "view", label: "카카오맵 위치 보기", url: location.kakaoMapUrl });
  }
  return sendNtfyAlert({
    title: `🚕 택시 호출 요청 (${destination})`,
    message: location
      ? `위치: ${location.address} — 카카오T 배차 후 디스코드에 '택시 번호 분'으로 알려주세요.`
      : "카카오T 배차 후 디스코드에 '택시 번호 분'으로 알려주세요.",
    priority: 4,
    tags: ["taxi"],
    click: location?.kakaoMapUrl,
    actions: actions.length > 0 ? actions : undefined,
  });
}
