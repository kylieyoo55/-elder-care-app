import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Audio } from "expo-av";
import {
  isElevenLabsConfigured,
  speakWithElevenLabs,
  transcribeWithElevenLabs,
} from "../services/elevenlabs";
import {
  isFirebaseConfigured,
  saveCheckIn,
  uploadVoiceRecording,
} from "../services/firebase";
import {
  playRecordedAudio,
  startVoiceRecording,
  stopVoiceRecording,
} from "../services/voiceRecorder";

export function HomeScreen() {
  const [checkedInAt, setCheckedInAt] = useState<string | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [lastAudioUri, setLastAudioUri] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheckIn = async () => {
    const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setCheckedInAt(now);
    setBusy(true);
    setStatusMessage(null);

    try {
      const synced = await saveCheckIn({ note: `안부 확인 (${now})` });
      if (isElevenLabsConfigured) {
        await speakWithElevenLabs("오늘 안부가 잘 전달되었습니다. 건강한 하루 보내세요.");
      }
      setStatusMessage(
        synced ? "Firebase에 안부가 저장되었습니다." : "기기에 안부가 기록되었습니다. (Firebase 미연결)"
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "처리 중 오류가 발생했습니다.";
      Alert.alert("안내", message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRecording = async () => {
    if (recording) {
      setBusy(true);
      setStatusMessage("음성을 저장하는 중...");
      try {
        const { uri } = await stopVoiceRecording(recording);
        setRecording(null);
        setLastAudioUri(uri);

        let sttText: string | null = null;
        if (isElevenLabsConfigured) {
          try {
            sttText = await transcribeWithElevenLabs(uri);
            if (sttText) setTranscript(sttText);
          } catch {
            // STT 실패 시에도 녹음 파일 저장은 계속 진행
          }
        }

        let audioUrl: string | null = null;
        if (isFirebaseConfigured) {
          audioUrl = await uploadVoiceRecording(uri);
          await saveCheckIn({
            note: sttText ? `음성 안부: ${sttText}` : "음성 안부 녹음",
            audioUrl,
            transcript: sttText,
          });
        }

        const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setCheckedInAt(now);
        setStatusMessage(
          audioUrl
            ? "음성 녹음이 Firebase에 업로드되었습니다."
            : "음성이 기기에 녹음되었습니다. (Firebase 미연결)"
        );
      } catch (error) {
        setRecording(null);
        const message = error instanceof Error ? error.message : "녹음 저장에 실패했습니다.";
        Alert.alert("오류", message);
      } finally {
        setBusy(false);
      }
      return;
    }

    try {
      setTranscript(null);
      setStatusMessage(null);
      const activeRecording = await startVoiceRecording();
      setRecording(activeRecording);
    } catch (error) {
      const message = error instanceof Error ? error.message : "녹음을 시작할 수 없습니다.";
      Alert.alert("마이크 오류", message);
    }
  };

  const handlePlayLast = async () => {
    if (!lastAudioUri) return;
    try {
      await playRecordedAudio(lastAudioUri);
    } catch (error) {
      const message = error instanceof Error ? error.message : "재생에 실패했습니다.";
      Alert.alert("재생 오류", message);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.greeting}>안녕하세요</Text>
      <Text style={styles.subtitle}>
        {checkedInAt ? `오늘 ${checkedInAt}에 안부를 남겼어요.` : "오늘 컨디션은 어떠신가요?"}
      </Text>

      <TouchableOpacity
        style={[styles.primaryBtn, busy && styles.disabledBtn]}
        onPress={handleCheckIn}
        disabled={busy || Boolean(recording)}
        activeOpacity={0.85}
      >
        <Text style={styles.primaryBtnText}>오늘 안부 확인하기</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.voiceBtn,
          recording && styles.recordingBtn,
          busy && styles.disabledBtn,
        ]}
        onPress={handleToggleRecording}
        disabled={busy}
        activeOpacity={0.85}
      >
        <Text style={styles.voiceBtnText}>
          {recording ? "녹음 중지 및 저장" : "음성으로 안부 남기기"}
        </Text>
      </TouchableOpacity>

      {lastAudioUri && !recording ? (
        <TouchableOpacity style={styles.replayBtn} onPress={handlePlayLast} activeOpacity={0.85}>
          <Text style={styles.replayBtnText}>방금 녹음한 목소리 듣기</Text>
        </TouchableOpacity>
      ) : null}

      {busy ? <ActivityIndicator size="large" color="#16A34A" style={styles.loader} /> : null}
      {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
      {transcript ? <Text style={styles.transcriptText}>인식된 내용: "{transcript}"</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: "center", backgroundColor: "#F9FAFB" },
  greeting: { fontSize: 34, fontWeight: "800", color: "#111827", marginBottom: 8 },
  subtitle: { fontSize: 20, color: "#374151", marginBottom: 28 },
  primaryBtn: {
    backgroundColor: "#16A34A",
    paddingVertical: 22,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 14,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 24, fontWeight: "700" },
  voiceBtn: {
    backgroundColor: "#2563EB",
    paddingVertical: 22,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 14,
  },
  recordingBtn: { backgroundColor: "#DC2626" },
  voiceBtnText: { color: "#FFFFFF", fontSize: 22, fontWeight: "700" },
  replayBtn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  replayBtnText: { color: "#111827", fontSize: 18, fontWeight: "600" },
  disabledBtn: { opacity: 0.6 },
  loader: { marginTop: 18 },
  statusText: { marginTop: 16, fontSize: 16, color: "#065F46", textAlign: "center" },
  transcriptText: { marginTop: 8, fontSize: 16, color: "#1F2937", textAlign: "center" },
});
