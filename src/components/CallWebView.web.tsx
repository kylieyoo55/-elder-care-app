import React, { useEffect, useRef } from "react";

// 일시적 끊김은 통화 종료로 보지 않고 재연결을 기다린다 (CallWebView.tsx와 동일)
const DISCONNECT_GRACE_MS = 20000;

export interface CallWebViewProps {
  uri: string;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export function CallWebView({ uri, onConnected, onDisconnected }: CallWebViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacksRef = useRef({ onConnected, onDisconnected });
  callbacksRef.current = { onConnected, onDisconnected };

  useEffect(() => {
    if (typeof window === "undefined") return;

    const clearDisconnectTimer = () => {
      if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    };
    const markConnected = () => {
      clearDisconnectTimer();
      callbacksRef.current.onConnected?.();
    };
    const markDisconnected = () => {
      if (disconnectTimerRef.current) return;
      disconnectTimerRef.current = setTimeout(() => {
        disconnectTimerRef.current = null;
        callbacksRef.current.onDisconnected?.();
      }, DISCONNECT_GRACE_MS);
    };

    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as { action?: string; value?: unknown } | null;
      if (!data || !data.action) return;

      if (data.action === "guest-connected") {
        markConnected();
      } else if (data.action === "view-connection" || data.action === "push-connection") {
        if (data.value === true) {
          markConnected();
        } else if (data.value === false) {
          markDisconnected();
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      clearDisconnectTimer();
    };
  }, []);

  return React.createElement("iframe", {
    ref: iframeRef,
    src: uri,
    allow: "microphone; autoplay",
    title: "voice-call",
    style: { width: 1, height: 1, opacity: 0, border: 0, position: "absolute" },
  });
}
