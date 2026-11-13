import React from "react";
import { Tabs } from "expo-router";
import { View } from "react-native";
import { Feather } from "@expo/vector-icons";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

function TabIcon({
  name,
  focused,
  isPrimaryAction = false,
}: {
  name: FeatherIconName;
  focused: boolean;
  isPrimaryAction?: boolean;
}) {
  if (isPrimaryAction) {
    return (
      <View
        className={`items-center justify-center w-11 h-9 rounded-full ${
          focused ? "bg-[#C25E00]" : "bg-[#161514]"
        }`}
      >
        <Feather name={name} size={18} color="#FFFFFF" />
      </View>
    );
  }

  return (
    <View
      className={`items-center justify-center w-10 h-8 rounded-full ${
        focused ? "bg-[#EFECE4]" : "bg-transparent"
      }`}
    >
      <Feather name={name} size={19} color={focused ? "#161514" : "#8C877E"} />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#161514",
        tabBarInactiveTintColor: "#8C877E",
        tabBarStyle: {
          height: 72,
          paddingTop: 8,
          paddingBottom: 10,
          backgroundColor: "#FFFFFF",
          borderTopWidth: 1,
          borderTopColor: "#E6E3DC",
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
          letterSpacing: -0.2,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "라이프 피드",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="home" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "문화 탐색",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="compass" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="post"
        options={{
          title: "일상 기록",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="plus" focused={focused} isPrimaryAction />
          ),
        }}
      />
      <Tabs.Screen
        name="study"
        options={{
          title: "스터디",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="book-open" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "프로필",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="user" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
