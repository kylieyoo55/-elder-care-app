import React, { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Updates from "expo-updates";
import {
  isDiscordConfigured,
  isDiscordReplyConfigured,
  sendDiscordAlert,
} from "../services/discord";
import { isElevenLabsConfigured, speakWithElevenLabs } from "../services/elevenlabs";
import { isFirebaseConfigured } from "../services/firebase";
import { loadLocalAlbumPhotos } from "../services/localAlbum";

export function SettingsScreen() {
  const [testingVoice, setTestingVoice] = useState(false);
  const [testingDiscord, setTestingDiscord] = useState(false);
  const [albumStatus, setAlbumStatus] = useState("확인 중...");
  const [refreshingAlbum, setRefreshingAlbum] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const checkLocalAlbum = useCallback(async () => {
    setRefreshingAlbum(true);
    try {
      const { sourceLabel } = await loadLocalAlbumPhotos();
      setAlbumStatus(sourceLabel);
    } catch {
      setAlbumStatus("확인 실패");
    } finally {
      setRefreshingAlbum(false);
    }
  }, []);

  useEffect(() => {
    checkLocalAlbum();
  }, [checkLocalAlbum]);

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

  const handleCheckUpdate = async () => {
    if (!Updates.isEnabled || __DEV__) {
      Alert.alert(
        "원격 업데이트",
        "개발 모드에서는 동작하지 않으며, APK 빌드에서 자동 작동합니다."
      );
      return;
    }
    setCheckingUpdate(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        Alert.alert("원격 업데이트", "이미 최신 버전입니다.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "업데이트 확인에 실패했습니다.";
      Alert.alert("원격 업데이트", message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleTestDiscord = async () => {
    if (!isDiscordConfigured) {
      Alert.alert("Discord 테스트", "EXPO_PUBLIC_DISCORD_WEBHOOK_URL이 설정되지 않았습니다.");
      return;
    }
    setTestingDiscord(true);
    try {
      await sendDiscordAlert({
        title: "🔔 Discord 알림 연결 테스트",
        description: "오늘의 안부 효도앱에서 디스코드 가족방 알림이 정상적으로 연결되었습니다!",
        color: 0x3b82f6,
      });
      Alert.alert("Discord 테스트", "가족방으로 테스트 알림을 보냈습니다!");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Discord 테스트 전송에 실패했습니다.";
      Alert.alert("Discord 테스트", message);
    } finally {
      setTestingDiscord(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>앱 정보 및 연결 상태</Text>
      <Text style={styles.row}>프로젝트: elder-care-app</Text>
      <Text style={styles.row}>SDK: Expo 51 (APK preview 준비)</Text>
      <Text style={styles.row}>
        업데이트 채널: {Updates.channel ?? "로컬/개발"}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>백엔드 연결 상태</Text>
        <Text style={styles.statusRow}>
          Firebase: {isFirebaseConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>
          ElevenLabs API: {isElevenLabsConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>
          Discord 가족방 알림: {isDiscordConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>
          Discord 답장 수신(봇): {isDiscordReplyConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>
          로컬 앨범: {albumStatus}
        </Text>
      </View>

      <TouchableOpacity
        style={[styles.albumBtn, refreshingAlbum && styles.disabledBtn]}
        onPress={checkLocalAlbum}
        disabled={refreshingAlbum}
      >
        <Text style={styles.testBtnText}>
          {refreshingAlbum ? "앨범 확인 중..." : "로컬 앨범 새로고침"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.testBtn, testingVoice && styles.disabledBtn]}
        onPress={handleTestVoice}
        disabled={testingVoice}
      >
        <Text style={styles.testBtnText}>
          {testingVoice ? "음성 재생 중..." : "ElevenLabs 음성 테스트"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.discordBtn, testingDiscord && styles.disabledBtn]}
        onPress={handleTestDiscord}
        disabled={testingDiscord}
      >
        <Text style={styles.testBtnText}>
          {testingDiscord ? "전송 중..." : "Discord 테스트 알림 보내기"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.updateBtn, checkingUpdate && styles.disabledBtn]}
        onPress={handleCheckUpdate}
        disabled={checkingUpdate}
      >
        <Text style={styles.testBtnText}>
          {checkingUpdate ? "업데이트 확인 중..." : "원격 업데이트 지금 확인"}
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
    marginBottom: 12,
  },
  discordBtn: {
    backgroundColor: "#5865F2",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
    marginBottom: 12,
  },
  updateBtn: {
    backgroundColor: "#111827",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
  },
  albumBtn: {
    backgroundColor: "#059669",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
    marginBottom: 12,
  },
  disabledBtn: { opacity: 0.6 },
  testBtnText: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
});
