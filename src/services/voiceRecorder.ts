import { Audio } from "expo-av";

export async function ensureMicPermissionOnce(): Promise<boolean> {
  const current = await Audio.getPermissionsAsync();
  if (current.granted) return true;
  if (current.canAskAgain === false) return false;
  const requested = await Audio.requestPermissionsAsync();
  return requested.granted;
}

export async function startVoiceRecording(): Promise<Audio.Recording> {
  const granted = await ensureMicPermissionOnce();
  if (!granted) {
    throw new Error("마이크 권한이 필요합니다. 기기 설정에서 마이크 권한을 허용해주세요.");
  }

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  const { recording } = await Audio.Recording.createAsync(
    Audio.RecordingOptionsPresets.HIGH_QUALITY
  );
  return recording;
}

export async function stopVoiceRecording(
  recording: Audio.Recording
): Promise<{ uri: string; durationMillis: number }> {
  const status = await recording.getStatusAsync();
  await recording.stopAndUnloadAsync();
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
  });

  const uri = recording.getURI();
  if (!uri) {
    throw new Error("녹음 파일을 저장하지 못했습니다.");
  }

  return {
    uri,
    durationMillis: status.isRecording ? status.durationMillis : 0,
  };
}

export async function playRecordedAudio(uri: string): Promise<Audio.Sound> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
  });

  const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true });
  sound.setOnPlaybackStatusUpdate((status) => {
    if (status.isLoaded && status.didJustFinish) {
      sound.unloadAsync().catch(() => {});
    }
  });
  return sound;
}
