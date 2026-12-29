import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from "react-native";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CallWebView } from "../components/CallWebView";
import { resetNormalAudioMode, setupCallAudioMode } from "../services/callAudio";
import { keepWebViewsAlive, startCallService, stopCallService } from "../../modules/call-service";
import { Card3D, GradientColors } from "../components/Card3D";
import { CalendarModal } from "../components/CalendarModal";
import { MedicationModal } from "../components/MedicationModal";
import { FAMILY_CONTACTS } from "../config/family";
import {
  AudioMode,
  isElevenLabsConfigured,
  loadAudioMode,
  saveAudioMode,
  speakWithElevenLabs,
  stopSpeaking,
  transcribeWithElevenLabs,
} from "../services/elevenlabs";
import {
  ActiveFamilyCallState,
  CAREGIVER_WEB_URL,
  clearActiveFamilyCall,
  isFirebaseConfigured,
  logCaregiverEvent,
  markActiveFamilyCallConnected,
  postFamilyChatMessage,
  recordFamilyMedDone,
  setActiveFamilyCall,
  setActiveFamilyTaxi,
  subscribeActiveFamilyCall,
  subscribeFamilyActiveAlert,
  subscribeFamilyLatestMessage,
  subscribeFamilyMemberProfiles,
} from "../services/firebase";
import { sendWebPushToFamily } from "../services/webPush";
import { AlbumPhoto, FALLBACK_ALBUM_PHOTOS, loadLocalAlbumPhotos } from "../services/localAlbum";
import { getCurrentLocationInfo } from "../services/location";
import {
  isNtfyConfigured,
  notifyNtfyCallRing,
  notifyNtfyQuietInfo,
  notifyNtfySos,
  notifyNtfyTaxiRequest,
  notifyNtfyVoiceMessage,
} from "../services/ntfy";
import {
  CATEGORY_META,
  findPendingMedEvent,
  formatDateKo,
  formatTimeShort,
  formatTimeSpoken,
  getNextEvent,
  parseVoiceSchedule,
  toDateKey,
  useEvents,
} from "../services/schedule";
import {
  findNextPendingRoutine,
  getPersonLabel,
  isRoutineTakenToday,
  parseVoiceMedRoutine,
  useMedRoutines,
} from "../services/medications";
import { ContactSleepStatus, getContactSleepStatus } from "../services/timezone";
import {
  ensureMicPermissionOnce,
  startVoiceRecording,
  stopVoiceRecording,
} from "../services/voiceRecorder";
import { createCallRoom } from "../services/voiceCall";
import { FamilyContact, MedRoutine, MemberProfileOverride } from "../types";
import { SettingsScreen } from "./SettingsScreen";

const HOLD_DURATION_MS = 1000;
const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000;
const ALBUM_SLIDE_INTERVAL_MS = 6000;
const LAST_REPLY_ID_KEY = "@elder_care_last_reply_id_v1";
const MEMBER_PROFILES_KEY = "@elder_care_member_profiles_v1";

const BG: GradientColors = ["#F6F4FC", "#EDE9FA", "#E2DAF7"];
const GLASS: GradientColors = ["#FFFFFF", "#FBF9FF"];
const INSULIN_COLORS: GradientColors = ["#34D399", "#059669"];
const MEDICINE_COLORS: GradientColors = ["#60A5FA", "#2563EB"];
const TAXI_COLORS: GradientColors = ["#FDE047", "#F59E0B"];
const SCHEDULE_COLORS: GradientColors = ["#FFFFFF", "#F3F0FF"];
const MSG_COLORS: GradientColors = ["#8B7BF7", "#6D5DF6"];
const MIC_COLORS: GradientColors = ["#FFFFFF", "#F3F0FF"];
const MIC_REC_COLORS: GradientColors = ["#FF7A7A", "#D92D2D"];
const SOS_COLORS: GradientColors = ["#FF6B6B", "#D81F1F"];

type MedKind = "insulin" | "medicine";

interface FamilyReply {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
}

interface TaxiDispatchInfo {
  plate: string;
  eta: string | null;
  raw: string;
  sender: string;
}

interface ActiveAlert {
  badge: string;
  title: string;
  body: string;
  speech: string;
  kind: "insulin" | "medicine" | "taxi" | "schedule";
  routineId?: string;
  eventId?: string;
}

