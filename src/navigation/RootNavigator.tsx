import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { RootTabParamList } from "../types";
import { HomeScreen } from "../screens/HomeScreen";
import { ScheduleScreen } from "../screens/ScheduleScreen";
import { AlbumScreen } from "../screens/AlbumScreen";
import { EmergencyScreen } from "../screens/EmergencyScreen";
import { SettingsScreen } from "../screens/SettingsScreen";

const Tab = createBottomTabNavigator<RootTabParamList>();

export function RootNavigator() {
  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerTitleStyle: { fontSize: 22, fontWeight: "700" },
          tabBarLabelStyle: { fontSize: 13, fontWeight: "600" },
          tabBarStyle: { height: 68, paddingBottom: 8 },
        }}
      >
        <Tab.Screen name="Home" component={HomeScreen} options={{ title: "홈" }} />
        <Tab.Screen name="Schedule" component={ScheduleScreen} options={{ title: "일정" }} />
        <Tab.Screen name="Album" component={AlbumScreen} options={{ title: "앨범" }} />
        <Tab.Screen name="Emergency" component={EmergencyScreen} options={{ title: "긴급" }} />
        <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: "설정" }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
