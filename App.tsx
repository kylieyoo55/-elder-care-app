import React, { useEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useKeepAwake } from "expo-keep-awake";
import * as Updates from "expo-updates";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RootNavigator } from "./src/navigation/RootNavigator";

const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30분마다 원격 업데이트 확인

export default function App() {
  // 거실 액자처럼 화면이 꺼지지 않도록 유지
  useKeepAwake();

  useEffect(() => {
    if (!Updates.isEnabled || __DEV__ || Platform.OS === "web") return;

    const checkAndApplyUpdate = async () => {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch {
        // 오프라인/일시적 오류 시 어르신 화면에 오류 팝업을 띄우지 않고 무시
      }
    };

    const initialTimer = setTimeout(checkAndApplyUpdate, 5000);
    const intervalId = setInterval(checkAndApplyUpdate, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  }, []);

  if (Platform.OS === "web") {
    return (
      <SafeAreaProvider>
        <View style={styles.webBackdrop}>
          <View style={styles.webPhoneFrame}>
            <StatusBar style="dark" />
            <RootNavigator />
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  webPhoneFrame: {
    flex: 1,
    width: "100%",
    maxWidth: 430,
    maxHeight: 900,
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 32,
  },
});
