import { FamilyContact } from "../types";

/**
 * 가족 연락처 설정 (화면 표시 순서: 1. 예슬 / 2. 보라 / 3. 재권)
 * - phone: 실제 전화번호를 입력하세요 (비어 있으면 VDO.Ninja 무료 통화 + Firebase 가족 대화방 + 개인 푸시/ntfy 알림)
 * - ntfyTopic: 본인 전용 ntfy 긴급 벨소리 토픽
 */
export const FAMILY_CONTACTS: FamilyContact[] = [
  {
    id: "yeseul",
    name: "예슬",
    phone: "",
    photo: require("../../assets/family/yeseul.jpg"),
    ntfyTopic: "eldercare-yeseul-k7m9p4x2",
    timeZone: "Pacific/Auckland",
    locationLabel: "뉴질랜드",
    sleepStartHour: 0,
    sleepEndHour: 8,
  },
  {
    id: "bora",
    name: "보라",
    phone: "",
    photo: require("../../assets/family/bora.jpg"),
    ntfyTopic: "eldercare-bora-k7m9p4x2",
    timeZone: "Pacific/Auckland",
    locationLabel: "뉴질랜드",
    sleepStartHour: 0,
    sleepEndHour: 8,
  },
  {
    id: "jaekwon",
    name: "재권",
    phone: "",
    photo: require("../../assets/family/jaekwon.png"),
    ntfyTopic: "eldercare-jaekwon-k7m9p4x2",
    timeZone: "Australia/Sydney",
    locationLabel: "호주 시드니",
    sleepStartHour: 0,
    sleepEndHour: 8,
  },
];
