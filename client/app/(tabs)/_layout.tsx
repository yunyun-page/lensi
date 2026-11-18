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
  { name: "post", label: "+ 올리기", icon: "plus" },
  { name: "profile", label: "연결 · 설정", icon: "message-circle" },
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
        bottom: 22,
        alignItems: "center",
        zIndex: 40,
      }}
    >
      <View
        style={{
          shadowColor: "#161514",
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.24,
          shadowRadius: 20,
          elevation: 10,
        }}
        className="w-full max-w-[400px] bg-[#161514]/95 border border-[#2C2A27] rounded-full px-2 py-2 flex-row items-center justify-between"
      >
        {VISIBLE_TABS.map((tab) => {
          const focused = activeRouteName === tab.name;
          const badgeText =
            tab.name === "post"
              ? "+10"
              : tab.name === "profile" && matches.length > 0
              ? String(matches.length)
              : null;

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
              className={`flex-1 min-h-[46px] mx-0.5 px-2.5 rounded-full flex-row items-center justify-center ${
                focused ? "bg-[#F5C26B]" : "bg-transparent"
              }`}
            >
              <View className="relative flex-row items-center">
                <Feather
                  name={tab.icon}
                  size={16}
                  color={focused ? "#161514" : "#E6E3DC"}
                />
                <Text
                  className={`text-xs font-extrabold ml-1.5 ${
                    focused ? "text-[#161514]" : "text-[#E6E3DC]"
                  }`}
                >
                  {tab.label}
                </Text>
                {badgeText && !focused && (
                  <View className="ml-1.5 px-1.5 py-0.5 rounded-full bg-[#C25E00]">
                    <Text className="text-[11px] font-black text-white">
                      {badgeText}
                    </Text>
                  </View>
                )}
              </View>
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
      <Tabs.Screen name="post" options={{ title: "+ 올리기" }} />
      <Tabs.Screen name="profile" options={{ title: "연결 · 설정" }} />
      {/* Legacy tabs hidden to enforce the PRD 3-tab navigation structure */}
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="study" options={{ href: null }} />
    </Tabs>
  );
}
