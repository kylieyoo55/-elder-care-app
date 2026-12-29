import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import * as FileSystem from "expo-file-system";
import {
  isGoogleVoiceConfigured,
  speakWithGoogleTts,
  transcribeWithGemini,
} from "./googleVoice";

const DEFAULT_VOICE_ID = "EXAVITQu4vr4xnSDxMaL";

export type AudioMode = "notifications" | "short" | "full" | "off";
export const AUDIO_MODE_KEY = "@elder_care_audio_mode_v1";

export async function loadAudioMode(): Promise<AudioMode> {
  try {
    const saved = await AsyncStorage.getItem(AUDIO_MODE_KEY);
    if (
      saved === "notifications" ||
      saved === "short" ||
      saved === "full" ||
      saved === "off"
    ) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return "short";
}

export async function saveAudioMode(mode: AudioMode): Promise<void> {
  try {
    await AsyncStorage.setItem(AUDIO_MODE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}

let activeSound: Audio.Sound | null = null;
let activeFileUri: string | null = null;
let playbackSeq = 0;

export function getElevenLabsConfig() {
  const apiKey = process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY?.trim() ?? "";
  const voiceId = process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;
  return { apiKey, voiceId };
}

export const hasElevenLabsKey = Boolean(getElevenLabsConfig().apiKey);
export const isVoiceConfigured = isGoogleVoiceConfigured || hasElevenLabsKey;
/** True when either Google Voice (preferred) or ElevenLabs fallback is configured. */
export const isElevenLabsConfigured = isVoiceConfigured;
export const activeVoiceProviderLabel = isGoogleVoiceConfigured
  ? hasElevenLabsKey
    ? "Google 음성 (ElevenLabs 예비)"
    : "Google 음성"
  : hasElevenLabsKey
    ? "ElevenLabs"
    : "미설정 (.env 확인 필요)";

/**
 * Stops any currently playing or in-flight ElevenLabs TTS audio immediately.
 */
export async function stopSpeaking(): Promise<void> {
  playbackSeq += 1;
  const soundToUnload = activeSound;
  const fileToDelete = activeFileUri;
  activeSound = null;
  activeFileUri = null;

  if (soundToUnload) {
    try {
      await soundToUnload.stopAsync();
    } catch {
      // Ignore if already stopped
    }
    try {
      await soundToUnload.unloadAsync();
    } catch {
      // Ignore if already unloaded
    }
  }

  if (fileToDelete) {
    FileSystem.deleteAsync(fileToDelete, { idempotent: true }).catch(() => {});
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    result += chars[b1 >> 2];
    result += chars[((b1 & 3) << 4) | (b2 >> 4)];
    result += i + 1 < bytes.length ? chars[((b2 & 15) << 2) | (b3 >> 6)] : "=";
    result += i + 2 < bytes.length ? chars[b3 & 63] : "=";
  }
  return result;
}

/**
 * Generates Korean/multilingual speech via ElevenLabs TTS and plays it on the device.
 * Automatically cancels any previous playing or pending TTS audio so voices never overlap.
 * Pass `{ waitForFinish: true }` to wait until audio finishes (e.g. before opening the mic).
 */
export async function speakWithElevenLabs(
  text: string,
  options?: { waitForFinish?: boolean }
): Promise<void> {
  const { apiKey, voiceId } = getElevenLabsConfig();
  if (!isGoogleVoiceConfigured && !apiKey) {
    throw new Error("음성 API 키(Google 또는 ElevenLabs)가 설정되지 않았습니다.");
  }

  await stopSpeaking();
  const mySeq = playbackSeq;

  let base64Audio: string | null = null;
  let lastError: unknown = null;

  if (isGoogleVoiceConfigured) {
    try {
      base64Audio = await speakWithGoogleTts(text);
    } catch (err) {
      lastError = err;
    }
  }

  if (mySeq !== playbackSeq) return;

  if (!base64Audio && apiKey) {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    });

    if (mySeq !== playbackSeq) return;

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`ElevenLabs TTS 오류 (${response.status}): ${errText || "요청 실패"}`);
    }

    const audioBuffer = await response.arrayBuffer();
    if (mySeq !== playbackSeq) return;
    base64Audio = arrayBufferToBase64(audioBuffer);
  }

  if (!base64Audio) {
    throw lastError instanceof Error
      ? lastError
      : new Error("음성 합성에 실패했습니다.");
  }

  const fileUri = `${FileSystem.cacheDirectory ?? ""}eldercare_tts_${Date.now()}_${mySeq}.mp3`;

  await FileSystem.writeAsStringAsync(fileUri, base64Audio, {
    encoding: FileSystem.EncodingType.Base64,
  });

  if (mySeq !== playbackSeq) {
    FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
    return;
  }

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: false,
  });

  const { sound } = await Audio.Sound.createAsync({ uri: fileUri }, { shouldPlay: true });

  if (mySeq !== playbackSeq) {
    sound.unloadAsync().catch(() => {});
    FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
    return;
  }

  activeSound = sound;
  activeFileUri = fileUri;

  const cleanup = () => {
    if (activeSound === sound) {
      activeSound = null;
      activeFileUri = null;
    }
    sound.unloadAsync().catch(() => {});
    FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
  };

  if (!options?.waitForFinish) {
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        cleanup();
      }
    });
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(safetyTimer);
      clearInterval(cancelCheck);
      resolve();
    };

    const safetyTimer = setTimeout(() => {
      cleanup();
      finish();
    }, 10000);

    const cancelCheck = setInterval(() => {
      if (mySeq !== playbackSeq) {
        finish();
      }
    }, 100);

    sound.setOnPlaybackStatusUpdate((status) => {
      if (!status.isLoaded) {
        if ("error" in status && status.error) {
          cleanup();
          finish();
        }
        return;
      }
      if (status.didJustFinish) {
        cleanup();
        finish();
      }
    });
  });
}

/**
 * Transcribes a recorded voice file using ElevenLabs Speech-to-Text (scribe_v1).
 */
export async function transcribeWithElevenLabs(audioUri: string): Promise<string> {
  const { apiKey } = getElevenLabsConfig();
  if (!isGoogleVoiceConfigured && !apiKey) {
    throw new Error("음성 인식 API 키(Google 또는 ElevenLabs)가 설정되지 않았습니다.");
  }

  let lastError: unknown = null;
  if (isGoogleVoiceConfigured) {
    try {
      const text = await transcribeWithGemini(audioUri);
      if (text) return text;
    } catch (err) {
      lastError = err;
    }
  }

  if (!apiKey) {
    throw lastError instanceof Error
      ? lastError
      : new Error("음성 인식에 실패했습니다.");
  }

  const uploadResult = await FileSystem.uploadAsync(
    "https://api.elevenlabs.io/v1/speech-to-text",
    audioUri,
    {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      parameters: {
        model_id: "scribe_v1",
        language_code: "kor",
      },
      headers: {
        "xi-api-key": apiKey,
      },
    }
  );

  if (uploadResult.status < 200 || uploadResult.status >= 300) {
    throw new Error(`ElevenLabs STT 오류 (${uploadResult.status}): ${uploadResult.body}`);
  }

  const parsed = JSON.parse(uploadResult.body) as { text?: string };
  return parsed.text?.trim() ?? "";
}
