import { FamilyContact } from "../types";

/**
 * 가족 연락처 설정 (화면 표시 순서: 1. 예슬 / 2. 보라 / 3. 재권)
 * - phone: 실제 전화번호를 입력하세요 (비어 있으면 디스코드 통화 요청 알림 + 연결 화면 표시)
 */
export const FAMILY_CONTACTS: FamilyContact[] = [
  { id: "yeseul", name: "예슬", phone: "", photo: require("../../assets/family/yeseul.jpg") },
  { id: "bora", name: "보라", phone: "", photo: require("../../assets/family/bora.jpg") },
  { id: "jaekwon", name: "재권", phone: "", photo: require("../../assets/family/jaekwon.png") },
];
