import { Platform, Vibration } from "react-native";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { requireOptionalNativeModule } from "expo-modules-core";

interface KeepAwakeNativeModule {
  activate?: (tag?: string) => Promise<void>;
  deactivate?: (tag?: string) => Promise<void>;
}

// 이미 설치된 이전 APK에는 ExpoKeepAwake 네이티브 모듈이 없을 수 있으므로 optional로 불러온다
const nativeKeepAwake = requireOptionalNativeModule<KeepAwakeNativeModule>("ExpoKeepAwake");

const CUTE_RINGTONE = require("./assets/cute_ringtone.wav");
const SOS_RINGTONE = require("./assets/sos_ringtone.wav");
const RING_SAFETY_TIMEOUT_MS = 40 * 1000;

let ringSeq = 0;
let activeRingSound: Audio.Sound | null = null;
let ringTimeoutId: ReturnType<typeof setTimeout> | null = null;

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

export async function startNativeRingtone(isSos: boolean): Promise<void> {
  await stopNativeRingtone();
  const mySeq = ringSeq;

  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });
  } catch {}

  if (mySeq !== ringSeq) return;

  try {
    const { sound } = await Audio.Sound.createAsync(
      isSos ? SOS_RINGTONE : CUTE_RINGTONE,
      { shouldPlay: true, isLooping: true, volume: 1.0 }
    );
    if (mySeq !== ringSeq) {
      await sound.stopAsync().catch(() => {});
      await sound.unloadAsync().catch(() => {});
      return;
    }
    activeRingSound = sound;
    if (Platform.OS === "android") {
      try {
        Vibration.vibrate([0, 500, 300, 500], true);
      } catch {}
    }
    ringTimeoutId = setTimeout(() => {
      if (mySeq === ringSeq) {
        stopNativeRingtone().catch(() => {});
      }
    }, RING_SAFETY_TIMEOUT_MS);
  } catch {}
}

export async function stopNativeRingtone(): Promise<void> {
  ringSeq += 1;
  if (ringTimeoutId) {
    clearTimeout(ringTimeoutId);
    ringTimeoutId = null;
  }
  try {
    Vibration.cancel();
  } catch {}
  const soundToStop = activeRingSound;
  activeRingSound = null;
  if (soundToStop) {
    await soundToStop.stopAsync().catch(() => {});
    await soundToStop.unloadAsync().catch(() => {});
  }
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
