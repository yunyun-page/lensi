import React from "react";
import { Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { fetchUserMatches, useActiveUserId } from "../../lib/lensiMvpApi";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];
type CustomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const VISIBLE_TABS: {
  name: string;
  label: string;
  icon: FeatherIconName;
}[] = [
  { name: "index", label: "오늘", icon: "layers" },
  { name: "post", label: "올리기", icon: "plus-circle" },
  { name: "explore", label: "연결", icon: "message-circle" },
  { name: "profile", label: "설정", icon: "sliders" },
];

function FloatingTabBar({ state, navigation }: CustomTabBarProps) {
  const activeUserId = useActiveUserId();
  const { data: matches = [] } = useQuery({
    queryKey: ["userMatches", activeUserId],
    queryFn: () => fetchUserMatches(activeUserId),
  });

  const activeRouteName = state.routes[state.index]?.name;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: 16,
        alignItems: "center",
        zIndex: 40,
      }}
    >
      <View className="w-full max-w-[440px] rounded-full p-1.5 flex-row items-center justify-between glass-nav-dock bg-[#121216]/80 border border-white/20">
        {VISIBLE_TABS.map((tab) => {
          const focused = activeRouteName === tab.name;
          const showDot = tab.name === "explore" && matches.length > 0;

          return (
            <Pressable
              key={tab.name}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              onPress={() => {
                const routeIndex = state.routes.findIndex(
                  (r) => r.name === tab.name
                );
                if (routeIndex >= 0) {
                  navigation.navigate(tab.name);
                }
              }}
              className={`flex-1 min-h-[54px] py-2 px-3 rounded-full items-center justify-center ${
                focused
                  ? "glass-pill bg-white/15 border border-white/25"
                  : "bg-transparent"
              }`}
            >
              <View className="relative items-center justify-center">
                <Feather
                  name={tab.icon}
                  size={20}
                  color={focused ? "#FFFFFF" : "#A1A1AA"}
                />
                {showDot && (
                  <View
                    style={{ position: "absolute", top: -2, right: -6 }}
                    className="w-2.5 h-2.5 rounded-full bg-[#FF3B5C] border border-[#121216]"
                  />
                )}
              </View>
              <Text
                className={`text-xs mt-1 ${
                  focused
                    ? "font-extrabold text-white"
                    : "font-semibold text-[#A1A1AA]"
                }`}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "오늘" }} />
      <Tabs.Screen name="post" options={{ title: "올리기" }} />
      <Tabs.Screen name="explore" options={{ title: "연결" }} />
      <Tabs.Screen name="profile" options={{ title: "설정" }} />
      {/* Legacy study route hidden */}
      <Tabs.Screen name="study" options={{ href: null }} />
    </Tabs>
  );
}
