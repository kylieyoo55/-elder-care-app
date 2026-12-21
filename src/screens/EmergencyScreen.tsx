import React from "react";
import { View, Text, TouchableOpacity, Linking, StyleSheet } from "react-native";

export function EmergencyScreen() {
  const callNumber = (phone: string) => {
    Linking.openURL(`tel:${phone}`);
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.dangerBtn} onPress={() => callNumber("111")}>
        <Text style={styles.btnText}>응급 전화 (111)</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.secondaryBtn} onPress={() => callNumber("0800000000")}>
        <Text style={styles.btnText}>보호자 연결</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: "center", gap: 18, backgroundColor: "#F9FAFB" },
  dangerBtn: { backgroundColor: "#DC2626", paddingVertical: 24, borderRadius: 16, alignItems: "center" },
  secondaryBtn: { backgroundColor: "#1D4ED8", paddingVertical: 24, borderRadius: 16, alignItems: "center" },
  btnText: { color: "#FFFFFF", fontSize: 24, fontWeight: "800" },
});
