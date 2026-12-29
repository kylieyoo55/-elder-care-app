import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { requireOptionalNativeModule } from "expo-modules-core";

interface KeepAwakeNativeModule {
  activate?: (tag?: string) => Promise<void>;
  deactivate?: (tag?: string) => Promise<void>;
}

// 이미 설치된 이전 APK에는 ExpoKeepAwake 네이티브 모듈이 없을 수 있으므로 optional로 불러온다
const nativeKeepAwake = requireOptionalNativeModule<KeepAwakeNativeModule>("ExpoKeepAwake");

export async function activateCallKeepAwake(): Promise<void> {
  try {
    await nativeKeepAwake?.activate?.("active-call");
  } catch {}
}

export async function deactivateCallKeepAwake(): Promise<void> {
  try {
    await nativeKeepAwake?.deactivate?.("active-call");
  } catch {}
}

export async function setupCallAudioMode(): Promise<void> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
    staysActiveInBackground: true,
    interruptionModeIOS: InterruptionModeIOS.DoNotMix,
    interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
    shouldDuckAndroid: false,
    playThroughEarpieceAndroid: false,
  });
}

export async function resetNormalAudioMode(): Promise<void> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });
}
