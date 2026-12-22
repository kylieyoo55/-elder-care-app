import React from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";

export function CallWebView({ uri }: { uri: string }) {
  return (
    <WebView
      source={{ uri }}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      mediaCapturePermissionGrantType="grant"
      style={styles.hidden}
    />
  );
}

const styles = StyleSheet.create({
  hidden: { width: 1, height: 1, opacity: 0, position: "absolute" },
});
