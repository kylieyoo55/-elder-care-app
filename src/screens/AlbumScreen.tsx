import React from "react";
import { View, Text, StyleSheet } from "react-native";

export function AlbumScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>가족 앨범</Text>
      <Text style={styles.desc}>
        사진을 추가하려면 expo-image-picker를 연결하거나 로컬 assets 폴더에 이미지를 넣어주세요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: "center", backgroundColor: "#F9FAFB" },
  title: { fontSize: 28, fontWeight: "800", color: "#111827", marginBottom: 12 },
  desc: { fontSize: 18, lineHeight: 26, color: "#4B5563" },
});
