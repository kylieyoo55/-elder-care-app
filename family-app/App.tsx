import React, { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio } from "expo-av";
import Constants from "expo-constants";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import * as Updates from "expo-updates";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { initializeApp, getApps, getApp } from "firebase/app";
import { doc, getFirestore, serverTimestamp, setDoc } from "firebase/firestore";
import { resetNormalAudioMode, setupCallAudioMode } from "./callAudio";
import { startCallService, stopCallService } from "./modules/call-service";

const FAMILY_WEB_URL = "https://kylieyoo55.github.io/-elder-care-app/?v=23";
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30분마다 원격 업데이트 확인
const FAMILY_ROOM_ID = "eldercare-family-k7m9p4x2";
const FAMILY_MEMBER_ID_KEY = "family_member_id_v1";

const FIREBASE_CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || "AIzaSyBT3gjOtCtIGd3C7wORIi1RbVRM-s_P0ls",
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || "elder-care-app-204ba.firebaseapp.com",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "elder-care-app-204ba",
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || "elder-care-app-204ba.firebasestorage.app",
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "394413976581",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || "1:394413976581:web:3991e46dad4404b195c06c",
};

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as { targetMemberId?: unknown } | undefined;
    const targetMemberId = typeof data?.targetMemberId === "string" ? data.targetMemberId : "";
    if (targetMemberId && pendingMemberId && targetMemberId !== pendingMemberId) {
      return {
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }
    const isActive = AppState.currentState === "active";
    return {
      shouldShowAlert: !isActive,
      shouldPlaySound: !isActive,
      shouldSetBadge: true,
    };
  },
});

let cachedExpoToken = "";
let pendingMemberId = "";

