import React, { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getPersonLabel, isRoutineTakenToday, sortMedRoutines } from "../services/medications";
import { formatTimeShort } from "../services/schedule";
import { MedPerson, MedRoutine } from "../types";

interface MedicationModalProps {
  visible: boolean;
  onClose: () => void;
  routines: MedRoutine[];
  onAddRoutine: (input: Omit<MedRoutine, "id">) => void;
  onToggleTaken: (id: string, taken: boolean) => void;
  onDelete: (id: string) => void;
  recording: boolean;
  processing: boolean;
  prompting: boolean;
  onVoiceAdd: () => void;
}

type FilterTab = "all" | "mom_insulin" | "dad_med";
const QUICK_TIMES = ["08:00", "12:00", "18:00", "21:00"];

export function MedicationModal({
  visible,
  onClose,
  routines,
  onAddRoutine,
  onToggleTaken,
  onDelete,
  recording,
  processing,
  prompting,
  onVoiceAdd,
}: MedicationModalProps) {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterTab>("all");
  const [showForm, setShowForm] = useState(false);

  const [person, setPerson] = useState<MedPerson>("mom");
  const [kind, setKind] = useState<"insulin" | "medicine">("insulin");
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [time, setTime] = useState("08:00");

  const filtered = useMemo(() => {
    const sorted = sortMedRoutines(routines);
    if (filter === "mom_insulin") {
      return sorted.filter((r) => r.person === "mom" || r.kind === "insulin");
    }
    if (filter === "dad_med") {
      return sorted.filter((r) => r.person === "dad" || r.kind === "medicine");
    }
    return sorted;
  }, [routines, filter]);

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("약 이름 입력", "무슨 인슐린 또는 약인지 이름을 입력해 주세요.");
      return;
    }
    const timeMatch = time.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!timeMatch) {
      Alert.alert("시간 형식 확인", "시간은 08:00 처럼 시:분 형식으로 입력해 주세요.");
      return;
    }
    const hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      Alert.alert("시간 확인", "올바른 시간(00:00 ~ 23:59)을 입력해 주세요.");
      return;
    }
    const normalizedTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

    onAddRoutine({
      person,
      kind,
      name: trimmedName,
      dosage: dosage.trim(),
      time: normalizedTime,
      lastTakenDate: null,
      lastTakenAtMs: null,
    });

    setName("");
    setDosage("");
    setShowForm(false);
  };

  const confirmDelete = (item: MedRoutine) => {
    Alert.alert(
      "약 시간표 삭제",
      `${getPersonLabel(item.person)} · ${item.name} (${formatTimeShort(item.time)}) 항목을 지울까요?`,
      [
        { text: "취소", style: "cancel" },
        { text: "삭제", style: "destructive", onPress: () => onDelete(item.id) },
      ]
    );
  };

  const now = new Date();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <LinearGradient
        colors={["#F6F4FC", "#EDE9FA", "#E2DAF7"]}
        style={[styles.screen, { paddingTop: insets.top + 8 }]}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.topBar}>
            <Text style={styles.title}>💊 인슐린 · 약 시간표</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>닫기</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            달력 일정과 따로 매일 반복되는 엄마 인슐린·아빠 약 시간을 관리해요
          </Text>

          <View style={styles.tabs}>
            <TouchableOpacity
              style={[styles.tab, filter === "all" && styles.tabActive]}
              onPress={() => setFilter("all")}
            >
              <Text style={[styles.tabText, filter === "all" && styles.tabTextActive]}>전체</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, filter === "mom_insulin" && styles.tabActive]}
              onPress={() => setFilter("mom_insulin")}
            >
              <Text style={[styles.tabText, filter === "mom_insulin" && styles.tabTextActive]}>
                💉 엄마 인슐린
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, filter === "dad_med" && styles.tabActive]}
              onPress={() => setFilter("dad_med")}
            >
              <Text style={[styles.tabText, filter === "dad_med" && styles.tabTextActive]}>
                💊 아빠 약
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={{ paddingBottom: 20, gap: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {filtered.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyEmoji}>💊</Text>
                <Text style={styles.emptyText}>아직 등록된 약 · 인슐린 시간이 없어요</Text>
                <Text style={styles.emptySub}>
                  아래 버튼으로 말씀하시거나 직접 입력해서 추가해 보세요
                </Text>
              </View>
            ) : (
              filtered.map((item) => {
                const done = isRoutineTakenToday(item, now);
                const isInsulin = item.kind === "insulin";
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.card,
                      isInsulin ? styles.cardInsulin : styles.cardMed,
                      done && styles.cardDone,
                    ]}
                  >
                    <View style={styles.cardTopRow}>
                      <View
                        style={[
                          styles.personBadge,
                          item.person === "mom" ? styles.momBadge : styles.dadBadge,
                        ]}
                      >
                        <Text style={styles.personBadgeText}>
                          {isInsulin ? "💉" : "💊"} {getPersonLabel(item.person)}
                        </Text>
                      </View>
                      <Text style={styles.timeText}>{formatTimeShort(item.time)}</Text>
                    </View>

                    <Text style={styles.medName}>{item.name}</Text>
                    {item.dosage ? (
                      <View style={styles.dosagePill}>
                        <Text style={styles.dosageText}>{item.dosage}</Text>
                      </View>
                    ) : null}

                    <View style={styles.cardActions}>
                      <TouchableOpacity
                        style={[styles.doneBtn, done && styles.doneBtnActive]}
                        onPress={() => onToggleTaken(item.id, !done)}
                      >
                        <Text style={[styles.doneBtnText, done && styles.doneBtnTextActive]}>
                          {done
                            ? isInsulin
                              ? "✅ 오늘 맞았어요 (완료)"
                              : "✅ 오늘 먹었어요 (완료)"
                            : isInsulin
                              ? "맞았어요 체크"
                              : "먹었어요 체크"}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.delBtn} onPress={() => confirmDelete(item)}>
                        <Text style={styles.delBtnText}>삭제</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}

            {showForm ? (
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>직접 입력해서 추가</Text>

                <View style={styles.segmentRow}>
                  <TouchableOpacity
                    style={[styles.segmentBtn, person === "mom" && styles.segmentActive]}
                    onPress={() => {
                      setPerson("mom");
                      setKind("insulin");
                    }}
                  >
                    <Text
                      style={[styles.segmentText, person === "mom" && styles.segmentTextActive]}
                    >
                      엄마
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.segmentBtn, person === "dad" && styles.segmentActive]}
                    onPress={() => {
                      setPerson("dad");
                      setKind("medicine");
                    }}
                  >
                    <Text
                      style={[styles.segmentText, person === "dad" && styles.segmentTextActive]}
                    >
                      아빠
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.segmentRow}>
                  <TouchableOpacity
                    style={[styles.segmentBtn, kind === "insulin" && styles.segmentGreen]}
                    onPress={() => setKind("insulin")}
                  >
                    <Text
                      style={[styles.segmentText, kind === "insulin" && styles.segmentTextActive]}
                    >
                      💉 인슐린
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.segmentBtn, kind === "medicine" && styles.segmentBlue]}
                    onPress={() => setKind("medicine")}
                  >
                    <Text
                      style={[styles.segmentText, kind === "medicine" && styles.segmentTextActive]}
                    >
                      💊 약
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.fieldLabel}>무슨 인슐린 / 약인지</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="예: 노보래피드, 아침 혈압약"
                  placeholderTextColor="#9893AE"
                />

                <Text style={styles.fieldLabel}>용량 / 복용법 메모</Text>
                <TextInput
                  style={styles.input}
                  value={dosage}
                  onChangeText={setDosage}
                  placeholder="예: 10단위 식전, 식후 1알"
                  placeholderTextColor="#9893AE"
                />

                <Text style={styles.fieldLabel}>매일 시간 (24시간 형식)</Text>
                <View style={styles.quickTimeRow}>
                  {QUICK_TIMES.map((qt) => (
                    <TouchableOpacity
                      key={qt}
                      style={[styles.quickTimeChip, time === qt && styles.quickTimeActive]}
                      onPress={() => setTime(qt)}
                    >
                      <Text
                        style={[
                          styles.quickTimeText,
                          time === qt && styles.quickTimeTextActive,
                        ]}
                      >
                        {formatTimeShort(qt)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  value={time}
                  onChangeText={setTime}
                  placeholder="08:00"
                  placeholderTextColor="#9893AE"
                  keyboardType="numbers-and-punctuation"
                />

                <View style={styles.formBtns}>
                  <TouchableOpacity style={styles.cancelFormBtn} onPress={() => setShowForm(false)}>
                    <Text style={styles.cancelFormText}>취소</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveFormBtn} onPress={handleSave}>
                    <Text style={styles.saveFormText}>저장하기</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <TouchableOpacity
              style={[styles.voiceBtn, recording && styles.voiceBtnRec]}
              onPress={onVoiceAdd}
              disabled={processing || prompting}
            >
              <Text style={styles.voiceBtnText}>
                {processing
                  ? "⏳ 등록하는 중..."
                  : prompting
                    ? "🔊 안내 중..."
                    : recording
                      ? "🔴 다 말했으면 터치 (저장)"
                      : "🎤 말로 약·인슐린 추가하기"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.manualBtn}
              onPress={() => setShowForm((prev) => !prev)}
            >
              <Text style={styles.manualBtnText}>
                {showForm ? "입력창 접기" : "➕ 직접 입력해서 추가"}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  title: { fontSize: 24, fontWeight: "900", color: "#231F3A" },
  closeBtn: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#E5E0F5",
  },
  closeText: { fontSize: 15, fontWeight: "800", color: "#4C3D99" },
  subtitle: { fontSize: 14, fontWeight: "600", color: "#6E6A85", marginBottom: 12 },

  tabs: { flexDirection: "row", gap: 8, marginBottom: 12 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.75)",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#E8E2F8",
  },
  tabActive: { backgroundColor: "#7360F2", borderColor: "#7360F2" },
  tabText: { fontSize: 14, fontWeight: "800", color: "#4C3D99" },
  tabTextActive: { color: "#FFFFFF" },

  list: { flex: 1 },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 28,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#EAE5F8",
  },
  emptyEmoji: { fontSize: 40, marginBottom: 8 },
  emptyText: { fontSize: 18, fontWeight: "800", color: "#231F3A", textAlign: "center" },
  emptySub: { fontSize: 14, fontWeight: "600", color: "#6E6A85", marginTop: 6, textAlign: "center" },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 16,
    borderWidth: 2,
    borderColor: "#EAE5F8",
    shadowColor: "#4C3D99",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  cardInsulin: { borderLeftWidth: 6, borderLeftColor: "#10B981" },
  cardMed: { borderLeftWidth: 6, borderLeftColor: "#3B82F6" },
  cardDone: { backgroundColor: "#F8FAFC", opacity: 0.86 },

  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  personBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  momBadge: { backgroundColor: "#ECFDF5" },
  dadBadge: { backgroundColor: "#EFF6FF" },
  personBadgeText: { fontSize: 13, fontWeight: "800", color: "#231F3A" },
  timeText: { fontSize: 16, fontWeight: "900", color: "#7360F2" },
  medName: { fontSize: 21, fontWeight: "900", color: "#231F3A" },
  dosagePill: {
    alignSelf: "flex-start",
    backgroundColor: "#F3F0FF",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginTop: 6,
  },
  dosageText: { fontSize: 14, fontWeight: "700", color: "#4C3D99" },

  cardActions: { flexDirection: "row", gap: 8, marginTop: 12 },
  doneBtn: {
    flex: 1,
    backgroundColor: "#F3F0FF",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  doneBtnActive: { backgroundColor: "#10B981" },
  doneBtnText: { fontSize: 15, fontWeight: "900", color: "#4C3D99" },
  doneBtnTextActive: { color: "#FFFFFF" },
  delBtn: {
    backgroundColor: "#FFE4E6",
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  delBtnText: { fontSize: 14, fontWeight: "800", color: "#BE123C" },

  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 16,
    borderWidth: 2,
    borderColor: "#D8D0FA",
    gap: 8,
  },
  formTitle: { fontSize: 18, fontWeight: "900", color: "#231F3A", marginBottom: 4 },
  segmentRow: { flexDirection: "row", gap: 8 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F3F0FF",
    alignItems: "center",
  },
  segmentActive: { backgroundColor: "#7360F2" },
  segmentGreen: { backgroundColor: "#059669" },
  segmentBlue: { backgroundColor: "#2563EB" },
  segmentText: { fontSize: 15, fontWeight: "800", color: "#4C3D99" },
  segmentTextActive: { color: "#FFFFFF" },
  fieldLabel: { fontSize: 13, fontWeight: "800", color: "#6E6A85", marginTop: 4 },
  input: {
    backgroundColor: "#F9F8FD",
    borderWidth: 1.5,
    borderColor: "#DFD9F5",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    fontWeight: "600",
    color: "#231F3A",
  },
  quickTimeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  quickTimeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#F3F0FF",
  },
  quickTimeActive: { backgroundColor: "#7360F2" },
  quickTimeText: { fontSize: 13, fontWeight: "800", color: "#4C3D99" },
  quickTimeTextActive: { color: "#FFFFFF" },
  formBtns: { flexDirection: "row", gap: 8, marginTop: 8 },
  cancelFormBtn: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
  },
  cancelFormText: { fontSize: 15, fontWeight: "800", color: "#475569" },
  saveFormBtn: {
    flex: 2,
    backgroundColor: "#7360F2",
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
  },
  saveFormText: { fontSize: 16, fontWeight: "900", color: "#FFFFFF" },

  footer: { gap: 8, paddingTop: 10 },
  voiceBtn: {
    backgroundColor: "#7360F2",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    shadowColor: "#4C3D99",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  voiceBtnRec: { backgroundColor: "#DC2626" },
  voiceBtnText: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  manualBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#D8D0FA",
  },
  manualBtnText: { fontSize: 15, fontWeight: "800", color: "#4C3D99" },
});
