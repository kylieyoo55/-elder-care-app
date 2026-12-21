import React, { useEffect, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScheduleItem } from "../types";
import {
  fetchSchedulesFromFirebase,
  isFirebaseConfigured,
  syncSchedulesToFirebase,
} from "../services/firebase";

const STORAGE_KEY = "@elder_care_schedules_v1";

const DEFAULT_ITEMS: ScheduleItem[] = [
  { id: "1", title: "아침 약 복용", time: "08:30", done: false },
  { id: "2", title: "물 한 잔 마시기", time: "10:00", done: false },
  { id: "3", title: "저녁 약 복용", time: "19:00", done: false },
];

export function ScheduleScreen() {
  const [items, setItems] = useState<ScheduleItem[]>(DEFAULT_ITEMS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) setItems(JSON.parse(raw));
    });

    if (isFirebaseConfigured) {
      fetchSchedulesFromFirebase()
        .then((remoteItems) => {
          if (remoteItems && remoteItems.length > 0) {
            setItems(remoteItems);
            AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(remoteItems)).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, []);

  const toggleItem = async (id: string) => {
    const next = items.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
    setItems(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (isFirebaseConfigured) {
      syncSchedulesToFirebase(next).catch(() => {});
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.card, item.done && styles.cardDone]}
            onPress={() => toggleItem(item.id)}
          >
            <Text style={styles.time}>{item.time}</Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.status}>{item.done ? "완료" : "예정"}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: "#F9FAFB" },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 20,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  cardDone: { backgroundColor: "#ECFDF5", borderColor: "#86EFAC" },
  time: { fontSize: 16, fontWeight: "700", color: "#2563EB" },
  title: { fontSize: 22, fontWeight: "700", color: "#111827", marginTop: 4 },
  status: { fontSize: 16, color: "#4B5563", marginTop: 6 },
});
