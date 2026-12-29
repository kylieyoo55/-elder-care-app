import React from "react";
import { StyleSheet } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";

export interface CallWebViewProps {
  uri: string;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

// 화면 꺼짐·Wi-Fi 전환 등 일시적 끊김은 통화 종료로 보지 않고 재연결을 기다린다.
// (상대방이 직접 끊은 경우는 Firestore 상태로 즉시 종료됨)
export const DISCONNECT_GRACE_MS = 45000;

const DETECT_CALL_STATE_JS = `
(function() {
  if (window.__elderCareCallHooked) return;
  window.__elderCareCallHooked = true;

  var pcs = new Set();
  var lastState = "connecting";
  var disconnectTimer = null;

  function post(type) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: type }));
      }
    } catch (e) {}
  }

  function hasLiveRemoteAudio(pc) {
    try {
      var receivers = pc.getReceivers ? pc.getReceivers() : [];
      for (var i = 0; i < receivers.length; i++) {
        var track = receivers[i] && receivers[i].track;
        if (track && track.kind === "audio" && track.readyState === "live") {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function hasLiveMediaElement() {
    try {
      var els = document.querySelectorAll("audio, video");
      for (var i = 0; i < els.length; i++) {
        var stream = els[i].srcObject;
        if (stream && stream.getAudioTracks) {
          var tracks = stream.getAudioTracks();
          for (var j = 0; j < tracks.length; j++) {
            if (tracks[j].readyState === "live") return true;
          }
        }
      }
    } catch (e) {}
    return false;
  }

  function evaluate() {
    var connected = false;
    var checking = false;
    pcs.forEach(function(pc) {
      var ice = pc.iceConnectionState;
      var st = pc.connectionState;
      var isPeerUp = ice === "connected" || ice === "completed" || st === "connected";
      if (isPeerUp && hasLiveRemoteAudio(pc)) {
        connected = true;
      } else if (ice === "checking" || st === "connecting") {
        checking = true;
      }
    });
    if (!connected && hasLiveMediaElement()) {
      connected = true;
    }

    if (connected) {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
      if (lastState !== "connected") {
        lastState = "connected";
        post("connected");
      }
    } else if (checking) {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
    } else if (lastState === "connected" && !disconnectTimer) {
      disconnectTimer = setTimeout(function() {
        disconnectTimer = null;
        lastState = "disconnected";
        post("disconnected");
      }, ${DISCONNECT_GRACE_MS});
    }
  }

  function wrapPeerConnection(OrigPC) {
    if (!OrigPC) return OrigPC;
    function WrappedPC(config, constraints) {
      var pc = constraints !== undefined ? new OrigPC(config, constraints) : new OrigPC(config);
      pcs.add(pc);
      try {
        pc.addEventListener("iceconnectionstatechange", evaluate);
        pc.addEventListener("connectionstatechange", evaluate);
        pc.addEventListener("track", evaluate);
      } catch (e) {}
      return pc;
    }
    WrappedPC.prototype = OrigPC.prototype;
    return WrappedPC;
  }

  if (window.RTCPeerConnection) {
    window.RTCPeerConnection = wrapPeerConnection(window.RTCPeerConnection);
  }
  if (window.webkitRTCPeerConnection) {
    window.webkitRTCPeerConnection = wrapPeerConnection(window.webkitRTCPeerConnection);
  }

  setInterval(evaluate, 1000);
})();
true;
`;

export function CallWebView({ uri, onConnected, onDisconnected }: CallWebViewProps) {
  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as { type?: string };
      if (payload.type === "connected") {
        onConnected?.();
      } else if (payload.type === "disconnected") {
        onDisconnected?.();
      }
    } catch {
      // Ignore unrelated WebView messages
    }
  };

  return (
    <WebView
      source={{ uri }}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      mediaCapturePermissionGrantType="grant"
      injectedJavaScriptBeforeContentLoaded={DETECT_CALL_STATE_JS}
      onMessage={handleMessage}
      style={styles.hidden}
    />
  );
}

const styles = StyleSheet.create({
  hidden: { width: 1, height: 1, opacity: 0, position: "absolute" },
});
