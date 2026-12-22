import React from "react";

export function CallWebView({ uri }: { uri: string }) {
  return React.createElement("iframe", {
    src: uri,
    allow: "microphone; autoplay",
    title: "voice-call",
    style: { width: 1, height: 1, opacity: 0, border: 0, position: "absolute" },
  });
}
