import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";

const DEFAULT_VOICE_ID = "EXAVITQu4vr4xnSDxMaL";

export function getElevenLabsConfig() {
  const apiKey = process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY?.trim() ?? "";
  const voiceId = process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;
  return { apiKey, voiceId };
}

export const isElevenLabsConfigured = Boolean(getElevenLabsConfig().apiKey);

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
 */
export async function speakWithElevenLabs(text: string): Promise<void> {
  const { apiKey, voiceId } = getElevenLabsConfig();
  if (!apiKey) {
    throw new Error("EXPO_PUBLIC_ELEVENLABS_API_KEY가 설정되지 않았습니다.");
  }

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

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`ElevenLabs TTS 오류 (${response.status}): ${errText || "요청 실패"}`);
  }

  const audioBuffer = await response.arrayBuffer();
  const base64Audio = arrayBufferToBase64(audioBuffer);
  const fileUri = `${FileSystem.cacheDirectory ?? ""}elevenlabs_tts_${Date.now()}.mp3`;

  await FileSystem.writeAsStringAsync(fileUri, base64Audio, {
    encoding: FileSystem.EncodingType.Base64,
  });

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
  });

  const { sound } = await Audio.Sound.createAsync({ uri: fileUri }, { shouldPlay: true });
  sound.setOnPlaybackStatusUpdate((status) => {
    if (status.isLoaded && status.didJustFinish) {
      sound.unloadAsync().catch(() => {});
      FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
    }
  });
}

/**
 * Transcribes a recorded voice file using ElevenLabs Speech-to-Text (scribe_v1).
 */
export async function transcribeWithElevenLabs(audioUri: string): Promise<string> {
  const { apiKey } = getElevenLabsConfig();
  if (!apiKey) {
    throw new Error("EXPO_PUBLIC_ELEVENLABS_API_KEY가 설정되지 않았습니다.");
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
