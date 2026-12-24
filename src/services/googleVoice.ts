import * as FileSystem from "expo-file-system";

export function getGoogleVoiceApiKey(): string {
  return (
    process.env.EXPO_PUBLIC_GOOGLE_VOICE_API_KEY?.trim() ||
    process.env.EXPO_PUBLIC_GOOGLE_API_KEY?.trim() ||
    ""
  );
}

export const isGoogleVoiceConfigured = Boolean(getGoogleVoiceApiKey());

/**
 * Generates Korean speech MP3 (base64) via Google Cloud Text-to-Speech (Neural2).
 */
export async function speakWithGoogleTts(text: string): Promise<string> {
  const apiKey = getGoogleVoiceApiKey();
  if (!apiKey) {
    throw new Error("EXPO_PUBLIC_GOOGLE_VOICE_API_KEY가 설정되지 않았습니다.");
  }

  const response = await fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text },
        voice: {
          languageCode: "ko-KR",
          name: "ko-KR-Neural2-A",
        },
        audioConfig: {
          audioEncoding: "MP3",
          speakingRate: 0.95,
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Google TTS 오류 (${response.status}): ${errText.slice(0, 180) || "요청 실패"}`);
  }

  const data = (await response.json()) as { audioContent?: string };
  if (!data?.audioContent) {
    throw new Error("Google TTS 응답에 오디오 데이터가 없습니다.");
  }
  return data.audioContent;
}

/**
 * Transcribes a recorded Korean audio file using Gemini 2.5 Flash audio understanding.
 */
export async function transcribeWithGemini(audioUri: string): Promise<string> {
  const apiKey = getGoogleVoiceApiKey();
  if (!apiKey) {
    throw new Error("EXPO_PUBLIC_GOOGLE_VOICE_API_KEY가 설정되지 않았습니다.");
  }

  const base64Audio = await FileSystem.readAsStringAsync(audioUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: "이 한국어 음성을 듣고 화자가 말한 내용만 정확하게 받아쓰기 해주세요. 다른 설명이나 따옴표 없이 받아쓴 문장만 출력하세요.",
              },
              {
                inline_data: {
                  mime_type: "audio/mp4",
                  data: base64Audio,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Google Gemini STT 오류 (${response.status}): ${errText.slice(0, 180) || "요청 실패"}`
    );
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return text.replace(/^["'“”]+|["'“”]+$/g, "").trim();
}