function formatCallDuration(totalSeconds: number) {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function formatKoreanClock(now: Date) {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const dateLabel = `${now.getMonth() + 1}월 ${now.getDate()}일 (${days[now.getDay()]})`;
  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "오후" : "오전";
  hours = hours % 12 || 12;
  return { dateLabel, timeLabel: `${ampm} ${hours}:${minutes}` };
}

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { events, addEvent, setDone, removeEvent } = useEvents();
  const {
    routines: medRoutines,
    addRoutine: addMedRoutine,
    markRoutineTaken: markMedRoutineTaken,
    removeRoutine: removeMedRoutine,
  } = useMedRoutines();

  const [clock, setClock] = useState(() => formatKoreanClock(new Date()));
  const [audioMode, setAudioMode] = useState<AudioMode>("short");
  const lastNonOffModeRef = useRef<Exclude<AudioMode, "off">>("short");
  const [promptingMode, setPromptingMode] = useState<"none" | "schedule" | "message" | "med">("none");
  const [isAlbumMode, setIsAlbumMode] = useState(false);
  const [albumPhotos, setAlbumPhotos] = useState<AlbumPhoto[]>(FALLBACK_ALBUM_PHOTOS);
  const [slideIndex, setSlideIndex] = useState(0);
  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);

  const [showCalendar, setShowCalendar] = useState(false);
  const [showMedModal, setShowMedModal] = useState(false);
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [processing, setProcessing] = useState(false);
  const [msgRecording, setMsgRecording] = useState<Audio.Recording | null>(null);
  const [msgSending, setMsgSending] = useState(false);
  const [medRecording, setMedRecording] = useState<Audio.Recording | null>(null);
  const [medProcessing, setMedProcessing] = useState(false);
  const [latestReply, setLatestReply] = useState<FamilyReply | null>(null);
  const [showReplyPopup, setShowReplyPopup] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const lastSeenReplyIdRef = useRef<string | null>(null);
  const alertedMedKeysRef = useRef<Set<string>>(new Set());
  const alertedEventKeysRef = useRef<Set<string>>(new Set());

  const [medOverride, setMedOverride] = useState<MedKind | null>(null);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, MemberProfileOverride>>({});
  const [activeContact, setActiveContact] = useState<FamilyContact | null>(null);
  const [showCallOverlay, setShowCallOverlay] = useState(false);
  const [isEmergencyCall, setIsEmergencyCall] = useState(false);
  const [callRoomUrl, setCallRoomUrl] = useState<string | null>(null);
  const [callStatus, setCallStatus] = useState<"connecting" | "connected" | "ended">("connecting");
  const [incomingCall, setIncomingCall] = useState<ActiveFamilyCallState | null>(null);
  const incomingRingSoundRef = useRef<Audio.Sound | null>(null);
  const incomingCallRoomRef = useRef<string | null>(null);

  const stopIncomingRing = useCallback(() => {
    try {
      Vibration.cancel();
    } catch {}
    const s = incomingRingSoundRef.current;
    incomingRingSoundRef.current = null;
    if (s) {
      s.stopAsync().catch(() => {});
      s.unloadAsync().catch(() => {});
    }
  }, []);

  const startIncomingRing = useCallback(async () => {
    stopIncomingRing();
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
        interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: false,
      });
      const { sound } = await Audio.Sound.createAsync(
        require("../../assets/audio/cute_ringtone.wav"),
        { shouldPlay: true, isLooping: true, volume: 1.0 }
      );
      incomingRingSoundRef.current = sound;
      if (Platform.OS === "android") {
        try {
          Vibration.vibrate([0, 500, 300, 500], true);
        } catch {}
      }
    } catch {
      // Fallback gracefully if audio fails to load
    }
  }, [stopIncomingRing]);
  const [callSeconds, setCallSeconds] = useState(0);
  const [sleepingNotice, setSleepingNotice] = useState<{
    contact: FamilyContact;
    status: ContactSleepStatus;
  } | null>(null);
  const [showMedDone, setShowMedDone] = useState(false);
  const [medDoneKind, setMedDoneKind] = useState<MedKind>("insulin");
  const [medCountdown, setMedCountdown] = useState(3);
  const [taxiStep, setTaxiStep] = useState<"none" | "choose" | "status">("none");
  const [taxiDestination, setTaxiDestination] = useState<"집으로" | "병원으로">("병원으로");
  const [taxiLocationText, setTaxiLocationText] = useState<string | null>(null);
  const [taxiSending, setTaxiSending] = useState(false);
  const [taxiDispatch, setTaxiDispatch] = useState<TaxiDispatchInfo | null>(null);
  const [showSosDone, setShowSosDone] = useState(false);
  const [sosLocationText, setSosLocationText] = useState<string | null>(null);

  const medProgress = useRef(new Animated.Value(0)).current;
  const sosProgress = useRef(new Animated.Value(0)).current;
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callStartedAtRef = useRef<number>(0);
  const lastBusyReplyIdRef = useRef<string | null>(null);
  const isRingingSingleCallRef = useRef<boolean>(false);
  const callSessionIdRef = useRef<number>(0);
  const scheduleHoldActiveRef = useRef<boolean>(false);
  const messageHoldActiveRef = useRef<boolean>(false);
  const scheduleRecRef = useRef<Audio.Recording | null>(null);
  const messageRecRef = useRef<Audio.Recording | null>(null);
  const activeCallRoomIdRef = useRef<string | null>(null);
  const callSecondsRef = useRef<number>(0);

  const stopCallRinging = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  const closeCallOverlay = useCallback(
    (notifyEndedMessage = false) => {
      const hadRoom = Boolean(activeCallRoomIdRef.current);
      const durationSec = callSecondsRef.current;
      callSessionIdRef.current += 1;
      activeCallRoomIdRef.current = null;
      callSecondsRef.current = 0;
      stopCallRinging();
      clearActiveFamilyCall().catch(() => {});
      if (notifyEndedMessage && hadRoom) {
        postFamilyChatMessage({
          sender: "부모님",
          role: "parent",
          kind: "call_ended",
          text:
            durationSec > 0
              ? `📵 통화가 종료되었어요 (${formatCallDuration(durationSec)})`
              : "📵 부모님이 전화를 끊으셨어요",
        }).catch(() => {});
      }
      setCallRoomUrl(null);
      setShowCallOverlay(false);
      setIsEmergencyCall(false);
      setCallStatus("connecting");
      setCallSeconds(0);
      setSosLocationText(null);
      stopCallService();
      resetNormalAudioMode().catch(() => {});
    },
    [stopCallRinging]
  );

  const now = new Date();
  const contacts: FamilyContact[] = FAMILY_CONTACTS.map((c) => {
    const ov = memberProfiles[c.id];
    if (!ov) return c;
    return {
      ...c,
      photo: ov.photoDataUrl ? { uri: ov.photoDataUrl } : c.photo,
      timeZone: ov.timeZone ?? c.timeZone,
      locationLabel: ov.locationLabel ?? c.locationLabel,
      sleepEnabled: ov.sleepEnabled ?? c.sleepEnabled,
      sleepStartHour: ov.sleepStartHour ?? c.sleepStartHour,
      sleepEndHour: ov.sleepEndHour ?? c.sleepEndHour,
    };
  });
  const nextEvent = getNextEvent(events, now);
  const pendingMed = findPendingMedEvent(events, now);
  const activeMedRoutine = findNextPendingRoutine(medRoutines, now, medOverride ?? undefined);
  const medKind: MedKind =
    medOverride ??
    activeMedRoutine?.kind ??
    (pendingMed && pendingMed.category === "medicine" ? "medicine" : "insulin");

  const speak = useCallback(
    (text: string) => {
      if (audioMode === "off" || !isElevenLabsConfigured) return;
      speakWithElevenLabs(text).catch(() => {});
    },
    [audioMode]
  );

  const speakFull = useCallback(
    (text: string) => {
      if (audioMode !== "full" || !isElevenLabsConfigured) return;
      speakWithElevenLabs(text).catch(() => {});
    },
    [audioMode]
  );

  const handleChangeAudioMode = useCallback((mode: AudioMode) => {
    setAudioMode(mode);
    if (mode !== "off") {
      lastNonOffModeRef.current = mode;
    }
  }, []);

  useEffect(() => {
    loadAudioMode()
      .then((saved) => {
        setAudioMode(saved);
        if (saved !== "off") {
          lastNonOffModeRef.current = saved;
        }
      })
      .catch(() => {});
  }, []);

  const hasActiveModal =
    showCallOverlay ||
    Boolean(sleepingNotice) ||
    showMedDone ||
    showMedModal ||
    Boolean(medRecording) ||
    medProcessing ||
    taxiStep !== "none" ||
    showSosDone ||
    showCalendar ||
    showSettings ||
    Boolean(recording) ||
    processing ||
    promptingMode !== "none" ||
    Boolean(msgRecording) ||
    msgSending ||
    showReplyPopup ||
    Boolean(activeAlert);

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (hasActiveModal || isAlbumMode) return;
    inactivityTimerRef.current = setTimeout(() => setIsAlbumMode(true), INACTIVITY_TIMEOUT_MS);
  }, [hasActiveModal, isAlbumMode]);

  useEffect(() => {
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer]);

  useEffect(() => {
    const id = setInterval(() => setClock(formatKoreanClock(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  const refreshAlbumPhotos = useCallback(() => {
    loadLocalAlbumPhotos()
      .then(({ photos }) => {
        setAlbumPhotos(photos);
        setSlideIndex((prev) => (prev >= photos.length ? 0 : prev));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshAlbumPhotos();
  }, [refreshAlbumPhotos]);

  useEffect(() => {
    if (!isAlbumMode) return;
    refreshAlbumPhotos();
    const id = setInterval(
      () => setSlideIndex((p) => (p + 1) % Math.max(albumPhotos.length, 1)),
      ALBUM_SLIDE_INTERVAL_MS
    );
    return () => clearInterval(id);
  }, [isAlbumMode, albumPhotos.length, refreshAlbumPhotos]);

  useEffect(() => {
    if (!showCallOverlay || callStatus !== "connected") return;
    const id = setInterval(() => {
      setCallSeconds((prev) => {
        const next = prev + 1;
        callSecondsRef.current = next;
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [showCallOverlay, callStatus]);

  useEffect(() => {
    if (!showCallOverlay || callStatus !== "connecting") {
      stopCallRinging();
    }
  }, [showCallOverlay, callStatus, stopCallRinging]);

  useEffect(() => {
    return () => {
      stopCallRinging();
      stopCallService();
    };
  }, [stopCallRinging]);

  useEffect(() => {
    isRingingSingleCallRef.current =
      showCallOverlay && callStatus === "connecting" && !isEmergencyCall;
  }, [showCallOverlay, callStatus, isEmergencyCall]);

  useEffect(() => {
    if (!showCallOverlay) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        startCallService();
        keepWebViewsAlive();
      } else if (state === "background" || state === "inactive") {
        keepWebViewsAlive();
      }
    });
    return () => sub.remove();
  }, [showCallOverlay]);

  useEffect(() => {
    if (!showCallOverlay || callStatus !== "ended") return;
    const id = setTimeout(() => {
      closeCallOverlay();
    }, 1500);
    return () => clearTimeout(id);
  }, [showCallOverlay, callStatus, closeCallOverlay]);

  // 집전화처럼: 상대방(자녀)이 끊으면 같이 종료 + 자녀가 부모님께 걸면 수신 화면 표시
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    return subscribeActiveFamilyCall((state) => {
      // 1. Outgoing or active call ended remotely
      if (
        showCallOverlay &&
        activeCallRoomIdRef.current &&
        state.roomId === activeCallRoomIdRef.current &&
        (state.active === false || state.status === "ended")
      ) {
        stopCallRinging();
        setCallRoomUrl(null);
        setCallStatus((prev) => (prev === "ended" ? prev : "ended"));
      }

      // 2. Incoming call from child (집전화처럼 받기)
      if (
        state.active === true &&
        state.direction === "toParent" &&
        state.status === "ringing" &&
        state.parentUrl
      ) {
        if (!showCallOverlay && incomingCallRoomRef.current !== (state.roomId || "incoming")) {
          incomingCallRoomRef.current = state.roomId || "incoming";
          setIsAlbumMode(false);
          setIncomingCall(state);
          startIncomingRing().catch(() => {});
          speak(`${state.callerName || "자녀"}님이 전화했어요. 초록색 전화 받기 버튼을 눌러주세요.`);
        }
      } else if (
        incomingCallRoomRef.current &&
        (state.active === false || state.status === "ended" || state.status === "connected")
      ) {
        incomingCallRoomRef.current = null;
        stopIncomingRing();
        setIncomingCall(null);
      }
    });
  }, [showCallOverlay, stopCallRinging, startIncomingRing, stopIncomingRing, speak]);

  useEffect(() => {
    return () => stopIncomingRing();
  }, [stopIncomingRing]);

  const handleBusyReplyDuringCall = useCallback(
    (reply: FamilyReply) => {
      if (reply.id === lastBusyReplyIdRef.current) return;
      lastBusyReplyIdRef.current = reply.id;
      lastSeenReplyIdRef.current = reply.id;
      AsyncStorage.setItem(LAST_REPLY_ID_KEY, reply.id).catch(() => {});

      closeCallOverlay();
      setLatestReply(reply);
      setIsAlbumMode(false);
      setShowReplyPopup(true);
      speak(
        `${reply.authorName}님이 지금 통화가 어려워서 메시지를 보냈어요. ${reply.content}`
      );
    },
    [closeCallOverlay, speak]
  );

  useEffect(() => {
    if (!showMedDone) return;
    setMedCountdown(3);
    const interval = setInterval(() => {
      setMedCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setShowMedDone(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [showMedDone]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);

  const handleIncomingReply = useCallback(
    (reply: FamilyReply) => {
      if (
        isRingingSingleCallRef.current &&
        reply.id !== lastSeenReplyIdRef.current &&
        Date.parse(reply.timestamp) > callStartedAtRef.current
      ) {
        handleBusyReplyDuringCall(reply);
        return;
      }

      setLatestReply(reply);
      if (reply.id !== lastSeenReplyIdRef.current) {
        lastSeenReplyIdRef.current = reply.id;
        AsyncStorage.setItem(LAST_REPLY_ID_KEY, reply.id).catch(() => {});
        setIsAlbumMode(false);
        setShowReplyPopup(true);
        speak(`${reply.authorName}님에게서 답장이 왔어요. ${reply.content}`);
      }
    },
    [speak, handleBusyReplyDuringCall]
  );

  // 저장된 마지막 답장 ID 및 가족 프로필(사진/수면시간) 로드 + 실시간 구독
  useEffect(() => {
    AsyncStorage.getItem(LAST_REPLY_ID_KEY)
      .then((savedId) => {
        if (savedId) lastSeenReplyIdRef.current = savedId;
      })
      .catch(() => {});
    AsyncStorage.getItem(MEMBER_PROFILES_KEY)
      .then((raw) => {
        if (raw) setMemberProfiles(JSON.parse(raw) as Record<string, MemberProfileOverride>);
      })
      .catch(() => {});
    if (!isFirebaseConfigured) return;
    return subscribeFamilyMemberProfiles((profiles) => {
      setMemberProfiles(profiles);
      AsyncStorage.setItem(MEMBER_PROFILES_KEY, JSON.stringify(profiles)).catch(() => {});
    });
  }, []);

  // 보호자 가족방(Firebase Firestore) 실시간 답장 · 바쁨 전화 종료 · 택시 배차 · 원격 알림 수신
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsubscribeAlert = subscribeFamilyActiveAlert((data) => {
      if (!data?.active || !data?.title) return;
      setIsAlbumMode(false);
      const kind: ActiveAlert["kind"] =
        data.kind === "taxi" || data.kind === "schedule" || data.kind === "medicine"
          ? data.kind
          : "insulin";
      if (kind === "insulin" || kind === "medicine") setMedOverride(kind);
      const next: ActiveAlert = {
        badge: String(data.badge || "가족 알림"),
        title: String(data.title),
        body: String(data.body || "확인 버튼을 눌러주세요."),
        speech: String(data.speech || data.title),
        kind,
      };
      setActiveAlert(next);
      speak(next.speech);
    });

    const unsubscribeReply = subscribeFamilyLatestMessage((msg) => {
      if (msg.id === lastSeenReplyIdRef.current) return;

      if (msg.type === "taxi" && msg.plate) {
        lastSeenReplyIdRef.current = msg.id;
        AsyncStorage.setItem(LAST_REPLY_ID_KEY, msg.id).catch(() => {});
        const dispatch: TaxiDispatchInfo = {
          plate: msg.plate,
          eta: msg.eta ?? "곧 도착 예정",
          raw: msg.content,
          sender: msg.authorName,
        };
        setTaxiDispatch(dispatch);
        setIsAlbumMode(false);
        setShowReplyPopup(false);
        setTaxiStep("status");
        speak(
          `택시가 배차되었어요. 차량번호 ${dispatch.plate}, ${dispatch.eta ?? "곧 도착 예정입니다"}.`
        );
        return;
      }

      if (
        msg.type === "busy" &&
        Date.parse(msg.timestamp) > callStartedAtRef.current &&
        isRingingSingleCallRef.current
      ) {
        handleBusyReplyDuringCall({
          id: msg.id,
          authorName: msg.authorName,
          content: msg.content,
          timestamp: msg.timestamp,
        });
        return;
      }

      handleIncomingReply({
        id: msg.id,
        authorName: msg.authorName,
        content: msg.content,
        timestamp: msg.timestamp,
      });
    });

    return () => {
      unsubscribeAlert();
      unsubscribeReply();
    };
  }, [speak, handleIncomingReply, handleBusyReplyDuringCall]);

  const toggleVoice = () => {
    if (audioMode !== "off") {
      lastNonOffModeRef.current = audioMode;
      setAudioMode("off");
      saveAudioMode("off").catch(() => {});
      stopSpeaking().catch(() => {});
    } else {
      const restored = lastNonOffModeRef.current;
      setAudioMode(restored);
      saveAudioMode(restored).catch(() => {});
    }
  };

  const startHold = (anim: Animated.Value, onComplete: () => void) => {
    resetInactivityTimer();
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: HOLD_DURATION_MS, useNativeDriver: false }).start();
    holdTimerRef.current = setTimeout(() => {
      anim.setValue(0);
      onComplete();
    }, HOLD_DURATION_MS);
  };

  const cancelHold = (anim: Animated.Value) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    anim.stopAnimation();
    anim.setValue(0);
  };

  const handleCall = async (contact: FamilyContact) => {
    stopSpeaking().catch(() => {});
    stopCallRinging();

    // 현지 수면 시간(예: 뉴질랜드/시드니 밤 12시~아침 8시)이면 전화를 걸지 않고 안내 화면 표시
    const sleepStatus = getContactSleepStatus(contact);
    if (sleepStatus.isSleeping) {
      setSleepingNotice({ contact, status: sleepStatus });
      speak(
        `지금은 ${contact.name}님이 자는 시간이에요. ${sleepStatus.locationLabel}은 현재 ${sleepStatus.localTimeText}라서 전화가 울리지 않아요. 아침에 볼 메시지를 남기실 수 있어요.`
      );
      return;
    }

    callStartedAtRef.current = Date.now();
    setActiveContact(contact);
    setIsEmergencyCall(false);
    setCallStatus("connecting");
    setCallSeconds(0);
    setShowCallOverlay(true);

    if (contact.phone) {
      setCallRoomUrl(null);
      notifyNtfyCallRing(contact.name, undefined, 1).catch(() => {});
      logCaregiverEvent({
        title: `📞 ${contact.name}에게 전화`,
        detail: `부모님께서 [${contact.name}] 버튼을 누르셨습니다.`,
        type: "info",
      }).catch(() => {});
      Linking.openURL(`tel:${contact.phone}`).catch(() => {});
      return;
    }

    try {
      await ensureMicPermissionOnce();
      await setupCallAudioMode();
      startCallService();
    } catch {
      // Proceed even if audio mode setup fails so push/ntfy alerts still send
    }

    const room = createCallRoom(contact.id, { isGroup: true });
    activeCallRoomIdRef.current = room.roomId;
    setCallRoomUrl(room.parentUrl);
    const sendCallNtfy = (ring: number) => {
      // 1:1 통화는 상대방 개인 토픽으로만 발송 (미설정 시에만 기본 토픽 사용)
      if (contact.ntfyTopic) {
        notifyNtfyCallRing(contact.name, room.familyJoinUrl, ring, contact.ntfyTopic).catch(
          () => {}
        );
      } else {
        notifyNtfyCallRing(contact.name, room.familyJoinUrl, ring).catch(() => {});
      }
      sendWebPushToFamily({
        title: `📞 ${contact.name}님! 부모님 전화 왔어요${ring > 1 ? ` (${ring}회)` : ""}`,
        body: "눌러서 바로 전화를 받거나 가족방에서 바쁨 답장을 보내주세요.",
        url: room.familyJoinUrl,
        tag: "eldercare-call",
        urgent: true,
        isCall: true,
        targetMemberId: contact.id,
        roomId: room.roomId,
      }).catch(() => {});
    };

    // 가족 전용 웹페이지(Firestore) + ntfy + 웹 푸시 발송
    setActiveFamilyCall({
      isEmergency: false,
      contactId: contact.id,
      contactName: contact.name,
      familyJoinUrl: room.familyJoinUrl,
      roomId: room.roomId,
    }).catch(() => {});
    postFamilyChatMessage({
      sender: "부모님",
      role: "parent",
      kind: "call",
      text: `📞 ${contact.name}님에게 전화를 걸고 있어요`,
      callUrl: room.familyJoinUrl,
      roomId: room.roomId,
      targetMemberId: contact.id,
      targetName: contact.name,
    }).catch(() => {});
    sendCallNtfy(1);
    logCaregiverEvent({
      title: `📞 ${contact.name}에게 무료 통화 요청`,
      detail: `VDO.Ninja 통화방 생성: ${room.roomId}`,
      type: "info",
    }).catch(() => {});

    let ringCount = 1;
    ringIntervalRef.current = setInterval(() => {
      ringCount += 1;
      if (ringCount > 6) {
        stopCallRinging();
        return;
      }
      sendCallNtfy(ringCount);
    }, 5000);
  };

  // 매일 반복되는 엄마 인슐린 / 아빠 약 시간 자동 알림 (30초마다 확인)
  useEffect(() => {
    const checkDueMeds = () => {
      const current = new Date();
      const todayKey = toDateKey(current);
      const nowMinutes = current.getHours() * 60 + current.getMinutes();

      for (const r of medRoutines) {
        if (isRoutineTakenToday(r, current)) continue;
        const alertKey = `${r.id}:${todayKey}`;
        if (alertedMedKeysRef.current.has(alertKey)) continue;

        const [h, m] = r.time.split(":").map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) continue;
        const itemMinutes = h * 60 + m;
        const diff = nowMinutes - itemMinutes;
        if (diff >= 0 && diff <= 2) {
          alertedMedKeysRef.current.add(alertKey);
          const who = getPersonLabel(r.person);
          const kindLabel = r.kind === "insulin" ? "인슐린" : "약";
          setIsAlbumMode(false);
          setMedOverride(r.kind);
          const nextAlert: ActiveAlert = {
            badge: `${who} ${kindLabel} 시간`,
            title: `${who}, ${r.name} 시간이에요!`,
            body: r.dosage
              ? `${r.dosage} · 완료 후 아래 확인 버튼을 눌러주세요.`
              : "완료 후 아래 확인 버튼을 눌러주세요.",
            speech: `${who}, ${r.name} ${r.dosage ? `${r.dosage} ` : ""}시간이에요. 완료하시면 확인 버튼을 눌러주세요.`,
            kind: r.kind,
            routineId: r.id,
          };
          setActiveAlert(nextAlert);
          startIncomingRing().catch(() => {});
          speak(nextAlert.speech);
          return;
        }
      }

      // Check scheduled events / voice alarms (e.g. "내일 아침 8시 알람")
      for (const ev of events) {
        if (ev.done || ev.date !== todayKey || !ev.time) continue;
        const evKey = `${ev.id}:${ev.date}:${ev.time}`;
        if (alertedEventKeysRef.current.has(evKey)) continue;

        const [h, m] = ev.time.split(":").map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) continue;
        const itemMinutes = h * 60 + m;
        const diff = nowMinutes - itemMinutes;
        if (diff >= 0 && diff <= 2) {
          alertedEventKeysRef.current.add(evKey);
          setIsAlbumMode(false);
          const nextAlert: ActiveAlert = {
            badge: `⏰ 알람 · ${formatTimeShort(ev.time)}`,
            title: ev.title,
            body: "정해진 시간이 되었어요! 아래 확인 버튼을 눌러주세요.",
            speech: `${formatTimeSpoken(ev.time)} ${ev.title} 알람 시간이에요. 확인 버튼을 눌러주세요.`,
            kind: "schedule",
            eventId: ev.id,
          };
          setActiveAlert(nextAlert);
          startIncomingRing().catch(() => {});
          speak(nextAlert.speech);
          break;
        }
      }
    };

    checkDueMeds();
    const id = setInterval(checkDueMeds, 30000);
    return () => clearInterval(id);
  }, [medRoutines, events, speak, startIncomingRing]);

  const handleMedComplete = (targetRoutine?: MedRoutine | null) => {
    const matched = targetRoutine ?? activeMedRoutine;
    const kind: MedKind = matched?.kind ?? medKind;
    if (matched) {
      markMedRoutineTaken(matched.id, true);
    } else {
      const pending = findPendingMedEvent(events, new Date(), kind);
      if (pending) setDone(pending.id, true);
    }
    setMedOverride(null);
    setMedDoneKind(kind);
    setShowMedDone(true);

    const who = matched ? `${getPersonLabel(matched.person)} ` : "";
    const detail = matched
      ? `${who}${matched.name}${matched.dosage ? ` (${matched.dosage})` : ""}`
      : kind === "insulin"
        ? "인슐린"
        : "약";
    const medTitle = kind === "insulin" ? `✅ ${who}인슐린 투여 완료` : `✅ ${who}약 복용 완료`;
    const medText =
      kind === "insulin"
        ? `💉 ${detail} 맞았어요!`
        : `💊 ${detail} 먹었어요!`;

    recordFamilyMedDone(kind).catch(() => {});
    postFamilyChatMessage({
      sender: "부모님",
      role: "parent",
      kind: "med",
      text: medText,
    }).catch(() => {});
    notifyNtfyQuietInfo(medTitle, medText).catch(() => {});
    for (const member of FAMILY_CONTACTS) {
      if (member.ntfyTopic) notifyNtfyQuietInfo(medTitle, medText, member.ntfyTopic).catch(() => {});
    }
    speakFull(
      kind === "insulin"
        ? `잘하셨어요! 가족에게 ${detail} 맞으셨다고 알렸어요.`
        : `잘하셨어요! 가족에게 ${detail} 드셨다고 알렸어요.`
    );
    logCaregiverEvent({
      title: medTitle,
      detail: `부모님께서 ${medText} 완료를 알리셨습니다.`,
      type: "success",
    }).catch(() => {});
  };

  const handleOpenTaxi = () => {
    setTaxiStep("choose");
    speakFull("어디로 가실까요? 집으로 가기 또는 병원으로 가기를 눌러주세요.");
  };

  const handleRequestTaxi = async (dest: "집으로" | "병원으로") => {
    setTaxiDispatch(null);
    setTaxiDestination(dest);
    setTaxiStep("status");
    setTaxiSending(true);
    setTaxiLocationText("현재 위치를 확인하고 있어요...");
    speakFull(`${dest} 택시 요청을 가족에게 보냈어요.`);

    try {
      const loc = await getCurrentLocationInfo();
      const addrText = loc ? loc.address : "위치 권한 없음 (주소 없이 전송)";
      setTaxiLocationText(addrText);
      await Promise.allSettled([
        setActiveFamilyTaxi({ destination: dest, location: loc }),
        postFamilyChatMessage({
          sender: "부모님",
          role: "parent",
          kind: "taxi",
          text: `🚕 ${dest} 가는 택시를 불러주세요`,
          destination: dest,
          location: loc,
        }),
        sendWebPushToFamily({
          title: `🚕 택시 호출 요청 (${dest})`,
          body: loc ? `위치: ${loc.address}` : "가족방에서 차량번호를 보내주세요.",
          url: CAREGIVER_WEB_URL,
          tag: "eldercare-taxi",
          urgent: false,
        }),
        notifyNtfyTaxiRequest(dest, loc),
        ...FAMILY_CONTACTS.filter((m) => m.ntfyTopic).map((m) =>
          notifyNtfyTaxiRequest(dest, loc, m.ntfyTopic)
        ),
        logCaregiverEvent({
          title: "🚕 택시 호출 요청",
          detail: `목적지: [${dest}] — 현재 위치: ${addrText}`,
          type: "warning",
        }),
      ]);
    } catch {
      setTaxiLocationText("위치 확인 실패 (요청은 전송됨)");
    } finally {
      setTaxiSending(false);
    }
  };

  const handleSosComplete = async () => {
    // 긴급 SOS는 수면 시간 제한을 무시하고 가족 3명 단체방 + 공용 ntfy로 즉시 단체 음성통화 호출!
    stopSpeaking().catch(() => {});
    stopCallRinging();
    setSleepingNotice(null);
    setShowSosDone(false);

    callSessionIdRef.current += 1;
    const sessionId = callSessionIdRef.current;
    callStartedAtRef.current = Date.now();
    setActiveContact(null);
    setIsEmergencyCall(true);
    setCallStatus("connecting");
    setCallSeconds(0);
    setSosLocationText("현재 위치를 확인하는 중...");
    setShowCallOverlay(true);

    try {
      await ensureMicPermissionOnce();
      await setupCallAudioMode();
      startCallService();
    } catch {
      // Proceed even if audio setup fails so SOS alerts still send
    }

    if (callSessionIdRef.current !== sessionId) return;

    const room = createCallRoom("emergency", { isGroup: true });
    activeCallRoomIdRef.current = room.roomId;
    setCallRoomUrl(room.parentUrl);

    const loc = await getCurrentLocationInfo().catch(() => null);
    if (callSessionIdRef.current !== sessionId) return;
    setSosLocationText(loc ? `📍 ${loc.address}` : "📍 위치 확인 불가 (긴급 통화 연결 중)");

    const sendSosNtfyAll = (ring: number) => {
      // 공용 토픽 + 3명 개인 토픽 + 웹 푸시 모두로 긴급 알람 발송
      notifyNtfySos(loc, room.familyJoinUrl, ring).catch(() => {});
      for (const member of FAMILY_CONTACTS) {
        if (member.ntfyTopic) {
          notifyNtfySos(loc, room.familyJoinUrl, ring, member.ntfyTopic).catch(() => {});
        }
      }
      sendWebPushToFamily({
        title: `🚨 긴급 SOS 단체 통화!${ring > 1 ? ` (${ring}회)` : ""}`,
        body: loc
          ? `위치: ${loc.address} — 눌러서 바로 통화를 받아주세요!`
          : "3명 중 먼저 확인하신 분이 눌러서 바로 통화를 받아주세요!",
        url: room.familyJoinUrl,
        tag: "eldercare-sos",
        urgent: true,
        isCall: true,
        roomId: room.roomId,
      }).catch(() => {});
    };

    await Promise.allSettled([
      setActiveFamilyCall({
        isEmergency: true,
        contactName: "긴급 단체 통화",
        familyJoinUrl: room.familyJoinUrl,
        roomId: room.roomId,
        location: loc,
      }),
      postFamilyChatMessage({
        sender: "부모님",
        role: "parent",
        kind: "sos",
        text: "🚨 긴급 SOS 단체 통화를 요청했어요!",
        callUrl: room.familyJoinUrl,
        roomId: room.roomId,
        location: loc,
      }),
      Promise.resolve().then(() => sendSosNtfyAll(1)),
      logCaregiverEvent({
        title: "🚨 긴급 SOS 단체 통화 호출",
        detail: `부모님께서 긴급 버튼을 누르셨습니다. ${loc ? `위치: ${loc.address}` : "위치 확인 불가"} (통화방: ${room.roomId})`,
        type: "danger",
      }),
    ]);

    if (callSessionIdRef.current !== sessionId) return;

    let ringCount = 1;
    ringIntervalRef.current = setInterval(() => {
      if (callSessionIdRef.current !== sessionId) {
        stopCallRinging();
        return;
      }
      ringCount += 1;
      if (ringCount > 6) {
        stopCallRinging();
        return;
      }
      sendSosNtfyAll(ringCount);
    }, 5000);
  };

  // 🎤 누르고 말하기 (일정 올리기): 누르는 동안 녹음 → 손 떼면 Gemini 음성인식 → 달력 등록
  const handleVoiceSchedulePressIn = async () => {
    resetInactivityTimer();
    if (
      scheduleHoldActiveRef.current ||
      processing ||
      msgSending ||
      Boolean(msgRecording) ||
      Boolean(medRecording) ||
      medProcessing ||
      promptingMode !== "none"
    ) {
      return;
    }

    scheduleHoldActiveRef.current = true;
    try {
      await stopSpeaking();
      const rec = await startVoiceRecording();
      if (!scheduleHoldActiveRef.current) {
        await stopVoiceRecording(rec).catch(() => {});
        return;
      }
      scheduleRecRef.current = rec;
      setRecording(rec);
    } catch (error) {
      scheduleHoldActiveRef.current = false;
      scheduleRecRef.current = null;
      setRecording(null);
      Alert.alert("마이크 오류", error instanceof Error ? error.message : "녹음을 시작할 수 없어요.");
    }
  };

  const handleVoiceSchedulePressOut = async () => {
    scheduleHoldActiveRef.current = false;
    const rec = scheduleRecRef.current;
    if (!rec) return;
    scheduleRecRef.current = null;
    setRecording(null);
    setProcessing(true);

    try {
      const { uri, durationMillis } = await stopVoiceRecording(rec);
      if (durationMillis > 0 && durationMillis < 450) {
        setToast("🎤 버튼을 꾹 누른 채로 말씀해 주세요!");
        return;
      }
      if (!isElevenLabsConfigured) {
        throw new Error("음성 인식 설정(API 키)이 필요합니다.");
      }
      const text = await transcribeWithElevenLabs(uri);
      if (!text) throw new Error("목소리를 알아듣지 못했어요. 버튼을 누른 채 다시 말씀해 주세요.");

      const parsed = parseVoiceSchedule(text);
      const created = addEvent(parsed);
      const whenLabel = `${formatDateKo(created.date)}${created.time ? ` ${formatTimeShort(created.time)}` : ""}`;
      setFocusDate(created.date);
      setShowCalendar(true);
      const savedText = created.time ? "일정과 알람을 맞췄어요!" : "일정에 올렸어요";
      setToast(`✅ ${whenLabel} "${created.title}" ${savedText}`);
      speakFull(`${formatDateKo(created.date)} ${formatTimeSpoken(created.time)} ${created.title}, ${savedText}`);
      postFamilyChatMessage({
        sender: "부모님",
        role: "parent",
        kind: "schedule",
        text: `📅 새 일정: ${whenLabel} · ${created.title}`,
      }).catch(() => {});
      notifyNtfyQuietInfo("📅 새 일정 등록", `${whenLabel} · ${created.title}`).catch(() => {});
      for (const member of FAMILY_CONTACTS) {
        if (member.ntfyTopic) {
          notifyNtfyQuietInfo("📅 새 일정 등록", `${whenLabel} · ${created.title}`, member.ntfyTopic).catch(() => {});
        }
      }
      logCaregiverEvent({
        title: "📅 새 일정 등록",
        detail: `"${text}" → ${whenLabel} ${created.title}`,
        type: "info",
      }).catch(() => {});
    } catch (error) {
      Alert.alert("일정 올리기", error instanceof Error ? error.message : "일정을 만들지 못했어요.");
    } finally {
      setProcessing(false);
    }
  };

  // 달력 모달 안에서는 기존 터치 토글도 그대로 지원
  const handleVoiceSchedule = () => {
    if (recording) {
      handleVoiceSchedulePressOut();
    } else {
      handleVoiceSchedulePressIn();
    }
  };

  // 💬 누르고 말하기 (가족에게 메시지 보내기): 누르는 동안 녹음 → 손 떼면 즉시 전송
  const handleVoiceMessagePressIn = async () => {
    resetInactivityTimer();
    if (
      messageHoldActiveRef.current ||
      msgSending ||
      Boolean(recording) ||
      processing ||
      Boolean(medRecording) ||
      medProcessing ||
      promptingMode !== "none"
    ) {
      return;
    }

    messageHoldActiveRef.current = true;
    try {
      await stopSpeaking();
      const rec = await startVoiceRecording();
      if (!messageHoldActiveRef.current) {
        await stopVoiceRecording(rec).catch(() => {});
        return;
      }
      messageRecRef.current = rec;
      setMsgRecording(rec);
    } catch (error) {
      messageHoldActiveRef.current = false;
      messageRecRef.current = null;
      setMsgRecording(null);
      Alert.alert("마이크 오류", error instanceof Error ? error.message : "녹음을 시작할 수 없어요.");
    }
  };

  const handleVoiceMessagePressOut = async () => {
    messageHoldActiveRef.current = false;
    const rec = messageRecRef.current;
    if (!rec) return;
    messageRecRef.current = null;
    setMsgRecording(null);
    setMsgSending(true);

    try {
      const { uri, durationMillis } = await stopVoiceRecording(rec);
      if (durationMillis > 0 && durationMillis < 450) {
        setToast("💬 버튼을 꾹 누른 채로 말씀해 주세요!");
        return;
      }
      if (!isElevenLabsConfigured) {
        throw new Error("음성 인식 설정(API 키)이 필요합니다.");
      }
      const text = await transcribeWithElevenLabs(uri);
      if (!text) throw new Error("목소리를 알아듣지 못했어요. 버튼을 누른 채 다시 말씀해 주세요.");

      await Promise.allSettled([
        postFamilyChatMessage({
          sender: "부모님",
          role: "parent",
          kind: "message",
          text,
        }),
        sendWebPushToFamily({
          title: "💬 부모님 음성 메시지",
          body: text,
          url: CAREGIVER_WEB_URL,
          tag: "eldercare-msg",
          urgent: false,
        }),
        notifyNtfyVoiceMessage(text),
        ...FAMILY_CONTACTS.filter((m) => m.ntfyTopic).map((m) =>
          notifyNtfyVoiceMessage(text, m.ntfyTopic)
        ),
        logCaregiverEvent({
          title: "💬 부모님 음성 메시지",
          detail: text,
          type: "info",
        }),
      ]);
      setToast(`💬 가족에게 보냈어요: "${text}"`);
      speakFull("가족에게 메시지를 잘 보냈어요.");
    } catch (error) {
      Alert.alert("메시지 보내기", error instanceof Error ? error.message : "메시지를 보내지 못했어요.");
    } finally {
      setMsgSending(false);
    }
  };

  const handleVoiceMessage = () => {
    if (msgRecording) {
      handleVoiceMessagePressOut();
    } else {
      handleVoiceMessagePressIn();
    }
  };

  // 💊 말로 엄마 인슐린 / 아빠 약 시간표 추가
  const handleVoiceAddMedRoutine = async () => {
    resetInactivityTimer();
    if (
      medProcessing ||
      Boolean(recording) ||
      processing ||
      Boolean(msgRecording) ||
      msgSending ||
      promptingMode !== "none"
    )
      return;

    if (medRecording) {
      setMedProcessing(true);
      try {
        const { uri } = await stopVoiceRecording(medRecording);
        setMedRecording(null);
        if (!isElevenLabsConfigured) {
          throw new Error("음성 인식 설정(ElevenLabs API 키)이 필요합니다.");
        }
        const text = await transcribeWithElevenLabs(uri);
        if (!text) throw new Error("목소리를 알아듣지 못했어요. 다시 한 번 말씀해 주세요.");

        const parsed = parseVoiceMedRoutine(text);
        const created = addMedRoutine(parsed);
        const who = getPersonLabel(created.person);
        const summary = `${who} ${formatTimeShort(created.time)} ${created.name}${created.dosage ? ` (${created.dosage})` : ""}`;
        setToast(`💊 약 시간표 추가: ${summary}`);
        speakFull(`${summary}, 약 시간표에 올렸어요.`);
        postFamilyChatMessage({
          sender: "부모님",
          role: "parent",
          kind: "med",
          text: `💊 새 약 시간표 등록: ${summary}`,
        }).catch(() => {});
      } catch (error) {
        setMedRecording(null);
        Alert.alert(
          "약 시간표 추가",
          error instanceof Error ? error.message : "약 시간을 등록하지 못했어요."
        );
      } finally {
        setMedProcessing(false);
      }
      return;
    }

    try {
      await stopSpeaking();
      if ((audioMode === "short" || audioMode === "full") && isElevenLabsConfigured) {
        setPromptingMode("med");
        try {
          await speakWithElevenLabs("무슨 약인지, 몇 시인지 말씀해 주세요.", {
            waitForFinish: true,
          });
        } catch {
          // 안내 실패 시에도 녹음 바로 시작
        } finally {
          setPromptingMode("none");
        }
      }
      const rec = await startVoiceRecording();
      setMedRecording(rec);
    } catch (error) {
      setPromptingMode("none");
      Alert.alert("마이크 오류", error instanceof Error ? error.message : "녹음을 시작할 수 없어요.");
    }
  };

  const openCalendar = () => {
    setFocusDate(null);
    setShowCalendar(true);
  };

  const medWidth = medProgress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const sosHeight = sosProgress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  const currentSlide = albumPhotos[slideIndex % albumPhotos.length] ?? FALLBACK_ALBUM_PHOTOS[0];
  let slideAspectRatio =
    currentSlide.width && currentSlide.height ? currentSlide.width / currentSlide.height : 1;
  if (typeof currentSlide.source === "number" && typeof Image.resolveAssetSource === "function") {
    const resolvedAsset = Image.resolveAssetSource(currentSlide.source);
    if (resolvedAsset?.width && resolvedAsset?.height) {
      slideAspectRatio = resolvedAsset.width / resolvedAsset.height;
    }
  }
  const isLandscapeSlide = slideAspectRatio > 1.05;

  const bannerTitle = nextEvent
    ? `${formatDateKo(nextEvent.date)}${nextEvent.time ? ` ${formatTimeShort(nextEvent.time)}` : ""}`
    : "등록된 일정이 없어요";
  const bannerBody = nextEvent ? nextEvent.title : "🎤 버튼으로 말씀해 보세요";

  return (
    <LinearGradient colors={BG} style={styles.container} onTouchStart={resetInactivityTimer}>
      {/* 상단: 날짜 / 시계 / 긴급 버튼(작고 동그랗게) */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerLeft}>
          <View style={styles.topRow}>
            <Pressable onLongPress={() => setShowSettings(true)} delayLongPress={1500}>
              <Text style={styles.dateText}>{clock.dateLabel}</Text>
            </Pressable>
            <TouchableOpacity style={styles.iconChip} onPress={toggleVoice}>
              <Text style={styles.iconChipText}>{audioMode !== "off" ? "🔊" : "🔇"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconChip} onPress={() => setIsAlbumMode(true)}>
              <Text style={styles.iconChipText}>🖼️</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconChip} onPress={() => setShowSettings(true)}>
              <Text style={styles.iconChipText}>⚙️</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.timeText}>{clock.timeLabel}</Text>
        </View>

        <View style={styles.sosWrap}>
          <Pressable
            style={styles.sosShadow}
            onPressIn={() => startHold(sosProgress, handleSosComplete)}
            onPressOut={() => cancelHold(sosProgress)}
          >
            <LinearGradient colors={SOS_COLORS} style={styles.sosCircle}>
              <Animated.View style={[styles.sosFill, { height: sosHeight }]} />
              <Text style={styles.sosEmoji}>🚨</Text>
            </LinearGradient>
          </Pressable>
          <Text style={styles.sosLabel}>긴급 (꾹)</Text>
        </View>
      </View>

      {/* 다음 일정 배너 */}
      <Pressable
        style={styles.banner}
        onPress={() =>
          speak(
            nextEvent
              ? `${formatDateKo(nextEvent.date)} ${formatTimeSpoken(nextEvent.time)} ${nextEvent.title} 일정이 있어요.`
              : "등록된 일정이 없어요."
          )
        }
      >
        <View style={styles.bannerIcon}>
          <Text style={{ fontSize: 22 }}>{nextEvent ? CATEGORY_META[nextEvent.category].emoji : "📅"}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerWhen}>다음 일정 · {bannerTitle}</Text>
          <Text style={styles.bannerTitle} numberOfLines={1}>
            {bannerBody}
          </Text>
        </View>
        <Text style={{ fontSize: 20 }}>🔊</Text>
      </Pressable>

      {latestReply ? (
        <Pressable
          style={styles.replyBanner}
          onPress={() => {
            setShowReplyPopup(true);
            speak(`${latestReply.authorName}님에게서 온 답장입니다. ${latestReply.content}`);
          }}
        >
          <View style={styles.replyBannerIcon}>
            <Text style={{ fontSize: 22 }}>💌</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.replyBannerAuthor}>{latestReply.authorName}의 답장</Text>
            <Text style={styles.replyBannerText} numberOfLines={2}>
              {latestReply.content}
            </Text>
          </View>
          <Text style={{ fontSize: 18 }}>🔊</Text>
        </Pressable>
      ) : null}

      {toast ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      <View style={styles.grid}>
        {/* 첫째 줄: 예슬 / 보라 / 재권 */}
        <View style={[styles.gridRow, { flex: 1 }]}>
          {contacts.map((c) => {
            const sleepStatus = getContactSleepStatus(c, now);
            return (
              <Card3D key={c.id} colors={GLASS} style={styles.flexCard} onPress={() => handleCall(c)}>
                <Image
                  source={c.photo}
                  style={[styles.avatar, sleepStatus.isSleeping && styles.avatarSleeping]}
                  resizeMode="cover"
                />
                <Text style={styles.contactName}>{c.name}</Text>
                <View style={[styles.callPill, sleepStatus.isSleeping && styles.sleepPill]}>
                  <Text
                    style={[
                      styles.callPillText,
                      sleepStatus.isSleeping && styles.sleepPillText,
                    ]}
                  >
                    {sleepStatus.isSleeping ? "🌙 자는 시간" : "📞 전화"}
                  </Text>
                </View>
              </Card3D>
            );
          })}
        </View>

        {/* 둘째 줄: 인슐린/약 (1초 꾹 + 시간표 관리) + 큰 말로 메시지 보내기 */}
        <View style={[styles.gridRow, { flex: 1.35 }]}>
          <View style={styles.flexCard}>
            <Card3D
              colors={medKind === "insulin" ? INSULIN_COLORS : MEDICINE_COLORS}
              borderColor="rgba(255,255,255,0.65)"
              style={{ flex: 1 }}
              onPressIn={() => startHold(medProgress, () => handleMedComplete(activeMedRoutine))}
              onPressOut={() => cancelHold(medProgress)}
            >
              <Animated.View style={[styles.holdFill, { width: medWidth }]} />
              <View style={styles.cardCenter}>
                <View style={styles.bigIconCircle}>
                  <Text style={styles.bigEmoji}>{medKind === "insulin" ? "💉" : "💊"}</Text>
                </View>
                <Text style={styles.whiteTitle} numberOfLines={2}>
                  {activeMedRoutine
                    ? `${getPersonLabel(activeMedRoutine.person)} · ${activeMedRoutine.name}`
                    : medKind === "insulin"
                      ? "인슐린\n맞았어요!"
                      : "약\n먹었어요!"}
                </Text>
                <Text style={styles.holdPill} numberOfLines={1}>
                  {activeMedRoutine
                    ? `${formatTimeShort(activeMedRoutine.time)}${activeMedRoutine.dosage ? ` · ${activeMedRoutine.dosage}` : ""}`
                    : "1초 꾹 누르기"}
                </Text>
              </View>
            </Card3D>
            <TouchableOpacity
              style={styles.listChip}
              onPress={() => setShowMedModal(true)}
            >
              <Text style={styles.swapChipText}>📋</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.swapChip}
              onPress={() => setMedOverride(medKind === "insulin" ? "medicine" : "insulin")}
            >
              <Text style={styles.swapChipText}>🔄</Text>
            </TouchableOpacity>
          </View>

          <Card3D
            colors={msgRecording ? MIC_REC_COLORS : MSG_COLORS}
            borderColor="rgba(255,255,255,0.5)"
            style={styles.flexCard}
            onPressIn={handleVoiceMessagePressIn}
            onPressOut={handleVoiceMessagePressOut}
          >
            <View style={styles.cardCenter}>
              <View style={styles.bigIconCircle}>
                <Text style={styles.bigEmoji}>
                  {msgSending ? "⏳" : msgRecording ? "🔴" : "💬"}
                </Text>
              </View>
              <Text style={styles.whiteTitle}>
                {msgSending
                  ? "메시지\n전송 중..."
                  : msgRecording
                    ? "지금\n말씀하세요"
                    : "말로 메시지\n보내기"}
              </Text>
              <Text style={styles.msgPill}>
                {msgSending
                  ? "잠시만요"
                  : msgRecording
                    ? "손 떼면 전송"
                    : "꾹 누르고 말하기"}
              </Text>
            </View>
          </Card3D>
        </View>

        {/* 셋째 줄: 일정 달력 + 말로 일정 올리기 + 택시 (노란색) */}
        <View style={[styles.gridRow, { height: 92 }]}>
          <Card3D colors={SCHEDULE_COLORS} style={styles.flexCard} radius={26} onPress={openCalendar}>
            <Text style={styles.barEmoji}>📅</Text>
            <Text style={styles.barTitleSmall} numberOfLines={1}>일정 달력</Text>
          </Card3D>
          <Card3D
            colors={recording ? MIC_REC_COLORS : MIC_COLORS}
            borderColor="rgba(255,255,255,0.75)"
            style={styles.flexCard}
            radius={26}
            onPressIn={handleVoiceSchedulePressIn}
            onPressOut={handleVoiceSchedulePressOut}
          >
            <Text style={styles.barEmoji}>
              {processing ? "⏳" : recording ? "🔴" : "🎤"}
            </Text>
            <Text
              style={recording ? styles.barTitleLightSmall : styles.barTitleSmall}
              numberOfLines={1}
            >
              {processing
                ? "등록 중"
                : recording
                  ? "손 떼면 등록"
                  : "누르고 일정"}
            </Text>
          </Card3D>
          <Card3D
            colors={TAXI_COLORS}
            borderColor="rgba(255,255,255,0.6)"
            style={styles.flexCard}
            radius={26}
            onPress={handleOpenTaxi}
          >
            <Text style={styles.barEmoji}>🚕</Text>
            <Text style={[styles.barTitleSmall, { color: "#3B2A00" }]} numberOfLines={1}>택시</Text>
          </Card3D>
        </View>
      </View>
      <View style={{ height: insets.bottom + 10 }} />

      {/* 엄마 인슐린 / 아빠 약 시간표 (달력 일정과 분리) */}
      <MedicationModal
        visible={showMedModal}
        onClose={() => setShowMedModal(false)}
        routines={medRoutines}
        onAddRoutine={(input) => {
          const created = addMedRoutine(input);
          const who = getPersonLabel(created.person);
          const summary = `${who} ${formatTimeShort(created.time)} ${created.name}${created.dosage ? ` (${created.dosage})` : ""}`;
          setToast(`💊 약 시간표 추가: ${summary}`);
          postFamilyChatMessage({
            sender: "부모님",
            role: "parent",
            kind: "med",
            text: `💊 새 약 시간표 등록: ${summary}`,
          }).catch(() => {});
        }}
        onToggleTaken={markMedRoutineTaken}
        onDelete={removeMedRoutine}
        recording={Boolean(medRecording)}
        processing={medProcessing}
        prompting={promptingMode === "med"}
        onVoiceAdd={handleVoiceAddMedRoutine}
      />

      {/* 일정 달력 */}
      <CalendarModal
        visible={showCalendar}
        onClose={() => setShowCalendar(false)}
        events={events}
        focusDate={focusDate}
        onToggleDone={setDone}
        onDelete={removeEvent}
        recording={Boolean(recording)}
        processing={processing}
        onMicPress={handleVoiceSchedule}
      />

      {/* 보호자용 설정 (날짜를 1.5초 길게 누르면 열림) */}
      <Modal visible={showSettings} animationType="slide" onRequestClose={() => setShowSettings(false)}>
        <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: "#F9FAFB" }}>
          <SettingsScreen audioMode={audioMode} onChangeAudioMode={handleChangeAudioMode} />
          <TouchableOpacity style={styles.settingsClose} onPress={() => setShowSettings(false)}>
            <Text style={styles.settingsCloseText}>닫기</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* 디지털 앨범 모드 */}
      <Modal visible={isAlbumMode} animationType="fade" transparent={false}>
        <Pressable
          style={styles.albumOverlay}
          onPress={() => {
            setIsAlbumMode(false);
            resetInactivityTimer();
          }}
        >
          <Image source={currentSlide.source} style={styles.albumBackdropImage} resizeMode="cover" blurRadius={24} />
          <View style={styles.albumBackdropDim} />
          {isLandscapeSlide ? (
            <View style={styles.albumLandscapeWrap}>
              <Image
                source={currentSlide.source}
                style={{ width: "100%", aspectRatio: slideAspectRatio }}
                resizeMode="contain"
              />
            </View>
          ) : (
            <Image source={currentSlide.source} style={styles.albumPortraitFull} resizeMode="cover" />
          )}
          <View style={styles.albumTopClock}>
            <Text style={styles.albumDate}>{clock.dateLabel}</Text>
            <Text style={styles.albumTime}>{clock.timeLabel}</Text>
          </View>
          <View style={styles.albumBottomOverlay}>
            {currentSlide.caption ? (
              <Text style={styles.albumCaption}>{currentSlide.caption}</Text>
            ) : null}
            {currentSlide.sub ? (
              <Text style={styles.albumSub}>{currentSlide.sub}</Text>
            ) : null}
            <View style={styles.albumTouchHint}>
              <Text style={styles.albumTouchHintText}>화면 터치 시 버튼 보기</Text>
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* 가족 답장 큰 글씨 팝업 */}
      <Modal visible={Boolean(showReplyPopup && latestReply)} animationType="fade" transparent={true}>
        <View style={styles.reminderBackdrop}>
          <View style={styles.replyPopupCard}>
            <Text style={styles.reminderEmoji}>💌</Text>
            <View style={styles.replyPopupBadge}>
              <Text style={styles.replyPopupBadgeText}>{latestReply?.authorName}의 답장</Text>
            </View>
            <Text style={styles.replyPopupText}>{latestReply?.content}</Text>
            <TouchableOpacity
              style={styles.replyListenBtn}
              onPress={() => {
                if (latestReply) {
                  speak(`${latestReply.authorName}님의 답장입니다. ${latestReply.content}`);
                }
              }}
            >
              <Text style={styles.replyListenText}>🔊 다시 듣기</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.replyCloseBtn}
              onPress={() => {
                stopSpeaking().catch(() => {});
                setShowReplyPopup(false);
              }}
            >
              <Text style={styles.replyCloseText}>✓ 잘 봤어요 (닫기)</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 큰 글씨 원격 알림 */}
      <Modal visible={Boolean(activeAlert)} animationType="fade" transparent={true}>
        <View style={styles.reminderBackdrop}>
          <View style={styles.reminderCard}>
            <Text style={styles.reminderEmoji}>⏰</Text>
            <View style={styles.reminderBadge}>
              <Text style={styles.reminderBadgeText}>{activeAlert?.badge}</Text>
            </View>
            <Text style={styles.reminderTitle}>{activeAlert?.title}</Text>
            <Text style={styles.reminderBody}>{activeAlert?.body}</Text>
            <TouchableOpacity
              style={styles.reminderOkBtn}
              onPress={() => {
                const kind = activeAlert?.kind;
                const eventId = activeAlert?.eventId;
                const matchedRoutine = activeAlert?.routineId
                  ? medRoutines.find((r) => r.id === activeAlert.routineId)
                  : null;
                stopIncomingRing();
                stopSpeaking().catch(() => {});
                setActiveAlert(null);
                if (kind === "insulin" || kind === "medicine") handleMedComplete(matchedRoutine);
                else if (kind === "schedule" && eventId) setDone(eventId, true);
              }}
            >
              <Text style={styles.reminderOkText}>✓ 네, 확인했어요!</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.reminderLaterBtn}
              onPress={() => {
                stopIncomingRing();
                stopSpeaking().catch(() => {});
                setActiveAlert(null);
              }}
            >
              <Text style={styles.reminderLaterText}>조금 이따가 다시 알려줘</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 집전화처럼 자녀가 건 전화 수신 화면 */}
      <Modal visible={Boolean(incomingCall)} animationType="fade" transparent={false}>
        <View style={[styles.callOverlay, { backgroundColor: "#1E2436", justifyContent: "space-between", paddingVertical: 64 }]}>
          <View style={styles.overlayHeaderCenter}>
            <Text style={[styles.callConnecting, { color: "#C7D2FE" }]}>📞 전화가 왔어요!</Text>
            <Text style={styles.callTarget}>{incomingCall?.callerName || "자녀"}</Text>
            <Text style={styles.callSub}>초록색 버튼을 누르면 바로 연결됩니다</Text>
          </View>
          <View style={{ alignItems: "center", justifyContent: "center" }}>
            {(() => {
              const matched = contacts.find((c) => c.id === incomingCall?.callerId);
              if (matched?.photo) {
                return (
                  <Image
                    source={matched.photo}
                    style={{ width: 156, height: 156, borderRadius: 78, borderWidth: 5, borderColor: "#FFFFFF" }}
                  />
                );
              }
              return <Text style={{ fontSize: 96 }}>📞</Text>;
            })()}
          </View>
          <View style={{ flexDirection: "row", width: "100%", justifyContent: "space-around", paddingHorizontal: 20 }}>
            <TouchableOpacity
              style={{
                width: 118,
                height: 118,
                borderRadius: 59,
                backgroundColor: "#EF4444",
                alignItems: "center",
                justifyContent: "center",
              }}
              onPress={() => {
                stopIncomingRing();
                stopSpeaking().catch(() => {});
                incomingCallRoomRef.current = null;
                setIncomingCall(null);
                clearActiveFamilyCall().catch(() => {});
                postFamilyChatMessage({
                  sender: "부모님",
                  role: "parent",
                  kind: "call_ended",
                  text: "📵 부모님이 지금은 받기 어려워요",
                }).catch(() => {});
              }}
            >
              <Text style={{ fontSize: 38 }}>📵</Text>
              <Text style={{ color: "#FFFFFF", fontSize: 19, fontWeight: "900", marginTop: 4 }}>거절</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{
                width: 118,
                height: 118,
                borderRadius: 59,
                backgroundColor: "#22C55E",
                alignItems: "center",
                justifyContent: "center",
              }}
              onPress={async () => {
                const call = incomingCall;
                stopIncomingRing();
                stopSpeaking().catch(() => {});
                incomingCallRoomRef.current = null;
                setIncomingCall(null);
                if (!call?.parentUrl) return;
                await ensureMicPermissionOnce().catch(() => {});
                await setupCallAudioMode().catch(() => {});
                startCallService();
                activeCallRoomIdRef.current = call.roomId || null;
                const matched = FAMILY_CONTACTS.find((c) => c.id === call.callerId) ?? FAMILY_CONTACTS[0];
                setActiveContact(matched);
                setIsEmergencyCall(false);
                setCallSeconds(0);
                setCallRoomUrl(call.parentUrl);
                setCallStatus("connected");
                setShowCallOverlay(true);
                markActiveFamilyCallConnected(call.roomId).catch(() => {});
              }}
            >
              <Text style={{ fontSize: 38 }}>📞</Text>
              <Text style={{ color: "#FFFFFF", fontSize: 19, fontWeight: "900", marginTop: 4 }}>받기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 전화 연결 (1:1 통화 및 긴급 단체 통화 공용) */}
      <Modal visible={showCallOverlay} animationType="fade" transparent={false}>
        <View
          style={[
            styles.callOverlay,
            isEmergencyCall && styles.callOverlayEmergency,
            callStatus === "connected" && styles.callOverlayConnected,
            callStatus === "ended" && styles.callOverlayEnded,
          ]}
        >
          {callRoomUrl ? (
            <CallWebView
              uri={callRoomUrl}
              onConnected={() => setCallStatus("connected")}
              onDisconnected={() => {
                setCallStatus((prev) => (prev === "connected" ? "ended" : prev));
                clearActiveFamilyCall().catch(() => {});
              }}
            />
          ) : null}
          <View style={styles.overlayHeaderCenter}>
            {callStatus === "connected" ? (
              <View style={styles.callStatusPill}>
                <Text style={styles.callStatusPillText}>
                  {isEmergencyCall ? "🟢 긴급 통화 중" : "🟢 통화 중"} ·{" "}
                  {formatCallDuration(callSeconds)}
                </Text>
              </View>
            ) : (
              <Text style={[styles.callConnecting, isEmergencyCall && { color: "#FEE2E2" }]}>
                {callStatus === "ended"
                  ? "통화가 종료되었어요"
                  : isEmergencyCall
                    ? "가족 3명 모두에게 긴급 호출 중..."
                    : "연결 중입니다..."}
              </Text>
            )}
            <Text style={styles.callTarget}>
              {isEmergencyCall ? "긴급 단체 통화" : activeContact?.name}
            </Text>
            <Text style={[styles.callSub, isEmergencyCall && { color: "#FEE2E2" }]}>
              {callStatus === "connected"
                ? "연결되었습니다! 지금 말씀하세요"
                : callStatus === "ended"
                  ? "잠시 후 메인 화면으로 돌아가요"
                  : isEmergencyCall
                    ? "예슬 · 보라 · 재권 중 먼저 받는 가족과\n바로 통화가 연결됩니다"
                    : callRoomUrl
                      ? `${activeContact?.name ?? "가족"}님이 전화를 받을 때까지 기다려 주세요`
                      : isFirebaseConfigured
                        ? "가족 대화방에 통화 요청을 보냈어요\n잠시 후 전화가 올 거예요"
                        : "가족에게 연락 요청을 보냈어요"}
            </Text>
            {isEmergencyCall && sosLocationText ? (
              <View style={styles.sosLocationPill}>
                <Text style={styles.sosLocationText}>{sosLocationText}</Text>
              </View>
            ) : null}
          </View>
          {isEmergencyCall ? (
            <View
              style={[
                styles.emergencyCallCircle,
                callStatus === "connected" && styles.callAvatarConnected,
              ]}
            >
              <Text style={{ fontSize: 78 }}>🚨</Text>
            </View>
          ) : activeContact ? (
            <Image
              source={activeContact.photo}
              style={[
                styles.callAvatar,
                callStatus === "connected" && styles.callAvatarConnected,
              ]}
              resizeMode="cover"
            />
          ) : null}
          <TouchableOpacity
            style={[
              styles.endCallBtn,
              isEmergencyCall && callStatus === "connecting" && styles.endEmergencyBtn,
            ]}
            onPress={() => {
              stopSpeaking().catch(() => {});
              closeCallOverlay(true);
            }}
          >
            <Text
              style={[
                styles.endCallText,
                isEmergencyCall && callStatus === "connecting" && { color: "#B91C1C" },
              ]}
            >
              {callStatus === "ended"
                ? "닫기"
                : isEmergencyCall
                  ? "긴급 통화 종료"
                  : "전화 끊기"}
            </Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* 가족 수면 시간 안내 (현지 밤 12시~아침 8시 전화 자동 차단) */}
      <Modal visible={Boolean(sleepingNotice)} animationType="fade" transparent={false}>
        <View style={styles.sleepOverlay}>
          <View style={styles.overlayHeaderCenter}>
            <Text style={{ fontSize: 56, marginBottom: 8 }}>🌙</Text>
            <Text style={styles.sleepTitle}>
              지금은 {sleepingNotice?.contact.name}님이{"\n"}자는 시간이에요
            </Text>
            <View style={styles.sleepTimePill}>
              <Text style={styles.sleepTimePillText}>
                {sleepingNotice?.status.locationLabel} 현지 시각 ·{" "}
                {sleepingNotice?.status.localTimeText}
              </Text>
            </View>
            <Text style={styles.sleepBody}>
              지금은 쉬는 시간({sleepingNotice?.status.wakeUpText}까지)이라{"\n"}전화벨이 울리지 않아요.{"\n"}
              급한 일은 빨간 🚨 긴급 버튼을 꾹 눌러주세요.
            </Text>
          </View>
          {sleepingNotice?.contact ? (
            <Image
              source={sleepingNotice.contact.photo}
              style={styles.sleepAvatar}
              resizeMode="cover"
            />
          ) : null}
          <View style={{ width: "100%", gap: 12 }}>
            <TouchableOpacity
              style={styles.sleepMsgBtn}
              onPress={() => {
                stopSpeaking().catch(() => {});
                setSleepingNotice(null);
                handleVoiceMessage();
              }}
            >
              <Text style={styles.sleepMsgBtnText}>💬 아침에 볼 메시지 남기기</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.sleepCloseBtn}
              onPress={() => {
                stopSpeaking().catch(() => {});
                setSleepingNotice(null);
              }}
            >
              <Text style={styles.sleepCloseBtnText}>홈으로 돌아가기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 약/인슐린 완료 */}
      <Modal visible={showMedDone} animationType="fade" transparent={false}>
        <View style={[styles.doneOverlay, { backgroundColor: medDoneKind === "insulin" ? "#0F9D6B" : "#2F6FE0" }]}>
          <View style={styles.checkCircle}>
            <Text style={[styles.checkText, { color: medDoneKind === "insulin" ? "#0F9D6B" : "#2F6FE0" }]}>✓</Text>
          </View>
          <Text style={styles.doneHeading}>잘하셨어요!</Text>
          <Text style={styles.doneBody}>
            {medDoneKind === "insulin" ? "인슐린 맞으셨다고" : "약 드셨다고"}
            {"\n"}가족에게 바로 알렸어요.
          </Text>
          <Text style={styles.countdownPill}>{medCountdown}초 뒤 원래 화면으로 돌아가요</Text>
        </View>
      </Modal>

      {/* 택시 */}
      <Modal visible={taxiStep !== "none"} animationType="slide" transparent={false}>
        {taxiStep === "choose" ? (
          <View style={styles.taxiChooseOverlay}>
            <View style={styles.overlayHeaderCenter}>
              <Text style={styles.taxiBigEmoji}>🚕</Text>
              <Text style={styles.taxiChooseTitle}>어디로 가실까요?</Text>
              <Text style={styles.taxiChooseSub}>버튼을 한 번만 눌러주세요</Text>
            </View>
            <View style={{ gap: 18 }}>
              <TouchableOpacity style={styles.taxiHomeBtn} onPress={() => handleRequestTaxi("집으로")}>
                <Text style={styles.taxiChoiceText}>🏠 집으로 가기</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.taxiHospitalBtn} onPress={() => handleRequestTaxi("병원으로")}>
                <Text style={styles.taxiChoiceText}>🏥 병원으로 가기</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.taxiCancelBtn} onPress={() => setTaxiStep("none")}>
              <Text style={styles.taxiCancelText}>취소 (돌아가기)</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.taxiStatusScreen}>
            <View style={styles.taxiTopBar}>
              <TouchableOpacity style={styles.backCircle} onPress={() => setTaxiStep("choose")}>
                <Text style={styles.backArrow}>←</Text>
              </TouchableOpacity>
              <Text style={styles.taxiTopTitle}>택시 부르기</Text>
              <TouchableOpacity style={styles.donePill} onPress={() => setTaxiStep("none")}>
                <Text style={styles.donePillText}>완료</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.cloudBanner}>
              {taxiDispatch ? (
                <>
                  <Text style={styles.cloudMainText}>차량번호 {taxiDispatch.plate}</Text>
                  <Text style={styles.cloudSubText}>
                    {taxiDispatch.eta ?? "곧 도착 예정"}
                  </Text>
                  <View style={[styles.statusBadge, { backgroundColor: "#DCFCE7" }]}>
                    <Text style={[styles.statusBadgeText, { color: "#166534" }]}>
                      ✅ {taxiDispatch.sender}님이 택시 배차를 보냈어요
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.cloudMainText}>
                    {taxiSending ? "위치 전송 중..." : `${taxiDestination} 택시 요청 완료`}
                  </Text>
                  <Text style={styles.cloudSubText}>
                    📍 {taxiLocationText ?? "현재 위치를 확인하고 있어요..."}
                  </Text>
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusBadgeText}>
                      {isFirebaseConfigured
                        ? "가족 대화방에 위치 전송됨"
                        : "가족 대화방 미연결"}
                    </Text>
                  </View>
                </>
              )}
            </View>
            <View style={styles.taxiGrid}>
              <View style={styles.taxiGridRow}>
                <TouchableOpacity
                  style={styles.taxiWhiteCard}
                  onPress={() =>
                    Alert.alert(
                      "택시 요청 상태",
                      taxiDispatch
                        ? `차량번호 ${taxiDispatch.plate} (${taxiDispatch.eta ?? "곧 도착 예정"})`
                        : `${taxiDestination} 택시 요청이 전송되었습니다.\n현재 위치: ${taxiLocationText ?? "확인 중"}`
                    )
                  }
                >
                  <Text style={styles.taxiCardEmoji}>🚕</Text>
                  <Text style={styles.taxiCardLabel}>택시 출발</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.taxiWhiteCard}
                  onPress={() =>
                    speak(
                      taxiDispatch
                        ? `차량번호 ${taxiDispatch.plate}, ${taxiDispatch.eta ?? "곧 도착 예정입니다"}.`
                        : `${taxiDestination} 택시 요청을 보냈습니다. 현재 위치는 ${taxiLocationText ?? "확인 중"} 입니다.`
                    )
                  }
                >
                  <Text style={styles.taxiCardEmoji}>🔊</Text>
                  <Text style={styles.taxiCardLabel}>소리 듣기</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.taxiGridRow}>
                <TouchableOpacity
                  style={styles.taxiWhiteCard}
                  onPress={() => {
                    setTaxiStep("none");
                    handleCall(contacts[0]);
                  }}
                >
                  <Text style={styles.taxiCardEmoji}>👩‍🦰</Text>
                  <Text style={styles.taxiCardLabel}>가족에게 전화</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.taxiWhiteCard, styles.taxiHelpCardBorder]}
                  onPress={() => {
                    setTaxiStep("none");
                    handleSosComplete();
                  }}
                >
                  <Text style={styles.taxiCardEmoji}>🔔</Text>
                  <Text style={styles.taxiCardLabel}>도움 요청</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={styles.homeBlackBtn} onPress={() => setTaxiStep("none")}>
              <Text style={styles.homeBlackBtnText}>홈으로</Text>
            </TouchableOpacity>
          </View>
        )}
      </Modal>

      {/* 긴급 SOS 완료 */}
      <Modal visible={showSosDone} animationType="fade" transparent={false}>
        <View style={[styles.doneOverlay, { backgroundColor: "#DC2626" }]}>
          <View style={styles.checkCircle}>
            <Text style={{ fontSize: 54 }}>🚨</Text>
          </View>
          <Text style={styles.doneHeading}>가족에게 연락했어요!</Text>
          <Text style={[styles.doneBody, { color: "#FEE2E2" }]}>
            긴급 알림을 보냈습니다.{"\n"}잠시만 기다려주세요.
          </Text>
          {sosLocationText ? (
            <View style={styles.sosLocationPill}>
              <Text style={styles.sosLocationText}>{sosLocationText}</Text>
            </View>
          ) : null}
          <TouchableOpacity style={styles.sosCloseBtn} onPress={() => setShowSosDone(false)}>
            <Text style={styles.sosCloseText}>괜찮아졌어요 (돌아가기)</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },

  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8 },
  headerLeft: { flex: 1 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dateText: { fontSize: 19, fontWeight: "800", color: "#4C3D99" },
  iconChip: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.88)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#EAE5F8" },
  iconChipText: { fontSize: 16 },
  timeText: { fontSize: 46, fontWeight: "900", color: "#231F3A", marginTop: 0 },

  sosWrap: { alignItems: "center", marginLeft: 10 },
  sosShadow: { shadowColor: "#7F1D1D", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 10, elevation: 9, borderRadius: 36 },
  sosCircle: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 3, borderColor: "rgba(255,255,255,0.7)" },
  sosFill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(110,10,10,0.6)" },
  sosEmoji: { fontSize: 32 },
  sosLabel: { fontSize: 12, fontWeight: "800", color: "#7F1D1D", marginTop: 4 },

  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    borderWidth: 2,
    borderColor: "#EAE5F8",
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    shadowColor: "#4C3D99",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 5,
  },
  bannerIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F3F0FF", alignItems: "center", justifyContent: "center" },
  bannerWhen: { fontSize: 13, fontWeight: "800", color: "#6E6A85" },
  bannerTitle: { fontSize: 20, fontWeight: "900", color: "#231F3A" },

  replyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F5F3FF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#A78BFA",
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
    shadowColor: "#4C1D95",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 5,
  },
  replyBannerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#DDD6FE", alignItems: "center", justifyContent: "center" },
  replyBannerAuthor: { fontSize: 13, fontWeight: "800", color: "#5B21B6" },
  replyBannerText: { fontSize: 18, fontWeight: "900", color: "#1E1B4B", lineHeight: 24 },

  toast: { backgroundColor: "#231F3A", borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 10 },
  toastText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", textAlign: "center" },

  grid: { flex: 1, gap: 14 },
  gridRow: { flexDirection: "row", gap: 12 },
  flexCard: { flex: 1 },

  avatar: { width: 70, height: 70, borderRadius: 35, borderWidth: 3, borderColor: "#FFFFFF", backgroundColor: "#EDE9FE" },
  avatarSleeping: { opacity: 0.72 },
  contactName: { fontSize: 22, fontWeight: "900", color: "#231F3A", marginTop: 8 },
  callPill: { marginTop: 6, backgroundColor: "#7360F2", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  callPillText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  sleepPill: { backgroundColor: "#312E81" },
  sleepPillText: { color: "#E0E7FF" },

  cardCenter: { alignItems: "center", justifyContent: "center", gap: 6, zIndex: 2, paddingHorizontal: 8 },
  bigIconCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.6)" },
  bigEmoji: { fontSize: 40 },
  whiteTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", textAlign: "center", lineHeight: 28, textShadowColor: "rgba(0,0,0,0.22)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 3 },
  darkTitle: { fontSize: 23, fontWeight: "900", color: "#3B2A00", textAlign: "center", lineHeight: 29 },
  holdPill: { fontSize: 12.5, fontWeight: "800", color: "#064E3B", backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden", maxWidth: "100%" },
  msgPill: { fontSize: 13, fontWeight: "800", color: "#4C1D95", backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  tapPill: { fontSize: 13, fontWeight: "800", color: "#3B2A00", backgroundColor: "rgba(255,255,255,0.9)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  holdFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,40,30,0.45)" },
  listChip: { position: "absolute", top: 8, left: 8, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", zIndex: 5 },
  swapChip: { position: "absolute", top: 8, right: 8, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", zIndex: 5 },
  swapChipText: { fontSize: 16 },

  barEmoji: { fontSize: 30 },
  barTitle: { fontSize: 19, fontWeight: "900", color: "#231F3A", marginTop: 2 },
  barTitleLight: { fontSize: 19, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },
  barTitleSmall: { fontSize: 15.5, fontWeight: "900", color: "#231F3A", marginTop: 2 },
  barTitleLightSmall: { fontSize: 15.5, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },

  settingsClose: { margin: 20, backgroundColor: "#7360F2", borderRadius: 999, paddingVertical: 16, alignItems: "center" },
  settingsCloseText: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },

  albumOverlay: { flex: 1, backgroundColor: "#000000", justifyContent: "space-between" },
  albumBackdropImage: { ...StyleSheet.absoluteFillObject, opacity: 0.55 },
  albumBackdropDim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)" },
  albumLandscapeWrap: { ...StyleSheet.absoluteFillObject, justifyContent: "center", alignItems: "center" },
  albumPortraitFull: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  albumTopClock: { alignItems: "center", paddingTop: 48, paddingBottom: 18, paddingHorizontal: 20, backgroundColor: "rgba(0,0,0,0.35)" },
  albumDate: { fontSize: 22, fontWeight: "700", color: "#E2E8F0" },
  albumTime: { fontSize: 56, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },
  albumBottomOverlay: { alignItems: "center", paddingTop: 20, paddingBottom: 34, paddingHorizontal: 24, backgroundColor: "rgba(0,0,0,0.45)" },
  albumCaption: { fontSize: 24, fontWeight: "900", color: "#FFFFFF", textAlign: "center", lineHeight: 32 },
  albumSub: { fontSize: 16, fontWeight: "600", color: "#E2E8F0", textAlign: "center", marginTop: 6, marginBottom: 16 },
  albumTouchHint: { backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  albumTouchHintText: { fontSize: 18, fontWeight: "900", color: "#0F172A" },

  reminderBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.85)", justifyContent: "center", padding: 20 },
  reminderCard: { backgroundColor: "#FFFFFF", borderRadius: 28, padding: 24, alignItems: "center", borderWidth: 5, borderColor: "#10B981" },
  reminderEmoji: { fontSize: 54, marginBottom: 8 },
  reminderBadge: { backgroundColor: "#D1FAE5", paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999, marginBottom: 10 },
  reminderBadgeText: { fontSize: 17, fontWeight: "800", color: "#065F46" },
  reminderTitle: { fontSize: 30, fontWeight: "900", color: "#0F172A", textAlign: "center", lineHeight: 38 },
  reminderBody: { fontSize: 18, fontWeight: "700", color: "#475569", textAlign: "center", marginTop: 10 },
  reminderOkBtn: { marginTop: 22, width: "100%", backgroundColor: "#059669", borderRadius: 22, paddingVertical: 20, alignItems: "center" },
  reminderOkText: { fontSize: 26, fontWeight: "900", color: "#FFFFFF" },
  reminderLaterBtn: { marginTop: 12, width: "100%", backgroundColor: "#F1F5F9", borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  reminderLaterText: { fontSize: 18, fontWeight: "700", color: "#334155" },

  replyPopupCard: { backgroundColor: "#FFFFFF", borderRadius: 28, padding: 24, alignItems: "center", borderWidth: 5, borderColor: "#8B5CF6" },
  replyPopupBadge: { backgroundColor: "#EDE9FE", paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999, marginBottom: 14 },
  replyPopupBadgeText: { fontSize: 18, fontWeight: "800", color: "#5B21B6" },
  replyPopupText: { fontSize: 28, fontWeight: "900", color: "#0F172A", textAlign: "center", lineHeight: 38, marginBottom: 6 },
  replyListenBtn: { marginTop: 18, width: "100%", backgroundColor: "#8B5CF6", borderRadius: 20, paddingVertical: 16, alignItems: "center" },
  replyListenText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  replyCloseBtn: { marginTop: 12, width: "100%", backgroundColor: "#1F2D1F", borderRadius: 20, paddingVertical: 18, alignItems: "center" },
  replyCloseText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },

  callOverlay: { flex: 1, backgroundColor: "#1F3A1C", justifyContent: "space-between", alignItems: "center", padding: 32 },
  callOverlayEmergency: { backgroundColor: "#DC2626" },
  callOverlayConnected: { backgroundColor: "#0F9D6B" },
  callOverlayEnded: { backgroundColor: "#1E293B" },
  callStatusPill: { backgroundColor: "rgba(255,255,255,0.22)", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, borderWidth: 2, borderColor: "rgba(255,255,255,0.7)" },
  callStatusPillText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  overlayHeaderCenter: { alignItems: "center", marginTop: 32 },
  callConnecting: { fontSize: 20, fontWeight: "700", color: "#CDE7C4" },
  callTarget: { fontSize: 42, fontWeight: "900", color: "#FFFFFF", marginTop: 8 },
  callSub: { fontSize: 18, color: "#E3F2DD", marginTop: 6, textAlign: "center", lineHeight: 26 },
  callAvatar: { width: 180, height: 180, borderRadius: 90, borderWidth: 6, borderColor: "#FFFFFF" },
  callAvatarConnected: { borderWidth: 10, borderColor: "#D1FAE5" },
  emergencyCallCircle: { width: 180, height: 180, borderRadius: 90, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", borderWidth: 6, borderColor: "#FECACA" },
  endCallBtn: { width: "100%", paddingVertical: 20, borderRadius: 24, backgroundColor: "#DC2626", alignItems: "center" },
  endEmergencyBtn: { backgroundColor: "#FFFFFF" },
  endCallText: { fontSize: 28, fontWeight: "900", color: "#FFFFFF" },

  sleepOverlay: { flex: 1, backgroundColor: "#1E293B", justifyContent: "space-between", alignItems: "center", padding: 28 },
  sleepTitle: { fontSize: 32, fontWeight: "900", color: "#FFFFFF", textAlign: "center", lineHeight: 42 },
  sleepTimePill: { marginTop: 14, backgroundColor: "#312E81", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: "#818CF8" },
  sleepTimePillText: { fontSize: 17, fontWeight: "800", color: "#E0E7FF" },
  sleepBody: { fontSize: 18, fontWeight: "600", color: "#CBD5E1", textAlign: "center", marginTop: 14, lineHeight: 28 },
  sleepAvatar: { width: 150, height: 150, borderRadius: 75, borderWidth: 5, borderColor: "#818CF8", opacity: 0.9 },
  sleepMsgBtn: { width: "100%", paddingVertical: 18, borderRadius: 22, backgroundColor: "#7C3AED", alignItems: "center" },
  sleepMsgBtnText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  sleepCloseBtn: { width: "100%", paddingVertical: 18, borderRadius: 22, backgroundColor: "#FFFFFF", alignItems: "center" },
  sleepCloseBtnText: { fontSize: 22, fontWeight: "900", color: "#1E293B" },

  doneOverlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  checkCircle: { width: 112, height: 112, borderRadius: 56, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  checkText: { fontSize: 64, fontWeight: "900" },
  doneHeading: { fontSize: 36, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  doneBody: { fontSize: 24, fontWeight: "700", color: "#E8FFF4", textAlign: "center", marginTop: 14, lineHeight: 34 },
  countdownPill: { marginTop: 28, fontSize: 17, fontWeight: "700", color: "#FFFFFF", backgroundColor: "rgba(0,0,0,0.3)", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, overflow: "hidden" },
  sosCloseBtn: { marginTop: 32, width: "100%", paddingVertical: 20, borderRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center" },
  sosCloseText: { fontSize: 22, fontWeight: "900", color: "#B91C1C" },
  sosLocationPill: { marginTop: 20, backgroundColor: "rgba(127,29,29,0.7)", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 16 },
  sosLocationText: { fontSize: 16, fontWeight: "700", color: "#FFFFFF", textAlign: "center" },

  taxiChooseOverlay: { flex: 1, backgroundColor: "#FFFBEB", justifyContent: "space-between", padding: 24 },
  taxiBigEmoji: { fontSize: 56 },
  taxiChooseTitle: { fontSize: 34, fontWeight: "900", color: "#0F172A", marginTop: 10 },
  taxiChooseSub: { fontSize: 18, fontWeight: "700", color: "#475569", marginTop: 4 },
  taxiHomeBtn: { backgroundColor: "#FBBF24", borderWidth: 4, borderColor: "#D97706", borderRadius: 24, paddingVertical: 28, alignItems: "center" },
  taxiHospitalBtn: { backgroundColor: "#FFFFFF", borderWidth: 4, borderColor: "#F59E0B", borderRadius: 24, paddingVertical: 28, alignItems: "center" },
  taxiChoiceText: { fontSize: 28, fontWeight: "900", color: "#0F172A" },
  taxiCancelBtn: { backgroundColor: "#E2E8F0", borderRadius: 18, paddingVertical: 16, alignItems: "center" },
  taxiCancelText: { fontSize: 22, fontWeight: "900", color: "#1E293B" },

  taxiStatusScreen: { flex: 1, backgroundColor: "#F3B73F", padding: 20, justifyContent: "space-between" },
  taxiTopBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  backCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  backArrow: { fontSize: 22, fontWeight: "900", color: "#111827" },
  taxiTopTitle: { fontSize: 24, fontWeight: "900", color: "#111827" },
  donePill: { backgroundColor: "#FFFFFF", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999 },
  donePillText: { fontSize: 16, fontWeight: "800", color: "#111827" },
  cloudBanner: { backgroundColor: "#FFFFFF", borderRadius: 40, paddingVertical: 24, paddingHorizontal: 20, alignItems: "center", marginVertical: 10 },
  cloudMainText: { fontSize: 26, fontWeight: "900", color: "#111827", textAlign: "center" },
  cloudSubText: { fontSize: 18, fontWeight: "700", color: "#1F2937", marginTop: 6, textAlign: "center" },
  statusBadge: { marginTop: 10, backgroundColor: "#EEF2FF", paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999 },
  statusBadgeText: { fontSize: 13, fontWeight: "800", color: "#4338CA" },
  taxiGrid: { flex: 1, gap: 14, marginVertical: 10 },
  taxiGridRow: { flex: 1, flexDirection: "row", gap: 14 },
  taxiWhiteCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 24, alignItems: "center", justifyContent: "center", padding: 12 },
  taxiHelpCardBorder: { borderWidth: 3, borderColor: "#111827" },
  taxiCardEmoji: { fontSize: 52, marginBottom: 10 },
  taxiCardLabel: { fontSize: 22, fontWeight: "900", color: "#111827" },
  homeBlackBtn: { backgroundColor: "#18181B", borderRadius: 999, paddingVertical: 18, alignItems: "center" },
  homeBlackBtnText: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },
});
