import React, { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Updates from "expo-updates";
import {
  isDiscordConfigured,
  isDiscordReplyConfigured,
  sendDiscordAlert,
} from "../services/discord";
import {
  AudioMode,
  isElevenLabsConfigured,
  loadAudioMode,
  saveAudioMode,
  speakWithElevenLabs,
  stopSpeaking,
} from "../services/elevenlabs";
import { isFirebaseConfigured } from "../services/firebase";
import { loadLocalAlbumPhotos } from "../services/localAlbum";
import { isNtfyConfigured, sendNtfyAlert } from "../services/ntfy";

interface SettingsScreenProps {
  audioMode?: AudioMode;
  onChangeAudioMode?: (mode: AudioMode) => void;
}

const AUDIO_MODE_OPTIONS: Array<{
  value: AudioMode;
  title: string;
  desc: string;
}> = [
  {
    value: "notifications",
    title: "알림만 듣기",
    desc: "가족 답장 · 원격 알림만 음성으로 들려줘요",
  },
  {
    value: "short",
    title: "짧은 안내 + 알림 (추천)",
    desc: '알림 + 녹음할 때 "말씀해 주세요" 짧게 안내해요',
  },
  {
    value: "full",
    title: "자세한 안내 + 알림",
    desc: "알림 + 모든 버튼 설명을 음성으로 들려줘요",
  },
  {
    value: "off",
    title: "무음",
    desc: "모든 음성 안내를 끕니다",
  },
];

export function SettingsScreen({ audioMode: propAudioMode, onChangeAudioMode }: SettingsScreenProps) {
  const [testingVoice, setTestingVoice] = useState(false);
  const [testingDiscord, setTestingDiscord] = useState(false);
  const [testingNtfy, setTestingNtfy] = useState(false);
  const [albumStatus, setAlbumStatus] = useState("확인 중...");
  const [refreshingAlbum, setRefreshingAlbum] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [localAudioMode, setLocalAudioMode] = useState<AudioMode>(propAudioMode ?? "short");

  const activeAudioMode = propAudioMode ?? localAudioMode;

  useEffect(() => {
    if (propAudioMode) return;
    loadAudioMode().then(setLocalAudioMode).catch(() => {});
  }, [propAudioMode]);

  const handleSelectAudioMode = async (mode: AudioMode) => {
    setLocalAudioMode(mode);
    await stopSpeaking();
    await saveAudioMode(mode);
    onChangeAudioMode?.(mode);
  };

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

  const handleTestNtfy = async () => {
    if (!isNtfyConfigured) {
      Alert.alert("ntfy 테스트", "EXPO_PUBLIC_NTFY_TOPIC이 설정되지 않았습니다.");
      return;
    }
    setTestingNtfy(true);
    try {
      await sendNtfyAlert({
        title: "🔔 ntfy 긴급 벨소리 테스트",
        message: "부모님 전화/SOS가 오면 이렇게 긴급 벨소리가 울립니다!",
        priority: 5,
        tags: ["bell"],
      });
      Alert.alert("ntfy 테스트", "자녀 폰 ntfy 앱으로 긴급 알림을 보냈습니다!");
    } catch (error) {
      const message = error instanceof Error ? error.message : "ntfy 테스트 전송에 실패했습니다.";
      Alert.alert("ntfy 테스트", message);
    } finally {
      setTestingNtfy(false);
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>앱 정보 및 연결 상태</Text>
      <Text style={styles.row}>프로젝트: elder-care-app</Text>
      <Text style={styles.row}>SDK: Expo 51 (APK preview 준비)</Text>
      <Text style={styles.row}>업데이트 채널: {Updates.channel ?? "로컬/개발"}</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>🔊 음성 안내 설정</Text>
        <View style={styles.modeList}>
          {AUDIO_MODE_OPTIONS.map((opt) => {
            const selected = activeAudioMode === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.modeOption, selected && styles.modeOptionSelected]}
                onPress={() => handleSelectAudioMode(opt.value)}
                activeOpacity={0.8}
              >
                <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
                  {selected ? <View style={styles.radioInner} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modeTitle, selected && styles.modeTitleSelected]}>
                    {opt.title}
                  </Text>
                  <Text style={styles.modeDesc}>{opt.desc}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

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
          ntfy 긴급 벨소리: {isNtfyConfigured ? "연결됨" : "미설정 (.env 확인 필요)"}
        </Text>
        <Text style={styles.statusRow}>로컬 앨범: {albumStatus}</Text>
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
        style={[styles.ntfyBtn, testingNtfy && styles.disabledBtn]}
        onPress={handleTestNtfy}
        disabled={testingNtfy}
      >
        <Text style={styles.testBtnText}>
          {testingNtfy ? "벨소리 전송 중..." : "ntfy 긴급 벨소리 테스트"}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  content: { padding: 24, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: "800", color: "#111827", marginBottom: 16 },
  row: { fontSize: 18, color: "#374151", marginBottom: 10 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 18,
    marginTop: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  cardTitle: { fontSize: 20, fontWeight: "700", color: "#111827", marginBottom: 12 },
  modeList: { gap: 10 },
  modeOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    backgroundColor: "#F9FAFB",
  },
  modeOptionSelected: {
    borderColor: "#059669",
    backgroundColor: "#ECFDF5",
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterSelected: { borderColor: "#059669" },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#059669" },
  modeTitle: { fontSize: 17, fontWeight: "700", color: "#111827" },
  modeTitleSelected: { color: "#065F46" },
  modeDesc: { fontSize: 14, color: "#4B5563", marginTop: 2 },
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
  ntfyBtn: {
    backgroundColor: "#DC2626",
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
