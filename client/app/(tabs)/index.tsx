import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  TextInput,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  createBookmarkScrap,
  fetchBookmarks,
  fetchDailyPrompt,
  fetchPostsFeed,
  fetchUserProfile,
} from "../../lib/api";
import { FeedPost } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

const LIFE_RHYTHM_BANNERS = [
  {
    key: "all",
    title: "지구촌 지금 이 순간",
    subtitle: "8:2 스마트 믹스로 만나는 실시간 라이프 & 문화",
    emoji: "🌏",
  },
  {
    key: "morning",
    title: "아침 루틴 (Morning Rhythm)",
    subtitle: "도쿄의 산책길부터 스톡홀름의 모닝 피카까지",
    emoji: "☀️",
  },
  {
    key: "lunch",
    title: "오늘의 식탁 (Table & Sobremesa)",
    subtitle: "식탁 위에서 피어나는 현지의 대화와 식문화",
    emoji: "🥘",
  },
  {
    key: "evening",
    title: "창문 밖 & 퇴근길 (Window & Street)",
    subtitle: "노을빛 거리와 퇴근길 포장마차의 따뜻한 온기",
    emoji: "🌆",
  },
  {
    key: "night",
    title: "밤의 기록 (Night Reflection)",
    subtitle: "하루의 끝에서 마음을 다정하게 안아주는 표현들",
    emoji: "🌙",
  },
];

const REGION_FILTER_CHIPS = [
  { id: "target-lang", label: "🎯 내 학습 언어 (ES)", region: "all", language: "es" },
  { id: "all", label: "🌍 지구 전체", region: "all", language: "all" },
  { id: "east-asia", label: "🏮 동아시아", region: "east-asia", language: "all" },
  {
    id: "latin-america",
    label: "🌵 라틴아메리카",
    region: "latin-america",
    language: "all",
  },
  { id: "nordic", label: "🌲 북유럽", region: "nordic", language: "all" },
  {
    id: "mediterranean",
    label: "🍋 지중해",
    region: "mediterranean",
    language: "all",
  },
];