async function saveExpoPushMember(memberId?: string) {
  if (memberId) {
    pendingMemberId = memberId;
    await AsyncStorage.setItem(FAMILY_MEMBER_ID_KEY, memberId).catch(() => {});
  }
  const resolvedMember = memberId || pendingMemberId;
  if (!cachedExpoToken || !FIREBASE_CONFIG.apiKey || !FIREBASE_CONFIG.projectId) return;
  const app = getApps().length === 0 ? initializeApp(FIREBASE_CONFIG) : getApp();
  const db = getFirestore(app);
  const safeId = cachedExpoToken.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  await setDoc(
    doc(db, "families", FAMILY_ROOM_ID, "expoPushSubs", safeId),
    {
      token: cachedExpoToken,
      ...(resolvedMember ? { memberId: resolvedMember } : {}),
      platform: Platform.OS,
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

async function registerNativePushToken() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("calls_cute", {
      name: "부모님 전화 (귀여운 벨소리)",
      importance: Notifications.AndroidImportance.MAX,
      sound: "cute_ringtone.wav",
      vibrationPattern: [0, 400, 150, 400, 150, 500],
      lightColor: "#7360F2",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    });

    await Notifications.setNotificationChannelAsync("sos_cute", {
      name: "긴급 SOS 단체 호출",
      importance: Notifications.AndroidImportance.MAX,
      sound: "sos_ringtone.wav",
      vibrationPattern: [0, 600, 150, 600, 150, 600],
      lightColor: "#E11D48",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    });

    await Notifications.setNotificationChannelAsync("messages_cute_v2", {
      name: "가족 메시지 · 택시 · 약 알림 (귀여운 짧은음)",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "msg_chime.wav",
      vibrationPattern: [0, 150, 80, 150],
    });
  }

  const existingPerm = await Notifications.getPermissionsAsync();
  let finalStatus = existingPerm.status;
  if (existingPerm.status !== "granted" && existingPerm.canAskAgain !== false) {
    const alreadyAsked = await AsyncStorage.getItem("perm_notif_asked_v1").catch(() => null);
    if (!alreadyAsked) {
      await AsyncStorage.setItem("perm_notif_asked_v1", "1").catch(() => {});
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
    }
  }
  if (finalStatus !== "granted") return;

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return;

  const tokenResp = await Notifications.getExpoPushTokenAsync({ projectId });
  const token = tokenResp.data;
  if (!token) return;
  cachedExpoToken = token;
  await saveExpoPushMember();
}

interface PendingPushCall {
  url: string;
  targetMemberId: string;
  roomId: string;
  isEmergency: boolean;
}

function FamilyShell() {
  const webViewRef = useRef<WebView>(null);
  const webViewLoadedRef = useRef(false);
  const pendingPushCallRef = useRef<PendingPushCall | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [inCallUrl, setInCallUrl] = useState<string | null>(null);
  const [webCallActive, setWebCallActive] = useState(false);
  const isInCall = webCallActive || inCallUrl !== null;
  const isInCallRef = useRef(false);
  isInCallRef.current = isInCall;

  const injectPushCall = (call: PendingPushCall) => {
    if (!call.isEmergency && call.targetMemberId && pendingMemberId && call.targetMemberId !== pendingMemberId) {
      return;
    }
    const escapedUrl = JSON.stringify(call.url);
    const escapedTarget = JSON.stringify(call.targetMemberId);
    const escapedRoomId = JSON.stringify(call.roomId || null);
    const escapedEmergency = JSON.stringify(call.isEmergency);
    webViewRef.current?.injectJavaScript(
      `if (window.__answerIncomingCallFromPush) { window.__answerIncomingCallFromPush(${escapedUrl}, ${escapedTarget}, ${escapedRoomId}, ${escapedEmergency}); } true;`
    );
  };

  // 통화 중에는 화면이 꺼져도 마이크와 연결이 끊기지 않도록 오디오 세션 + 화면 유지 + 포그라운드 서비스 유지
  useEffect(() => {
    if (!isInCall) return;
    let cancelled = false;
    setupCallAudioMode().catch(() => {});
    activateKeepAwakeAsync("active-call").catch(() => {});
    const start = async () => {
      try {
        const mic = await Audio.requestPermissionsAsync();
        if (!cancelled && mic.granted) startCallService();
      } catch {}
    };
    start();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
    });
    return () => {
      cancelled = true;
      sub.remove();
      stopCallService();
      deactivateKeepAwake("active-call").catch(() => {});
      resetNormalAudioMode().catch(() => {});
    };
  }, [isInCall]);

  useEffect(() => {
    (async () => {
      try {
        const savedMemberId = await AsyncStorage.getItem(FAMILY_MEMBER_ID_KEY);
        if (savedMemberId) pendingMemberId = savedMemberId;
      } catch {}
      try {
        const mic = await Audio.getPermissionsAsync();
        if (!mic.granted && mic.canAskAgain !== false) {
          const alreadyAskedMic = await AsyncStorage.getItem("perm_mic_asked_v1").catch(() => null);
          if (!alreadyAskedMic) {
            await AsyncStorage.setItem("perm_mic_asked_v1", "1").catch(() => {});
            await Audio.requestPermissionsAsync();
          }
        }
      } catch {}
      try {
        await registerNativePushToken();
      } catch {}
    })();
  }, []);

  // 자동 업데이트: 미리 내려받아 두고, 통화를 끊지 않도록 앱이 백그라운드이고 통화 중이 아닐 때만 적용
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let updateReady = false;
    let checking = false;
    const applyIfIdle = () => {
      if (updateReady && !isInCallRef.current && AppState.currentState === "background") {
        Updates.reloadAsync().catch(() => {});
      }
    };
    const check = async () => {
      if (checking || updateReady) return;
      checking = true;
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          await Updates.fetchUpdateAsync();
          updateReady = true;
          applyIfIdle();
        }
      } catch {
      } finally {
        checking = false;
      }
    };
    check();
    const intervalId = setInterval(check, UPDATE_CHECK_INTERVAL_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
      else applyIfIdle();
    });
    return () => {
      clearInterval(intervalId);
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const data = response.notification.request.content.data as
        | { url?: unknown; targetMemberId?: unknown; roomId?: unknown; isEmergency?: unknown }
        | undefined;
      const url = data?.url;
      if (typeof url !== "string" || !url.startsWith("https://vdo.ninja")) return;
      const call: PendingPushCall = {
        url,
        targetMemberId: typeof data?.targetMemberId === "string" ? data.targetMemberId : "",
        roomId: typeof data?.roomId === "string" ? data.roomId : "",
        isEmergency: Boolean(data?.isEmergency),
      };
      if (!call.isEmergency && call.targetMemberId && pendingMemberId && call.targetMemberId !== pendingMemberId) {
        return;
      }
      if (webViewLoadedRef.current) {
        injectPushCall(call);
      } else {
        pendingPushCallRef.current = call;
      }
    };

    Notifications.getLastNotificationResponseAsync()
      .then(handleResponse)
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="dark" backgroundColor="#F5F3FB" />
      {inCallUrl ? (
        <View style={styles.callBar}>
          <Text style={styles.callBarText}>📞 통화 연결 중 (마이크 자동 허용됨)</Text>
          <TouchableOpacity
            style={styles.callBackBtn}
            onPress={() => {
              setInCallUrl(null);
              webViewRef.current?.injectJavaScript(`window.location.href = "${FAMILY_WEB_URL}"; true;`);
            }}
          >
            <Text style={styles.callBackBtnText}>통화 끝 · 돌아가기</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <WebView
        ref={webViewRef}
        source={{ uri: FAMILY_WEB_URL }}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        allowsInlineMediaPlayback={true}
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        allowFileAccess={true}
        onMessage={(event) => {
          try {
            const msg = JSON.parse(event.nativeEvent.data) as {
              type?: string;
              memberId?: string;
              active?: boolean;
            };
            if (msg.type === "memberChanged" && msg.memberId) {
              saveExpoPushMember(msg.memberId).catch(() => {});
            } else if (msg.type === "callState") {
              setWebCallActive(msg.active === true);
            }
          } catch {}
        }}
        onLoadEnd={() => {
          webViewLoadedRef.current = true;
          const pending = pendingPushCallRef.current;
          if (pending) {
            pendingPushCallRef.current = null;
            injectPushCall(pending);
          }
        }}
        onLoadStart={() => setWebCallActive(false)}
        onNavigationStateChange={(nav) => {
          setCanGoBack(nav.canGoBack);
          setInCallUrl(nav.url.startsWith("https://vdo.ninja") ? nav.url : null);
        }}
        onShouldStartLoadWithRequest={(req) => {
          if (
            req.url.startsWith("https://kylieyoo55.github.io/-elder-care-app") ||
            req.url.startsWith("https://vdo.ninja")
          ) {
            return true;
          }
          if (req.url.startsWith("http")) {
            Linking.openURL(req.url).catch(() => {});
            return false;
          }
          return true;
        }}
        style={styles.webview}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <View style={styles.container}>
        <FamilyShell />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F3FB" },
  webview: { flex: 1, backgroundColor: "#F5F3FB" },
  callBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0F9D6B",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  callBarText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  callBackBtn: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  callBackBtnText: { color: "#065F46", fontSize: 13, fontWeight: "900" },
});
