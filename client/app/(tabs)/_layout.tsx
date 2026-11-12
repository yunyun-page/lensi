import React from "react";
import { Tabs } from "expo-router";
import { Text, View } from "react-native";

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <View
      className={`items-center justify-center w-9 h-9 rounded-2xl ${
        focused ? "bg-amber-100" : "bg-transparent"
      }`}
    >
      <Text className="text-lg">{emoji}</Text>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#B45309",
        tabBarInactiveTintColor: "#78716C",
        tabBarStyle: {
          height: 68,
          paddingTop: 6,
          paddingBottom: 8,
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E7E5E4",
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "라이프 피드",
          tabBarIcon: ({ focused }) => (
            <TabIcon emoji="🏠" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "지구본 탐색",
          tabBarIcon: ({ focused }) => (
            <TabIcon emoji="🌍" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="post"
        options={{
          title: "포스팅",
          tabBarIcon: ({ focused }) => (
            <TabIcon emoji="📸" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="study"
        options={{
          title: "나의 스터디",
          tabBarIcon: ({ focused }) => (
            <TabIcon emoji="🔥" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "프로필·임팩트",
          tabBarIcon: ({ focused }) => (
            <TabIcon emoji="🌟" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
