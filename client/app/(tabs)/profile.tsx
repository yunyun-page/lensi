import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { fetchUserProfile } from "../../lib/api";

export default function ProfileImpactScreen() {
  const [activeTab, setActiveTab] = useState<"gallery" | "buddies">("gallery");
  const [connectedBuddies, setConnectedBuddies] = useState<string[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ["userProfile"],
    queryFn: fetchUserProfile,
  });

  const toggleBuddyConnect = (buddyId: string) => {
    setConnectedBuddies((prev) =>
      prev.includes(buddyId)
        ? prev.filter((id) => id !== buddyId)
        : [...prev, buddyId]
    );
  };

  if (isLoading || !data) {
    return (
      <View className="flex-1 bg-[#FAF7F2] items-center justify-center">
        <ActivityIndicator size="large" color="#D97706" />
        <Text className="text-xs text-stone-500 mt-3">
          선한 영향력 리포트를 불러오는 중...
        </Text>
      </View>
    );
  }

  const { user, impact_report, my_posts, buddy_matching_ready, life_buddies } =
    data;

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Top Header */}
      <View className="pt-12 pb-3.5 px-4 bg-white border-b border-stone-200 flex-row items-center justify-between">
        <View className="flex-row items-center">
          <Image
            source={{
              uri:
                user.avatar_url ||
                "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
            }}
            className="w-12 h-12 rounded-full bg-stone-200 mr-3"
          />
          <View>
            <Text className="text-base font-black text-stone-900">
              @{user.username || "lensi_user"}
            </Text>
            <Text className="text-xs text-stone-500 mt-0.5">
              모국어 {(user.native_language || "ko").toUpperCase()} → 학습 언어{" "}
              {(user.target_language || "es").toUpperCase()} · 📍 Seoul, Korea
            </Text>
          </View>
        </View>

        <View className="items-end">
          <View className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300">
            <Text className="text-xs font-black text-amber-900">
              🔥 {user.streak_count}일 스트릭
            </Text>
          </View>
          <Text className="text-[11px] font-bold text-stone-600 mt-1">
            ✨ {user.cultural_points} Cultural P
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 38 }}
      >
        {/* Positive Impact Dashboard */}
        <View className="p-5 rounded-3xl bg-stone-900 mb-4 shadow-sm">
          <View className="flex-row items-center justify-between mb-1.5">
            <Text className="text-amber-300 text-xs font-extrabold uppercase">
              선한 영향력 리포트 (Impact Dashboard)
            </Text>
            <View className="px-2.5 py-0.5 rounded-full bg-amber-400">
              <Text className="text-[10px] font-black text-stone-950">
                Cultural Ambassador
              </Text>
            </View>
          </View>

          <Text className="text-white text-lg font-black leading-6 mt-1">
            “내 설명으로 해외 유저 {impact_report.learners_helped_count}명이
            단어를 배웠어요!”
          </Text>
          <Text className="text-stone-300 text-xs mt-1">
            내가 남긴 황금 카드와 다정한 문화 각주가 전 세계 학습자들의 단어장에
            살아 숨 쉬고 있어요.
          </Text>

          <View className="flex-row justify-between mt-4 pt-3.5 border-t border-stone-700">
            <View className="items-center flex-1">
              <Text className="text-amber-300 text-xl font-black">
                🌟 {impact_report.golden_cards_count}
              </Text>
              <Text className="text-stone-400 text-[11px] mt-0.5">
                황금 카드 보유
              </Text>
            </View>
            <View className="items-center flex-1 border-x border-stone-700">
              <Text className="text-white text-xl font-black">
                📌 {impact_report.total_bookmarks_received}
              </Text>
              <Text className="text-stone-400 text-[11px] mt-0.5">
                해외 유저 단어 스크랩
              </Text>
            </View>
            <View className="items-center flex-1">
              <Text className="text-emerald-300 text-xl font-black">
                👏 {impact_report.total_thanks_received}
              </Text>
              <Text className="text-stone-400 text-[11px] mt-0.5">
                고마워요 스탬프
              </Text>
            </View>
          </View>
        </View>

        {/* Sub-Tabs: Photo Card Gallery vs 7-Day Streak Life Buddy Matching */}
        <View className="flex-row bg-stone-200 p-1 rounded-2xl mb-4">
          <Pressable
            onPress={() => setActiveTab("gallery")}
            className={`flex-1 py-2.5 rounded-xl items-center ${
              activeTab === "gallery" ? "bg-white" : "bg-transparent"
            }`}
          >
            <Text
              className={`text-xs font-extrabold ${
                activeTab === "gallery" ? "text-stone-900" : "text-stone-600"
              }`}
            >
              🖼️ 내 포토 카드 갤러리
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab("buddies")}
            className={`flex-1 py-2.5 rounded-xl items-center ${
              activeTab === "buddies" ? "bg-white" : "bg-transparent"
            }`}
          >
            <Text
              className={`text-xs font-extrabold ${
                activeTab === "buddies" ? "text-amber-800" : "text-stone-600"
              }`}
            >
              🤝 취향 라이프 버디 매칭 {buddy_matching_ready ? "🔓" : "🔒"}
            </Text>
          </Pressable>
        </View>

        {activeTab === "gallery" ? (
          <View>
            {my_posts.map((post) => (
              <View
                key={post.id}
                className="mb-3.5 rounded-3xl overflow-hidden bg-white border-2 border-amber-300"
              >
                <Image
                  source={{ uri: post.image_url }}
                  className="w-full h-44 bg-stone-200"
                  resizeMode="cover"
                />
                <View className="p-4">
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-sm font-black text-stone-900">
                      {post.key_word}
                    </Text>
                    <View className="px-2.5 py-0.5 rounded-full bg-amber-100">
                      <Text className="text-[11px] font-extrabold text-amber-800">
                        🌟 황금 카드 · {post.completeness_score}%
                      </Text>
                    </View>
                  </View>
                  <Text className="text-xs text-stone-700 leading-5">
                    {post.caption}
                  </Text>
                  <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-stone-100">
                    <Text className="text-[11px] text-stone-500">
                      📍 {post.city_name}
                    </Text>
                    <Text className="text-[11px] font-bold text-amber-800">
                      📌 스크랩 {post.bookmark_count} · 👏 고마워요{" "}
                      {post.thanks_stamp_count}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : (
          /* 7-Day Streak Taste-Based Life Buddy Matching */
          <View>
            <View className="p-4 rounded-2xl bg-amber-50 border border-amber-200 mb-3">
              <Text className="text-xs font-extrabold text-amber-950">
                🔓 7일 연속 학습 스트릭 달성 혜택 활성화됨!
              </Text>
              <Text className="text-xs text-stone-700 mt-1 leading-5">
                외모나 프로필 스펙 대신, 내가 자주 올리는 일상 시간대와 문화
                태그 취향이 90% 이상 일치하는 글로벌 라이프 버디를 매칭해드려요.
              </Text>
            </View>

            {life_buddies.map((buddy) => {
              const isConnected = connectedBuddies.includes(buddy.id);
              return (
                <View
                  key={buddy.id}
                  className="mb-3 p-4 rounded-3xl bg-white border border-stone-200"
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center">
                      <Image
                        source={{ uri: buddy.avatar_url }}
                        className="w-11 h-11 rounded-full bg-stone-200 mr-3"
                      />
                      <View>
                        <Text className="text-sm font-black text-stone-900">
                          @{buddy.username}
                        </Text>
                        <Text className="text-xs text-stone-500">
                          📍 {buddy.city} ·{" "}
                          {buddy.native_language.toUpperCase()} ↔{" "}
                          {buddy.target_language.toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    <View className="px-3 py-1 rounded-full bg-emerald-100">
                      <Text className="text-xs font-black text-emerald-900">
                        취향 일치 {buddy.match_score}%
                      </Text>
                    </View>
                  </View>

                  <Text className="text-xs text-stone-700 mb-2">
                    “{buddy.status_message}”
                  </Text>

                  <View className="flex-row flex-wrap mb-3">
                    {buddy.shared_tags.map((tag) => (
                      <View
                        key={tag}
                        className="mr-1.5 mb-1 px-2.5 py-0.5 rounded-full bg-stone-100"
                      >
                        <Text className="text-[11px] font-semibold text-stone-600">
                          {tag}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View className="flex-row items-center justify-between pt-2.5 border-t border-stone-100">
                    <Text className="text-[11px] font-bold text-amber-800">
                      최근 공유 단어: {buddy.recent_word}
                    </Text>
                    <Pressable
                      onPress={() => toggleBuddyConnect(buddy.id)}
                      className={`px-3.5 py-2 rounded-xl ${
                        isConnected ? "bg-emerald-700" : "bg-stone-900"
                      }`}
                    >
                      <Text className="text-white text-xs font-extrabold">
                        {isConnected
                          ? "✅ 라이프 버디 연결됨"
                          : "👋 일상 스냅 교환 신청"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
