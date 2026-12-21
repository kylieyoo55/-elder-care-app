import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { doc, onSnapshot } from "firebase/firestore";
import { isElevenLabsConfigured, speakWithElevenLabs } from "../services/elevenlabs";
import { db, ensureSignedIn, logCaregiverEvent } from "../services/firebase";

const HOLD_DURATION_MS = 1000;
const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // 3분
const ALBUM_SLIDE_INTERVAL_MS = 6000;
const GUARDIAN_PHONE = "0800000000";

const ALBUM_SLIDES = [
  {
    id: "1",
    caption: "가족과 함께한 따뜻한 순간",
    sub: "늘 건강하고 행복하세요",
    source: require("../../assets/splash-icon.png"),
  },
  {
    id: "2",
    caption: "보고 싶은 딸이 뉴질랜드에서 응원해요",
    sub: "필요할 땐 화면을 터치해 주세요",
    source: require("../../assets/icon.png"),
  },
  {
    id: "3",
    caption: "오늘도 물 한 잔, 가벼운 산책",
    sub: "화면을 터치하면 버튼이 나와요",
    source: require("../../assets/splash-icon.png"),
  },
];

interface ActiveAlert {
  badge: string;
  title: string;
  body: string;
  speech: string;
  kind: "insulin" | "taxi" | "schedule";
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
  const [clock, setClock] = useState(() => formatKoreanClock(new Date()));
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  const [isAlbumMode, setIsAlbumMode] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);

  const [showCallOverlay, setShowCallOverlay] = useState(false);
  const [showInsulinDone, setShowInsulinDone] = useState(false);
  const [insulinCountdown, setInsulinCountdown] = useState(3);
  const [taxiStep, setTaxiStep] = useState<"none" | "choose" | "status">("none");
  const [taxiDestination, setTaxiDestination] = useState<"집으로" | "병원으로">("병원으로");
  const [showSosDone, setShowSosDone] = useState(false);

  const insulinProgress = useRef(new Animated.Value(0)).current;
  const sosProgress = useRef(new Animated.Value(0)).current;
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const speak = useCallback(
    (text: string) => {
      if (!voiceEnabled || !isElevenLabsConfigured) return;
      speakWithElevenLabs(text).catch(() => {});
    },
    [voiceEnabled]
  );

  const hasActiveModal =
    showCallOverlay ||
    showInsulinDone ||
    taxiStep !== "none" ||
    showSosDone ||
    Boolean(activeAlert);

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }
    if (hasActiveModal || isAlbumMode) return;
    inactivityTimerRef.current = setTimeout(() => {
      setIsAlbumMode(true);
    }, INACTIVITY_TIMEOUT_MS);
  }, [hasActiveModal, isAlbumMode]);

  useEffect(() => {
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [resetInactivityTimer]);

  // 시계 1초 갱신
  useEffect(() => {
    const id = setInterval(() => setClock(formatKoreanClock(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  // 디지털 앨범 슬라이드 쇼
  useEffect(() => {
    if (!isAlbumMode) return;
    const id = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % ALBUM_SLIDES.length);
    }, ALBUM_SLIDE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [isAlbumMode]);

  // 인슐린 완료 3초 자동 복귀
  useEffect(() => {
    if (!showInsulinDone) return;
    setInsulinCountdown(3);
    const interval = setInterval(() => {
      setInsulinCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setShowInsulinDone(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [showInsulinDone]);

  // 보호자 원격 알림(인슐린/택시/일정) 수신 시 즉시 앨범 종료 & 큰 글씨 알림 + 음성 안내
  useEffect(() => {
    if (!db) return;
    let unsubscribe: (() => void) | undefined;

    ensureSignedIn()
      .then((uid) => {
        if (!db || !uid) return;
        const alertRef = doc(db, "elders", uid, "alerts", "active");
        unsubscribe = onSnapshot(alertRef, (snapshot) => {
          if (!snapshot.exists()) return;
          const data = snapshot.data();
          if (!data?.active || !data?.title) return;

          setIsAlbumMode(false);
          const nextAlert: ActiveAlert = {
            badge: String(data.badge || "보호자 알림"),
            title: String(data.title),
            body: String(data.body || "확인 버튼을 눌러주세요."),
            speech: String(data.speech || data.title),
            kind: data.kind === "taxi" || data.kind === "schedule" ? data.kind : "insulin",
          };
          setActiveAlert(nextAlert);
          speak(nextAlert.speech);
        });
      })
      .catch(() => {});

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [speak]);

  const toggleVoice = () => {
    resetInactivityTimer();
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (next && isElevenLabsConfigured) {
      speakWithElevenLabs("음성 안내가 켜졌습니다.").catch(() => {});
    }
  };

  const startHold = (anim: Animated.Value, onComplete: () => void) => {
    resetInactivityTimer();
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: HOLD_DURATION_MS,
      useNativeDriver: false,
    }).start();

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

  const handleCallDaughter = () => {
    resetInactivityTimer();
    setShowCallOverlay(true);
    speak("딸에게 전화를 연결합니다.");
    logCaregiverEvent({
      title: "📞 전화 연결 시도",
      detail: "부모님께서 [딸에게 전화] 버튼을 누르셨습니다.",
      type: "info",
    }).catch(() => {});
    Linking.openURL(`tel:${GUARDIAN_PHONE}`).catch(() => {});
  };

  const handleInsulinComplete = () => {
    setShowInsulinDone(true);
    speak("잘하셨어요! 딸에게 인슐린 맞으셨다고 알렸어요.");
    logCaregiverEvent({
      title: "✅ 엄마 인슐린 완료",
      detail: "부모님께서 투여 완료를 알리셨습니다.",
      type: "success",
    }).catch(() => {});
  };

  const handleOpenTaxi = () => {
    resetInactivityTimer();
    setTaxiStep("choose");
    speak("어디로 가실까요? 집으로 가기 또는 병원으로 가기를 눌러주세요.");
  };

  const handleRequestTaxi = (dest: "집으로" | "병원으로") => {
    setTaxiDestination(dest);
    setTaxiStep("status");
    speak(`${dest} 택시를 불렀습니다. 차량번호 12가 3456, 5분 뒤 도착 예정입니다.`);
    logCaregiverEvent({
      title: "🚕 택시 호출 요청",
      detail: `목적지: [${dest}] — 차량번호 12가 3456 배차 안내`,
      type: "warning",
    }).catch(() => {});
  };

  const handleSosComplete = () => {
    setShowSosDone(true);
    speak("딸에게 연락했어요. 잠시만 기다려주세요.");
    logCaregiverEvent({
      title: "🚨 긴급 호출 (SOS)",
      detail: "부모님께서 아파요! 도와주세요 버튼을 누르셨습니다. 즉시 확인해주세요!",
      type: "danger",
    }).catch(() => {});
  };

  const insulinWidth = insulinProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });
  const sosWidth = sosProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const currentSlide = ALBUM_SLIDES[slideIndex];
  const resolvedAsset = Image.resolveAssetSource(currentSlide.source);
  const slideAspectRatio =
    resolvedAsset?.width && resolvedAsset?.height
      ? resolvedAsset.width / resolvedAsset.height
      : 1;
  const isLandscapeSlide = slideAspectRatio > 1.05;

  return (
    <View style={styles.container} onTouchStart={resetInactivityTimer}>
      {/* 상단: 날짜, 초대형 시계, 음성 안내 & 앨범 전환 */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.dateText}>{clock.dateLabel}</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.albumChip}
              onPress={() => setIsAlbumMode(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.albumChipText}>🖼️ 앨범</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ttsToggle} onPress={toggleVoice} activeOpacity={0.8}>
              <Text style={styles.ttsToggleText}>
                {voiceEnabled ? "🔊 소리 켜짐" : "🔇 소리 꺼짐"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.timeText}>{clock.timeLabel}</Text>
      </View>

      {/* 상단 일정 배너 (누르면 음성 안내) */}
      <TouchableOpacity
        style={styles.scheduleBanner}
        onPress={() => {
          resetInactivityTimer();
          speak("오늘은 오후 2시에 정형외과 가는 날이에요.");
        }}
        activeOpacity={0.85}
      >
        <View style={styles.scheduleIconWrap}>
          <Text style={styles.scheduleIcon}>🔊</Text>
        </View>
        <Text style={styles.scheduleText}>
          오늘은 오후 2시에{"\n"}정형외과 가는 날이에요
        </Text>
      </TouchableOpacity>

      {/* 2x2 초대형 버튼 그리드 */}
      <View style={styles.grid}>
        <View style={styles.gridRow}>
          {/* ① 딸에게 전화 */}
          <TouchableOpacity
            style={[styles.card, styles.callCard]}
            onPress={handleCallDaughter}
            activeOpacity={0.85}
          >
            <View style={styles.emojiCircleLight}>
              <Text style={styles.emoji}>👩‍🦰</Text>
            </View>
            <Text style={styles.callTitle}>딸에게{"\n"}전화</Text>
            <Text style={styles.tapBadge}>한 번 누르기</Text>
          </TouchableOpacity>

          {/* ② 약/인슐린 맞았어요! (1초 길게 누르기) */}
          <Pressable
            style={[styles.card, styles.insulinCard]}
            onPressIn={() => startHold(insulinProgress, handleInsulinComplete)}
            onPressOut={() => cancelHold(insulinProgress)}
          >
            <Animated.View style={[styles.holdFillEmerald, { width: insulinWidth }]} />
            <View style={styles.cardContent}>
              <View style={styles.emojiCircleTranslucent}>
                <Text style={styles.emoji}>💉</Text>
              </View>
              <Text style={styles.whiteCardTitle}>약/인슐린{"\n"}맞았어요!</Text>
              <Text style={styles.holdBadgeEmerald}>1초 꾹 누르기</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.gridRow}>
          {/* ③ 택시 부르기 */}
          <TouchableOpacity
            style={[styles.card, styles.taxiCard]}
            onPress={handleOpenTaxi}
            activeOpacity={0.85}
          >
            <View style={styles.emojiCircleTaxi}>
              <Text style={styles.emoji}>🚕</Text>
            </View>
            <Text style={styles.taxiTitle}>택시{"\n"}부르기</Text>
            <Text style={styles.tapBadge}>한 번 누르기</Text>
          </TouchableOpacity>

          {/* ④ 아파요! 도와주세요 (1초 길게 누르기) */}
          <Pressable
            style={[styles.card, styles.sosCard]}
            onPressIn={() => startHold(sosProgress, handleSosComplete)}
            onPressOut={() => cancelHold(sosProgress)}
          >
            <Animated.View style={[styles.holdFillRed, { width: sosWidth }]} />
            <View style={styles.cardContent}>
              <View style={styles.emojiCircleTranslucent}>
                <Text style={styles.emoji}>🚨</Text>
              </View>
              <Text style={styles.whiteCardTitle}>아파요!{"\n"}도와주세요</Text>
              <Text style={styles.holdBadgeRed}>1초 꾹 누르기</Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* 디지털 앨범 모드 (3분 미터치 시 자동 진입, 아무 곳이나 터치 시 즉시 복귀) */}
      <Modal visible={isAlbumMode} animationType="fade" transparent={false}>
        <Pressable
          style={styles.albumOverlay}
          onPress={() => {
            setIsAlbumMode(false);
            resetInactivityTimer();
          }}
        >
          {/* 배경 흐림 레이어 (가로 사진일 때 위아래 여백을 자연스럽게 채움) */}
          <Image
            source={currentSlide.source}
            style={styles.albumBackdropImage}
            resizeMode="cover"
            blurRadius={24}
          />
          <View style={styles.albumBackdropDim} />

          {/* 메인 사진: 가로는 좌우 꽉 차게(contain), 세로는 화면 전체 꽉 차게(cover) */}
          {isLandscapeSlide ? (
            <View style={styles.albumLandscapeWrap}>
              <Image
                source={currentSlide.source}
                style={{ width: "100%", aspectRatio: slideAspectRatio }}
                resizeMode="contain"
              />
            </View>
          ) : (
            <Image
              source={currentSlide.source}
              style={styles.albumPortraitFull}
              resizeMode="cover"
            />
          )}

          {/* 상단 시계 오버레이 */}
          <View style={styles.albumTopClock}>
            <Text style={styles.albumDate}>{clock.dateLabel}</Text>
            <Text style={styles.albumTime}>{clock.timeLabel}</Text>
          </View>

          {/* 하단 문구 & 터치 안내 오버레이 */}
          <View style={styles.albumBottomOverlay}>
            <Text style={styles.albumCaption}>{currentSlide.caption}</Text>
            <Text style={styles.albumSub}>{currentSlide.sub}</Text>
            <View style={styles.albumTouchHint}>
              <Text style={styles.albumTouchHintText}>화면 터치 시 버튼 보기</Text>
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* 큰 글씨 원격 알림 팝업 (인슐린 / 택시 / 일정 알림) */}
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
                setActiveAlert(null);
                if (kind === "insulin") {
                  handleInsulinComplete();
                } else {
                  speak("확인했습니다.");
                }
              }}
            >
              <Text style={styles.reminderOkText}>✓ 네, 확인했어요!</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.reminderLaterBtn}
              onPress={() => {
                setActiveAlert(null);
                speak("네, 잠시 뒤에 다시 알려드릴게요.");
              }}
            >
              <Text style={styles.reminderLaterText}>조금 이따가 다시 알려줘</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 오버레이 A: 전화 연결 */}
      <Modal visible={showCallOverlay} animationType="fade" transparent={false}>
        <View style={styles.callOverlay}>
          <View style={styles.overlayHeaderCenter}>
            <Text style={styles.callConnecting}>연결 중입니다...</Text>
            <Text style={styles.callTarget}>사랑하는 딸</Text>
            <Text style={styles.callSub}>뉴질랜드 (보호자 연결)</Text>
          </View>
          <View style={styles.callAvatar}>
            <Text style={styles.callAvatarEmoji}>👩‍🦰</Text>
          </View>
          <TouchableOpacity
            style={styles.endCallBtn}
            onPress={() => {
              setShowCallOverlay(false);
              speak("전화를 끊었습니다.");
            }}
          >
            <Text style={styles.endCallText}>전화 끊기</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* 오버레이 B: 인슐린 완료 (3초 후 자동 복귀) */}
      <Modal visible={showInsulinDone} animationType="fade" transparent={false}>
        <View style={styles.insulinDoneOverlay}>
          <View style={styles.checkCircle}>
            <Text style={styles.checkText}>✓</Text>
          </View>
          <Text style={styles.doneHeading}>잘하셨어요!</Text>
          <Text style={styles.doneBody}>
            딸에게 인슐린 맞으셨다고{"\n"}바로 알렸어요.
          </Text>
          <Text style={styles.countdownPill}>
            {insulinCountdown}초 뒤 원래 화면으로 돌아가요
          </Text>
        </View>
      </Modal>

      {/* 오버레이 C: 택시 목적지 선택 + 노란색 택시 호출 상태 화면 */}
      <Modal visible={taxiStep !== "none"} animationType="slide" transparent={false}>
        {taxiStep === "choose" ? (
          <View style={styles.taxiChooseOverlay}>
            <View style={styles.overlayHeaderCenter}>
              <Text style={styles.taxiBigEmoji}>🚕</Text>
              <Text style={styles.taxiChooseTitle}>어디로 가실까요?</Text>
              <Text style={styles.taxiChooseSub}>버튼을 한 번만 눌러주세요</Text>
            </View>

            <View style={styles.taxiChoiceList}>
              <TouchableOpacity
                style={styles.taxiHomeBtn}
                onPress={() => handleRequestTaxi("집으로")}
              >
                <Text style={styles.taxiChoiceText}>🏠 집으로 가기</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.taxiHospitalBtn}
                onPress={() => handleRequestTaxi("병원으로")}
              >
                <Text style={styles.taxiChoiceText}>🏥 병원으로 가기</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.taxiCancelBtn}
              onPress={() => setTaxiStep("none")}
            >
              <Text style={styles.taxiCancelText}>취소 (돌아가기)</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.taxiStatusScreen}>
            <View style={styles.taxiTopBar}>
              <TouchableOpacity
                style={styles.backCircle}
                onPress={() => setTaxiStep("choose")}
              >
                <Text style={styles.backArrow}>←</Text>
              </TouchableOpacity>
              <Text style={styles.taxiTopTitle}>택시 부르기</Text>
              <TouchableOpacity
                style={styles.donePill}
                onPress={() => setTaxiStep("none")}
              >
                <Text style={styles.donePillText}>완료</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.cloudBanner}>
              <Text style={styles.cloudMainText}>차량번호 12가 3456</Text>
              <Text style={styles.cloudSubText}>
                {taxiDestination} · 5분 뒤 도착 예정
              </Text>
            </View>

            <View style={styles.taxiGrid}>
              <View style={styles.taxiGridRow}>
                <TouchableOpacity
                  style={styles.taxiWhiteCard}
                  onPress={() =>
                    Alert.alert("택시 출발", "차량번호 12가 3456 택시가 출발했습니다.")
                  }
                >
                  <Text style={styles.taxiCardEmoji}>🚕</Text>
                  <Text style={styles.taxiCardLabel}>택시 출발</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.taxiWhiteCard}
                  onPress={() =>
                    speak(
                      `차량번호 12가 3456 택시가 ${taxiDestination} 가기 위해 5분 뒤 도착 예정입니다.`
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
                    handleCallDaughter();
                  }}
                >
                  <Text style={styles.taxiCardEmoji}>👩‍🦰</Text>
                  <Text style={styles.taxiCardLabel}>딸에게 전화</Text>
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

            <TouchableOpacity
              style={styles.homeBlackBtn}
              onPress={() => setTaxiStep("none")}
            >
              <Text style={styles.homeBlackBtnText}>홈으로</Text>
            </TouchableOpacity>
          </View>
        )}
      </Modal>

      {/* 오버레이 D: 긴급 SOS 완료 */}
      <Modal visible={showSosDone} animationType="fade" transparent={false}>
        <View style={styles.sosDoneOverlay}>
          <View style={styles.sosIconCircle}>
            <Text style={styles.sosIconEmoji}>🚨</Text>
          </View>
          <Text style={styles.doneHeading}>따님께 연락했어요!</Text>
          <Text style={styles.sosDoneBody}>
            긴급 알림을 보냈습니다.{"\n"}잠시만 기다려주세요.
          </Text>
          <TouchableOpacity
            style={styles.sosCloseBtn}
            onPress={() => setShowSosDone(false)}
          >
            <Text style={styles.sosCloseText}>괜찮아졌어요 (돌아가기)</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 },
  header: { paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: "#F1F5F9" },
  headerTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  dateText: { fontSize: 20, fontWeight: "700", color: "#475569" },
  albumChip: { backgroundColor: "#FEF3C7", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  albumChipText: { fontSize: 13, fontWeight: "800", color: "#92400E" },
  ttsToggle: { backgroundColor: "#F1F5F9", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  ttsToggleText: { fontSize: 14, fontWeight: "700", color: "#1E293B" },
  timeText: { fontSize: 42, fontWeight: "900", color: "#0F172A", marginTop: 2 },

  scheduleBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EEF2FF",
    borderWidth: 3,
    borderColor: "#A5B4FC",
    borderRadius: 18,
    padding: 14,
    marginTop: 12,
    marginBottom: 12,
    gap: 12,
  },
  scheduleIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#4F46E5",
    alignItems: "center",
    justifyContent: "center",
  },
  scheduleIcon: { fontSize: 22 },
  scheduleText: { flex: 1, fontSize: 20, fontWeight: "900", color: "#1E1B4B", lineHeight: 27 },

  grid: { flex: 1, gap: 12 },
  gridRow: { flex: 1, flexDirection: "row", gap: 12 },
  card: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 4,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    overflow: "hidden",
  },
  cardContent: { alignItems: "center", justifyContent: "center", gap: 6, zIndex: 2 },
  callCard: { backgroundColor: "#F0F9FF", borderColor: "#0EA5E9", gap: 6 },
  insulinCard: { backgroundColor: "#059669", borderColor: "#047857" },
  taxiCard: { backgroundColor: "#FBBF24", borderColor: "#D97706", gap: 6 },
  sosCard: { backgroundColor: "#DC2626", borderColor: "#991B1B" },

  holdFillEmerald: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(6, 78, 59, 0.55)" },
  holdFillRed: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(127, 29, 29, 0.65)" },

  emojiCircleLight: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#E0F2FE", alignItems: "center", justifyContent: "center" },
  emojiCircleTranslucent: { width: 68, height: 68, borderRadius: 34, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },
  emojiCircleTaxi: { width: 68, height: 68, borderRadius: 34, backgroundColor: "rgba(255,255,255,0.55)", alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 38 },

  callTitle: { fontSize: 23, fontWeight: "900", color: "#082F49", textAlign: "center", lineHeight: 28 },
  taxiTitle: { fontSize: 23, fontWeight: "900", color: "#0F172A", textAlign: "center", lineHeight: 28 },
  whiteCardTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", textAlign: "center", lineHeight: 27 },

  tapBadge: { fontSize: 13, fontWeight: "700", color: "#0F172A", backgroundColor: "rgba(255,255,255,0.85)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  holdBadgeEmerald: { fontSize: 13, fontWeight: "800", color: "#064E3B", backgroundColor: "#D1FAE5", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  holdBadgeRed: { fontSize: 13, fontWeight: "800", color: "#7F1D1D", backgroundColor: "#FEE2E2", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },

  albumOverlay: { flex: 1, backgroundColor: "#000000", justifyContent: "space-between" },
  albumBackdropImage: { ...StyleSheet.absoluteFillObject, opacity: 0.55 },
  albumBackdropDim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)" },
  albumLandscapeWrap: { ...StyleSheet.absoluteFillObject, justifyContent: "center", alignItems: "center" },
  albumPortraitFull: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  albumTopClock: {
    alignItems: "center",
    paddingTop: 48,
    paddingBottom: 18,
    paddingHorizontal: 20,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  albumDate: { fontSize: 22, fontWeight: "700", color: "#E2E8F0" },
  albumTime: { fontSize: 56, fontWeight: "900", color: "#FFFFFF", marginTop: 2 },
  albumBottomOverlay: {
    alignItems: "center",
    paddingTop: 20,
    paddingBottom: 34,
    paddingHorizontal: 24,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  albumCaption: { fontSize: 24, fontWeight: "900", color: "#FFFFFF", textAlign: "center", lineHeight: 32 },
  albumSub: { fontSize: 16, fontWeight: "600", color: "#E2E8F0", textAlign: "center", marginTop: 6, marginBottom: 16 },
  albumTouchHint: { backgroundColor: "rgba(255,255,255,0.92)", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  albumTouchHintText: { fontSize: 18, fontWeight: "900", color: "#0F172A" },

  reminderBackdrop: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.85)", justifyContent: "center", padding: 20 },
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

  callOverlay: { flex: 1, backgroundColor: "#0C4A6E", justifyContent: "space-between", alignItems: "center", padding: 32 },
  overlayHeaderCenter: { alignItems: "center", marginTop: 32 },
  callConnecting: { fontSize: 20, fontWeight: "700", color: "#BAE6FD" },
  callTarget: { fontSize: 38, fontWeight: "900", color: "#FFFFFF", marginTop: 8 },
  callSub: { fontSize: 18, color: "#E0F2FE", marginTop: 4 },
  callAvatar: { width: 140, height: 140, borderRadius: 70, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  callAvatarEmoji: { fontSize: 72 },
  endCallBtn: { width: "100%", paddingVertical: 20, borderRadius: 24, backgroundColor: "#DC2626", alignItems: "center" },
  endCallText: { fontSize: 28, fontWeight: "900", color: "#FFFFFF" },

  insulinDoneOverlay: { flex: 1, backgroundColor: "#059669", alignItems: "center", justifyContent: "center", padding: 32 },
  checkCircle: { width: 112, height: 112, borderRadius: 56, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  checkText: { fontSize: 64, fontWeight: "900", color: "#059669" },
  doneHeading: { fontSize: 36, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  doneBody: { fontSize: 24, fontWeight: "700", color: "#D1FAE5", textAlign: "center", marginTop: 14, lineHeight: 34 },
  countdownPill: { marginTop: 28, fontSize: 17, fontWeight: "700", color: "#FFFFFF", backgroundColor: "rgba(6,78,59,0.7)", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999 },

  taxiChooseOverlay: { flex: 1, backgroundColor: "#FFFBEB", justifyContent: "space-between", padding: 24 },
  taxiBigEmoji: { fontSize: 56 },
  taxiChooseTitle: { fontSize: 34, fontWeight: "900", color: "#0F172A", marginTop: 10 },
  taxiChooseSub: { fontSize: 18, fontWeight: "700", color: "#475569", marginTop: 4 },
  taxiChoiceList: { gap: 18 },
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

  cloudBanner: {
    backgroundColor: "#FFFFFF",
    borderRadius: 40,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
    marginVertical: 10,
  },
  cloudMainText: { fontSize: 30, fontWeight: "900", color: "#111827" },
  cloudSubText: { fontSize: 20, fontWeight: "800", color: "#1F2937", marginTop: 6 },

  taxiGrid: { flex: 1, gap: 14, marginVertical: 10 },
  taxiGridRow: { flex: 1, flexDirection: "row", gap: 14 },
  taxiWhiteCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  taxiHelpCardBorder: { borderWidth: 3, borderColor: "#111827" },
  taxiCardEmoji: { fontSize: 52, marginBottom: 10 },
  taxiCardLabel: { fontSize: 22, fontWeight: "900", color: "#111827" },

  homeBlackBtn: { backgroundColor: "#18181B", borderRadius: 999, paddingVertical: 18, alignItems: "center" },
  homeBlackBtnText: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },

  sosDoneOverlay: { flex: 1, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", padding: 32 },
  sosIconCircle: { width: 108, height: 108, borderRadius: 54, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  sosIconEmoji: { fontSize: 54 },
  sosDoneBody: { fontSize: 24, fontWeight: "700", color: "#FEE2E2", textAlign: "center", marginTop: 14, lineHeight: 34 },
  sosCloseBtn: { marginTop: 32, width: "100%", paddingVertical: 20, borderRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center" },
  sosCloseText: { fontSize: 22, fontWeight: "900", color: "#B91C1C" },
});
