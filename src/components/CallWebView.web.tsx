import React, { useEffect, useRef } from "react";

export interface CallWebViewProps {
  uri: string;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export function CallWebView({ uri, onConnected, onDisconnected }: CallWebViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as { action?: string; value?: unknown } | null;
      if (!data || !data.action) return;

      if (data.action === "guest-connected") {
        onConnected?.();
      } else if (data.action === "view-connection" || data.action === "push-connection") {
        if (data.value === true) {
          onConnected?.();
        } else if (data.value === false) {
          onDisconnected?.();
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [onConnected, onDisconnected]);

  return React.createElement("iframe", {
    ref: iframeRef,
    src: uri,
    allow: "microphone; autoplay",
    title: "voice-call",
    style: { width: 1, height: 1, opacity: 0, border: 0, position: "absolute" },
  });
}
