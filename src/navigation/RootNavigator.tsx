import React from "react";
import { HomeScreen } from "../screens/HomeScreen";

// 어르신용 앱은 메인 화면 1장에서 모든 것이 끝나도록 단일 화면으로 구성합니다.
export function RootNavigator() {
  return <HomeScreen />;
}
