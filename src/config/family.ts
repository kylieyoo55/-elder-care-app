import { FamilyContact } from "../types";

/**
 * 가족 연락처 설정
 * - phone: 실제 전화번호를 입력하세요 (비어 있으면 전화 연결 화면만 표시됩니다)
 * - photo: 지금은 임시 랜덤 사진입니다. 가족 얼굴 사진 URL(또는 Firebase Storage URL)로 바꿔주세요.
 */
export const FAMILY_CONTACTS: FamilyContact[] = [
  { id: "yeseul", name: "예슬", phone: "", photo: "https://i.pravatar.cc/300?img=47" },
  { id: "bora", name: "보라", phone: "", photo: "https://i.pravatar.cc/300?img=45" },
  { id: "jaekwon", name: "재권", phone: "", photo: "https://i.pravatar.cc/300?img=12" },
];
