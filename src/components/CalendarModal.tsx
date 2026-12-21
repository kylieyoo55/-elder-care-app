import React, { useEffect, useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarEvent } from "../types";
import {
  CATEGORY_META,
  formatDateKo,
  formatTimeShort,
  parseDateKey,
  sortEvents,
  toDateKey,
} from "../services/schedule";

interface CalendarModalProps {
  visible: boolean;
  onClose: () => void;
  events: CalendarEvent[];
  focusDate: string | null;
  onToggleDone: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
  recording: boolean;
  processing: boolean;
  onMicPress: () => void;
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export function CalendarModal({
  visible,
  onClose,
  events,
  focusDate,
  onToggleDone,
  onDelete,
  recording,
  processing,
  onMicPress,
}: CalendarModalProps) {
  const insets = useSafeAreaInsets();
  const todayKey = toDateKey(new Date());
  const [selected, setSelected] = useState(todayKey);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  useEffect(() => {
    if (!visible) return;
    const key = focusDate ?? toDateKey(new Date());
    const d = parseDateKey(key);
    setSelected(key);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  }, [visible, focusDate]);

  const byDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    sortEvents(events).forEach((e) => {
      (map[e.date] ||= []).push(e);
    });
    return map;
  }, [events]);

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1).getDay();
    const days = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const list: (number | null)[] = [...Array(first).fill(null)];
    for (let d = 1; d <= days; d++) list.push(d);
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [cursor]);

  const moveMonth = (delta: number) => {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  const dayEvents = byDate[selected] ?? [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <LinearGradient colors={["#EEF6EA", "#CFE3C6"]} style={[styles.screen, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBar}>
          <Text style={styles.title}>📅 일정표</Text>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>닫기</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.calendarCard}>
          <View style={styles.monthRow}>
            <TouchableOpacity style={styles.navBtn} onPress={() => moveMonth(-1)}>
              <Text style={styles.navText}>‹</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                const d = new Date();
                setCursor({ year: d.getFullYear(), month: d.getMonth() });
                setSelected(todayKey);
              }}
            >
              <Text style={styles.monthText}>
                {cursor.year}년 {cursor.month + 1}월
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => moveMonth(1)}>
              <Text style={styles.navText}>›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {WEEK.map((w, i) => (
              <Text key={w} style={[styles.weekText, i === 0 && styles.sun, i === 6 && styles.sat]}>
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((day, idx) => {
              if (day === null) return <View key={`e${idx}`} style={styles.cell} />;
              const key = toDateKey(new Date(cursor.year, cursor.month, day));
              const list = byDate[key] ?? [];
              const isSel = key === selected;
              const isToday = key === todayKey;
              return (
                <Pressable key={key} style={styles.cell} onPress={() => setSelected(key)}>
                  <View style={[styles.dayBubble, isToday && styles.todayBubble, isSel && styles.selBubble]}>
                    <Text style={[styles.dayText, (isToday || isSel) && styles.dayTextOn]}>{day}</Text>
                  </View>
                  <View style={styles.dotRow}>
                    {list.slice(0, 3).map((e) => (
                      <View
                        key={e.id}
                        style={[styles.dot, { backgroundColor: e.done ? "#CBD5E1" : CATEGORY_META[e.category].color }]}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={styles.dayHeading}>
          {formatDateKo(selected)} · {parseDateKey(selected).getMonth() + 1}월 {parseDateKey(selected).getDate()}일 할 일
        </Text>

        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 12 }}>
          {dayEvents.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>이 날은 일정이 없어요</Text>
              <Text style={styles.emptySub}>아래 🎤 버튼을 누르고 말씀해 보세요</Text>
            </View>
          ) : (
            dayEvents.map((e) => {
              const meta = CATEGORY_META[e.category];
              return (
                <Pressable
                  key={e.id}
                  style={[styles.eventCard, e.done && styles.eventDone]}
                  onLongPress={() =>
                    Alert.alert("일정 삭제", `"${e.title}" 일정을 지울까요?`, [
                      { text: "아니요", style: "cancel" },
                      { text: "지우기", style: "destructive", onPress: () => onDelete(e.id) },
                    ])
                  }
                >
                  <View style={[styles.eventIcon, { backgroundColor: meta.color }]}>
                    <Text style={styles.eventEmoji}>{meta.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTime}>{formatTimeShort(e.time)}</Text>
                    <Text style={[styles.eventTitle, e.done && styles.eventTitleDone]}>{e.title}</Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.checkBtn, e.done && styles.checkBtnOn]}
                    onPress={() => onToggleDone(e.id, !e.done)}
                  >
                    <Text style={[styles.checkText, e.done && { color: "#FFFFFF" }]}>{e.done ? "✓" : ""}</Text>
                  </TouchableOpacity>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <TouchableOpacity
          style={[styles.micBtn, recording && styles.micRecording, { marginBottom: insets.bottom + 12 }]}
          onPress={onMicPress}
          disabled={processing}
          activeOpacity={0.85}
        >
          <Text style={styles.micText}>
            {processing ? "⏳ 일정 만드는 중..." : recording ? "⏹ 다 말했어요 (누르면 저장)" : "🎤 말로 일정 올리기"}
          </Text>
        </TouchableOpacity>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  title: { fontSize: 28, fontWeight: "900", color: "#1F2D1F" },
  closeBtn: { backgroundColor: "#1F2D1F", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999 },
  closeText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },

  calendarCard: {
    backgroundColor: "rgba(255,255,255,0.85)",
    borderRadius: 28,
    padding: 12,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.95)",
    shadowColor: "#1F3A1C",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 8,
  },
  monthRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  navBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#E7F1E2", alignItems: "center", justifyContent: "center" },
  navText: { fontSize: 28, fontWeight: "900", color: "#1F2D1F", marginTop: -3 },
  monthText: { fontSize: 24, fontWeight: "900", color: "#1F2D1F" },
  weekRow: { flexDirection: "row" },
  weekText: { flex: 1, textAlign: "center", fontSize: 15, fontWeight: "800", color: "#475569", paddingVertical: 4 },
  sun: { color: "#DC2626" },
  sat: { color: "#2563EB" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.2857%", height: 50, alignItems: "center", justifyContent: "center" },
  dayBubble: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  todayBubble: { backgroundColor: "#86B07A" },
  selBubble: { backgroundColor: "#1F2D1F" },
  dayText: { fontSize: 17, fontWeight: "800", color: "#1F2D1F" },
  dayTextOn: { color: "#FFFFFF" },
  dotRow: { flexDirection: "row", gap: 3, height: 7, marginTop: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },

  dayHeading: { fontSize: 20, fontWeight: "900", color: "#1F2D1F", marginTop: 14, marginBottom: 8 },
  list: { flex: 1 },
  emptyCard: { backgroundColor: "rgba(255,255,255,0.7)", borderRadius: 22, padding: 24, alignItems: "center" },
  emptyText: { fontSize: 20, fontWeight: "800", color: "#334155" },
  emptySub: { fontSize: 15, fontWeight: "600", color: "#64748B", marginTop: 6 },
  eventCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 14,
    marginBottom: 10,
    shadowColor: "#1F3A1C",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  eventDone: { opacity: 0.55 },
  eventIcon: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  eventEmoji: { fontSize: 26 },
  eventTime: { fontSize: 15, fontWeight: "800", color: "#64748B" },
  eventTitle: { fontSize: 22, fontWeight: "900", color: "#0F172A", marginTop: 2 },
  eventTitleDone: { textDecorationLine: "line-through" },
  checkBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 3, borderColor: "#86B07A", alignItems: "center", justifyContent: "center" },
  checkBtnOn: { backgroundColor: "#10B981", borderColor: "#10B981" },
  checkText: { fontSize: 22, fontWeight: "900", color: "#10B981" },

  micBtn: {
    backgroundColor: "#1F2D1F",
    borderRadius: 999,
    paddingVertical: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  micRecording: { backgroundColor: "#DC2626" },
  micText: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
});