export default function LifeFeedScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedAnchor, setSelectedAnchor] = useState<string>("all");
  const [selectedChipId, setSelectedChipId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Bottom sheet state for instant word scrap
  const [scrapModalVisible, setScrapModalVisible] = useState(false);
  const [scrapTarget, setScrapTarget] = useState<{
    word: string;
    sentence: string;
    post: FeedPost;
  } | null>(null);
  const [customMeaning, setCustomMeaning] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const { data: profileData } = useQuery({
    queryKey: ["userProfile"],
    queryFn: fetchUserProfile,
  });

  const { data: bookmarksData } = useQuery({
    queryKey: ["bookmarks"],
    queryFn: () => fetchBookmarks(),
  });

  const { data: dailyPrompt } = useQuery({
    queryKey: ["dailyPrompt"],
    queryFn: fetchDailyPrompt,
  });

  const targetLanguage = (profileData?.user?.target_language || "es").toLowerCase();
  const streakCount = profileData?.user?.streak_count ?? 7;
  const bookmarksCount = bookmarksData?.count ?? 4;

  const filterChips = REGION_FILTER_CHIPS.map((chip) =>
    chip.id === "target-lang"
      ? {
          ...chip,
          label: `🎯 내 학습 언어 (${targetLanguage.toUpperCase()})`,
          language: targetLanguage,
        }
      : chip
  );

  const activeChip =
    filterChips.find((c) => c.id === selectedChipId) || filterChips[1];

  const { data, isLoading, refetch } = useQuery({
    queryKey: [
      "postsFeed",
      activeChip.language,
      activeChip.region,
      selectedAnchor,
    ],
    queryFn: () =>
      fetchPostsFeed({
        language: activeChip.language,
        region: activeChip.region,
        anchor: selectedAnchor,
        mode: "smart_mix",
      }),
  });

  const scrapMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setScrapModalVisible(false);
      setToastMessage(res.message);
      queryClient.invalidateQueries({ queryKey: ["postsFeed"] });
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      setTimeout(() => setToastMessage(null), 3500);
    },
  });

  const filteredPosts = (data?.posts || []).filter((post) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      post.key_word.toLowerCase().includes(q) ||
      post.caption.toLowerCase().includes(q) ||
      post.city_name.toLowerCase().includes(q) ||
      (post.cultural_tip || "").toLowerCase().includes(q) ||
      post.culture_tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const handleOpenScrapSheet = (
    word: string,
    sentence: string,
    post: FeedPost
  ) => {
    Haptics.selectionAsync().catch(() => {});
    setScrapTarget({ word, sentence, post });
    setCustomMeaning(
      post.cultural_tip ||
        `${post.city_name} 현지 일상에서 자주 쓰이는 핵심 표현`
    );
    setScrapModalVisible(true);
  };

  const handleConfirmScrap = () => {
    if (!scrapTarget) return;
    scrapMutation.mutate({
      post_id: scrapTarget.post.id,
      saved_word: scrapTarget.word,
      saved_sentence: scrapTarget.sentence,
      contextual_meaning: customMeaning,
    });
  };

  const activeBanner =
    LIFE_RHYTHM_BANNERS.find((b) => b.key === selectedAnchor) ||
    LIFE_RHYTHM_BANNERS[0];

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Toast Notification for Word Scrap */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 bg-stone-900/95 px-4 py-3.5 rounded-2xl flex-row items-center justify-between shadow-lg">
          <Text className="text-white text-xs font-bold flex-1 mr-2">
            📌 {toastMessage}
          </Text>
          <Pressable
            onPress={() => {
              setToastMessage(null);
              router.push("/(tabs)/study");
            }}
            className="bg-amber-400 px-3 py-1.5 rounded-xl"
          >
            <Text className="text-stone-950 text-xs font-extrabold">
              퀴즈 풀기 →
            </Text>
          </Pressable>
        </View>
      )}

      {/* Top Lensi Header */}
      <View className="pt-12 pb-3 px-4 bg-white border-b border-stone-200 flex-row items-center justify-between">
        <View>
          <View className="flex-row items-center">
            <Text className="text-2xl font-black text-stone-900 tracking-tight">
              Lensi
            </Text>
            <View className="ml-2 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300">
              <Text className="text-[11px] font-extrabold text-amber-900">
                8:2 Smart Mix
              </Text>
            </View>
          </View>
          <Text className="text-xs text-stone-500 mt-0.5">
            교과서 대신 전 세계 사람들의 오늘을 읽다
          </Text>
        </View>

        <Pressable
          onPress={() => router.push("/(tabs)/study")}
          className="bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-2xl flex-row items-center"
        >
          <Text className="text-xs font-extrabold text-amber-900">
            🔥 {streakCount}일 스트릭 · 단어장 {bookmarksCount}개
          </Text>
        </Pressable>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 36 }}
      >
        {/* Time-of-Day Life Rhythm Banner Selector */}
        <View className="px-4 pt-4">
          <View className="p-4 rounded-3xl bg-stone-900">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-amber-300 text-xs font-extrabold uppercase">
                시간대별 라이프 리듬 배너
              </Text>
              <Text className="text-stone-400 text-[11px]">
                {data?.smart_mix_meta
                  ? `맞춤 80% (${data.smart_mix_meta.targeted_count}) + 글로벌 황금카드 20% (${data.smart_mix_meta.global_golden_count})`
                  : "8:2 스마트 믹스 활성"}
              </Text>
            </View>
            <Text className="text-white text-lg font-extrabold">
              {activeBanner.emoji} {activeBanner.title}
            </Text>
            <Text className="text-stone-300 text-xs mt-1">
              {activeBanner.subtitle}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mt-3"
            >
              {LIFE_RHYTHM_BANNERS.map((banner) => {
                const isSelected = selectedAnchor === banner.key;
                return (
                  <Pressable
                    key={banner.key}
                    onPress={() => setSelectedAnchor(banner.key)}
                    className={`mr-2 px-3 py-1.5 rounded-full ${
                      isSelected ? "bg-amber-400" : "bg-stone-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        isSelected ? "text-stone-950" : "text-stone-300"
                      }`}
                    >
                      {banner.emoji}{" "}
                      {banner.key === "all"
                        ? "전체 시간대"
                        : banner.key === "morning"
                        ? "아침 루틴"
                        : banner.key === "lunch"
                        ? "오늘의 식탁"
                        : banner.key === "evening"
                        ? "창문 밖"
                        : "밤의 기록"}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Daily Global Prompt (BeReal-style shared topic challenge) */}
          {dailyPrompt && (
            <View className="mt-3 p-4 rounded-3xl bg-amber-50 border-2 border-amber-300">
              <View className="flex-row items-center justify-between mb-1">
                <View className="px-2.5 py-0.5 rounded-full bg-amber-400">
                  <Text className="text-[10px] font-black text-stone-950">
                    🌍 오늘의 글로벌 동시 챌린지
                  </Text>
                </View>
                <Text className="text-[11px] font-bold text-amber-800">
                  👥 {dailyPrompt.participants.toLocaleString()}명 참여 · +{dailyPrompt.reward_points}P
                </Text>
              </View>

              <Text className="text-sm font-black text-stone-900 mt-1">
                “{dailyPrompt.title}”
              </Text>
              <Text className="text-xs text-stone-600 mt-0.5 leading-4">
                {dailyPrompt.prompt_question}
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mt-2.5"
              >
                {Object.entries(dailyPrompt.keywords_by_lang).map(
                  ([lang, phrase]) => (
                    <View
                      key={lang}
                      className="mr-1.5 px-2.5 py-1 rounded-xl bg-white border border-amber-200"
                    >
                      <Text className="text-[11px] font-bold text-stone-800">
                        <Text className="text-amber-700 uppercase">
                          [{lang}]{" "}
                        </Text>
                        {phrase}
                      </Text>
                    </View>
                  )
                )}
              </ScrollView>

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/(tabs)/post",
                    params: {
                      missionWord:
                        dailyPrompt.keywords_by_lang[targetLanguage] ||
                        dailyPrompt.keywords_by_lang.ko ||
                        dailyPrompt.title,
                      promptTitle: dailyPrompt.title,
                      suggestedTag: dailyPrompt.suggested_tag,
                      suggestedAnchor: dailyPrompt.anchor,
                    },
                  })
                }
                className="mt-3 bg-stone-900 py-2.5 px-4 rounded-2xl flex-row items-center justify-center"
              >
                <Text className="text-amber-300 text-xs font-black">
                  📸 이 주제로 내 일상 기록하고 +{dailyPrompt.reward_points}P 받기 →
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Horizontal Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="px-4 py-3.5"
        >
          {filterChips.map((chip) => {
            const active = selectedChipId === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setSelectedChipId(chip.id)}
                className={`mr-2 px-4 py-2 rounded-full border ${
                  active
                    ? "bg-stone-900 border-stone-900"
                    : "bg-white border-stone-200"
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    active ? "text-white" : "text-stone-700"
                  }`}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Real-time Keyword / City / Tag Search Bar */}
        <View className="px-4 mb-3">
          <View className="flex-row items-center bg-white border border-stone-200 rounded-2xl px-3.5 py-2">
            <Text className="text-xs mr-2">🔍</Text>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="단어, 도시(Seoul, Madrid), #문화태그 검색..."
              className="flex-1 text-xs text-stone-900"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery("")} className="pl-2">
                <Text className="text-xs font-bold text-stone-400">✕</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Photo Cards List */}
        <View className="px-4">
          {isLoading ? (
            <View className="py-16 items-center">
              <ActivityIndicator size="large" color="#D97706" />
              <Text className="text-xs text-stone-500 mt-3">
                전 세계 라이프 카드를 8:2 스마트 믹스로 불러오는 중...
              </Text>
            </View>
          ) : filteredPosts.length > 0 ? (
            filteredPosts.map((post) => (
              <PhotoCard
                key={post.id}
                post={post}
                onScrapWord={handleOpenScrapSheet}
              />
            ))
          ) : (
            <View className="p-8 rounded-3xl bg-white border border-stone-200 items-center">
              <Text className="text-base font-bold text-stone-800">
                해당 필터의 포스트가 아직 없어요
              </Text>
              <Pressable
                onPress={() => {
                  setSelectedChipId("all");
                  setSelectedAnchor("all");
                  setSearchQuery("");
                  refetch();
                }}
                className="mt-3 px-4 py-2 rounded-xl bg-amber-500"
              >
                <Text className="text-white text-xs font-bold">
                  지구 전체 피드 보기
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Instant Word Scrap Bottom Sheet Modal */}
      <Modal
        visible={scrapModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setScrapModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-3xl p-6">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-base font-extrabold text-stone-900">
                📌 내 스터디로 즉시 스크랩
              </Text>
              <Pressable onPress={() => setScrapModalVisible(false)}>
                <Text className="text-xs font-bold text-stone-400">닫기 ✕</Text>
              </Pressable>
            </View>

            {scrapTarget && (
              <>
                <View className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 mb-3">
                  <Text className="text-xs text-amber-800 font-bold">
                    선택한 단어 ({scrapTarget.post.city_name})
                  </Text>
                  <Text className="text-xl font-black text-stone-900 mt-0.5">
                    {scrapTarget.word}
                  </Text>
                  <Text className="text-xs text-stone-600 mt-1.5">
                    예문: “{scrapTarget.sentence}”
                  </Text>
                </View>

                <Text className="text-xs font-bold text-stone-700 mb-1.5">
                  기억할 문화적 맥락 & 의미 메모
                </Text>
                <TextInput
                  value={customMeaning}
                  onChangeText={setCustomMeaning}
                  multiline
                  className="bg-stone-50 border border-stone-200 rounded-2xl p-3 text-xs text-stone-800 mb-4"
                />

                <Pressable
                  onPress={handleConfirmScrap}
                  disabled={scrapMutation.isPending}
                  className="bg-amber-500 py-3.5 rounded-2xl items-center"
                >
                  <Text className="text-stone-950 font-extrabold text-sm">
                    {scrapMutation.isPending
                      ? "스크랩 저장 중..."
                      : "✨ 스크랩하고 3분 복습 퀴즈에 추가하기"}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
