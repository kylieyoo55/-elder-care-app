import React from "react";
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

export type GradientColors = readonly [string, string, ...string[]];

interface Card3DProps {
  colors: GradientColors;
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  radius?: number;
}

/** 부드러운 그림자 + 상단 하이라이트로 입체감을 주는 유리/3D 스타일 카드 */
export function Card3D({
  colors,
  borderColor = "rgba(255,255,255,0.85)",
  style,
  children,
  onPress,
  onPressIn,
  onPressOut,
  radius = 30,
}: Card3DProps) {
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={({ pressed }) => [
        styles.shadow,
        { borderRadius: radius },
        style,
        pressed && styles.pressed,
      ]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[styles.fill, { borderRadius: radius, borderColor }]}
      >
        <View pointerEvents="none" style={[styles.gloss, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} />
        {children}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shadow: {
    shadowColor: "#1F3A1C",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  fill: {
    flex: 1,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    padding: 8,
  },
  gloss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "45%",
    backgroundColor: "rgba(255,255,255,0.28)",
  },
});
