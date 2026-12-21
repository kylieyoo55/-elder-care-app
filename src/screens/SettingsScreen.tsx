import React, { useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { isElevenLabsConfigured, speakWithElevenLabs } from "../services/elevenlabs";
import { isFirebaseConfigured } from "../services/firebase";

export function SettingsScreen() {
  const [testingVoice, setTestingVoice] = useState(false);

  const handleTestVoice = async () => {
    setTestingVoice(true);
    try {
      await speakWithElevenLabs("안녕하세요. 일레븐랩스 음성이 정상적으로 연결되었습니다.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "음성 테스트에 실패했습니다.";
      Alert.alert("음성 테스트", message);
    } finally {
      setTestingVoice(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>앱 정보 및 연결 상태</Text>
      <Text style={styles.row}>프로젝트: elder-care-app</Text>
      <Text style={styles.row}>SDK: Expo 51 (APK preview 준비)</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>백엔드 연결 상태</Text>
        <Text style={styles.statusRow}>
          Firebase: {isFirebaseConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>
          ElevenLabs API: {isElevenLabsConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
      </View>

      <TouchableOpacity
        style={[styles.testBtn, testingVoice && styles.disabledBtn]}
        onPress={handleTestVoice}
        disabled={testingVoice}
      >
        <Text style={styles.testBtnText}>
          {testingVoice ? "음성 재생 중..." : "ElevenLabs 음성 테스트"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: "#F9FAFB" },
  title: { fontSize: 28, fontWeight: "800", color: "#111827", marginBottom: 16 },
  row: { fontSize: 18, color: "#374151", marginBottom: 10 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 18,
    marginTop: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  cardTitle: { fontSize: 20, fontWeight: "700", color: "#111827", marginBottom: 10 },
  statusRow: { fontSize: 17, color: "#374151", marginBottom: 6 },
  testBtn: {
    backgroundColor: "#2563EB",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
  },
  disabledBtn: { opacity: 0.6 },
  testBtnText: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
});
