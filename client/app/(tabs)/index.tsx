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
import { Feather } from "@expo/vector-icons";
import {
  createBookmarkScrap,
  fetchBookmarks,
  fetchDailyPrompt,
  fetchPostsFeed,
  fetchUserProfile,
} from "../../lib/api";
import { FeedPost } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

const LIFE_RHYTHM_BANNERS: {
  key: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  icon: FeatherIconName;
}[] = [
  {
    key: "all",
    shortLabel: "전체 시간대",
    title: "지구촌 지금 이 순간",
    subtitle: "8:2 스마트 믹스로 만나는 실시간 라이프 & 문화",
    icon: "globe",
  },
  {
    key: "morning",
    shortLabel: "아침 루틴",
    title: "아침 루틴 (Morning Rhythm)",
    subtitle: "도쿄의 산책길부터 스톡홀름의 모닝 피카까지",
    icon: "sunrise",
  },
  {
    key: "lunch",
    shortLabel: "오늘의 식탁",
    title: "오늘의 식탁 (Table & Sobremesa)",
    subtitle: "식탁 위에서 피어나는 현지의 대화와 식문화",
    icon: "coffee",
  },
  {
    key: "evening",
    shortLabel: "창문 밖",
    title: "창문 밖 & 퇴근길 (Window & Street)",
    subtitle: "노을빛 거리와 퇴근길 포장마차의 따뜻한 온기",
    icon: "sunset",
  },
  {
    key: "night",
    shortLabel: "밤의 기록",
    title: "밤의 기록 (Night Reflection)",
    subtitle: "하루의 끝에서 마음을 다정하게 안아주는 표현들",
    icon: "moon",
  },
];

const REGION_FILTER_CHIPS = [
  { id: "target-lang", label: "내 학습 언어 (ES)", region: "all", language: "es" },
  { id: "all", label: "지구 전체", region: "all", language: "all" },
  { id: "east-asia", label: "동아시아", region: "east-asia", language: "all" },
  {
    id: "latin-america",
    label: "라틴아메리카",
    region: "latin-america",
    language: "all",
  },
  { id: "nordic", label: "북유럽", region: "nordic", language: "all" },
  {
    id: "mediterranean",
    label: "지중해",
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

  const targetLanguage = (
    profileData?.user?.target_language || "es"
  ).toLowerCase();
  const streakCount = profileData?.user?.streak_count ?? 7;
  const bookmarksCount = bookmarksData?.count ?? 4;

  const filterChips = REGION_FILTER_CHIPS.map((chip) =>
    chip.id === "target-lang"
      ? {
          ...chip,
          label: `내 학습 언어 (${targetLanguage.toUpperCase()})`,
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
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Toast Notification for Word Scrap */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center">
          <View className="w-full max-w-[680px] bg-[#161514] px-4 py-3 rounded-2xl flex-row items-center justify-between shadow-lg">
            <View className="flex-row items-center flex-1 mr-3">
              <Feather name="check-circle" size={16} color="#F5C26B" />
              <Text className="text-white text-[13px] font-bold ml-2 flex-1">
                {toastMessage}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setToastMessage(null);
                router.push("/(tabs)/study");
              }}
              className="min-h-[44px] bg-[#F5C26B] px-3.5 rounded-xl flex-row items-center justify-center"
            >
              <Text className="text-[#161514] text-xs font-extrabold mr-1">
                퀴즈 풀기
              </Text>
              <Feather name="arrow-right" size={13} color="#161514" />
            </Pressable>
          </View>
        </View>
      )}

      {/* Editorial Sticky Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-12 pb-3.5 px-4 flex-row items-center justify-between">
          <View className="flex-1 mr-3">
            <View className="flex-row items-center">
              <Text className="text-[26px] font-black text-[#161514] tracking-tighter">
                Lensi
              </Text>
              <View className="ml-2.5 px-2.5 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC]">
                <Text className="text-xs font-bold text-[#6E6A63] tracking-wide">
                  8:2 CURATED
                </Text>
              </View>
            </View>
            <Text className="text-[13px] text-[#6E6A63] mt-0.5 mwg-balance">
              교과서 대신 전 세계 사람들의 오늘을 읽다
            </Text>
          </View>

          <Pressable
            onPress={() => router.push("/(tabs)/study")}
            className="min-h-[44px] bg-[#FAF8F4] border border-[#E6E3DC] px-3.5 rounded-2xl flex-row items-center justify-center"
          >
            <Feather name="zap" size={14} color="#C25E00" />
            <Text className="text-xs font-extrabold text-[#161514] ml-1.5">
              {streakCount}일
            </Text>
            <Text className="text-xs text-[#C8C3B8] mx-1.5">·</Text>
            <Feather name="bookmark" size={13} color="#161514" />
            <Text className="text-xs font-bold text-[#6E6A63] ml-1">
              단어장 {bookmarksCount}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {/* Time-of-Day Life Rhythm Editorial Card */}
          <View className="p-5 rounded-[24px] bg-[#161514]">
            <View className="flex-row items-center justify-between mb-2 flex-wrap gap-2">
              <Text className="text-xs font-bold text-[#F5C26B] uppercase tracking-widest">
                LIFE RHYTHM
              </Text>
              <Text className="text-xs font-medium text-[#A39E93]">
                {data?.smart_mix_meta
                  ? `맞춤 80% (${data.smart_mix_meta.targeted_count}) · 글로벌 픽 20% (${data.smart_mix_meta.global_golden_count})`
                  : "8:2 스마트 믹스 활성"}
              </Text>
            </View>
            <View className="flex-row items-center mt-0.5">
              <Feather name={activeBanner.icon} size={19} color="#F5C26B" />
              <Text className="text-white text-[18px] font-bold ml-2 tracking-tight">
                {activeBanner.title}
              </Text>
            </View>
            <Text className="text-[#C8C3B8] text-[14px] mt-1.5 leading-5">
              {activeBanner.subtitle}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mt-4"
            >
              {LIFE_RHYTHM_BANNERS.map((banner) => {
                const isSelected = selectedAnchor === banner.key;
                return (
                  <Pressable
                    key={banner.key}
                    onPress={() => setSelectedAnchor(banner.key)}
                    className={`min-h-[44px] mr-2 px-3.5 rounded-full flex-row items-center justify-center ${
                      isSelected ? "bg-[#F5C26B]" : "bg-[#262422]"
                    }`}
                  >
                    <Feather
                      name={banner.icon}
                      size={13}
                      color={isSelected ? "#161514" : "#C8C3B8"}
                    />
                    <Text
                      className={`text-[13px] font-bold ml-1.5 ${
                        isSelected ? "text-[#161514]" : "text-[#E6E3DC]"
                      }`}
                    >
                      {banner.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Daily Global Prompt (BeReal-style shared topic challenge) */}
          {dailyPrompt && (
            <View className="mt-3.5 p-5 rounded-[24px] bg-white border border-[#E6E3DC]">
              <View className="flex-row items-center justify-between mb-2 flex-wrap gap-2">
                <View className="px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center">
                  <Feather name="globe" size={12} color="#C25E00" />
                  <Text className="text-xs font-extrabold text-[#C25E00] ml-1.5 tracking-wide uppercase">
                    오늘의 글로벌 동시 챌린지
                  </Text>
                </View>
                <Text className="text-xs font-bold text-[#6E6A63]">
                  {dailyPrompt.participants.toLocaleString()}명 참여 · +
                  {dailyPrompt.reward_points}P
                </Text>
              </View>

              <Text className="text-[17px] font-bold text-[#161514] mt-1 leading-6 mwg-balance">
                “{dailyPrompt.title}”
              </Text>
              <Text className="text-[15px] text-[#6E6A63] mt-1.5 leading-6 mwg-pretty">
                {dailyPrompt.prompt_question}
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mt-3.5"
              >
                {Object.entries(dailyPrompt.keywords_by_lang).map(
                  ([lang, phrase]) => (
                    <View
                      key={lang}
                      className="mr-2 px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC]"
                    >
                      <Text className="text-[13px] font-semibold text-[#161514]">
                        <Text className="text-[#C25E00] font-extrabold uppercase">
                          {lang}{" "}
                        </Text>
                        · {phrase}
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
                className="mt-4 min-h-[48px] bg-[#161514] px-4 rounded-2xl flex-row items-center justify-center"
              >
                <Feather name="camera" size={15} color="#F5C26B" />
                <Text className="text-white text-[14px] font-bold ml-2 mr-1.5">
                  이 주제로 내 일상 기록하고 +{dailyPrompt.reward_points}P 받기
                </Text>
                <Feather name="arrow-right" size={14} color="#F5C26B" />
              </Pressable>
            </View>
          )}

          {/* Horizontal Region / Language Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="py-4"
          >
            {filterChips.map((chip) => {
              const active = selectedChipId === chip.id;
              return (
                <Pressable
                  key={chip.id}
                  onPress={() => setSelectedChipId(chip.id)}
                  className={`min-h-[44px] mr-2 px-4 rounded-full border items-center justify-center ${
                    active
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-white border-[#E6E3DC]"
                  }`}
                >
                  <Text
                    className={`text-[13px] font-bold ${
                      active ? "text-white" : "text-[#6E6A63]"
                    }`}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Editorial Search Bar */}
          <View className="mb-5">
            <View className="min-h-[48px] flex-row items-center bg-white border border-[#E6E3DC] rounded-2xl px-4">
              <Feather name="search" size={16} color="#8C877E" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="단어, 도시(Seoul, Madrid), #문화태그 검색..."
                placeholderTextColor="#8C877E"
                className="flex-1 text-[15px] text-[#161514] ml-2.5 py-2"
              />
              {searchQuery.length > 0 && (
                <Pressable
                  onPress={() => setSearchQuery("")}
                  className="min-h-[44px] px-2 items-center justify-center"
                >
                  <Feather name="x" size={16} color="#6E6A63" />
                </Pressable>
              )}
            </View>
          </View>

          {/* Photo Cards Feed */}
          <View>
            {isLoading ? (
              <View className="py-16 items-center">
                <ActivityIndicator size="large" color="#C25E00" />
                <Text className="text-[15px] text-[#6E6A63] mt-3">
                  전 세계 라이프 카드를 8:2 스마트 믹스로 불러오는 중...
                </Text>
              </View>
            ) : filteredPosts.length > 0 ? (
              filteredPosts.map((post, idx) => (
                <PhotoCard
                  key={post.id}
                  post={post}
                  onScrapWord={handleOpenScrapSheet}
                  isBelowFold={idx >= 2}
                />
              ))
            ) : (
              <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
                <Text className="text-[16px] font-bold text-[#161514]">
                  해당 필터의 포스트가 아직 없어요
                </Text>
                <Pressable
                  onPress={() => {
                    setSelectedChipId("all");
                    setSelectedAnchor("all");
                    setSearchQuery("");
                    refetch();
                  }}
                  className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#161514] items-center justify-center"
                >
                  <Text className="text-white text-[13px] font-bold">
                    지구 전체 피드 보기
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Instant Word Scrap Bottom Sheet Modal */}
      <Modal
        visible={scrapModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setScrapModalVisible(false)}
      >
        <View className="flex-1 bg-black/55 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-white w-full max-w-[540px] rounded-t-[28px] sm:rounded-[28px] p-6 border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-4">
              <View className="flex-row items-center">
                <Feather name="bookmark" size={18} color="#C25E00" />
                <Text className="text-[17px] font-extrabold text-[#161514] ml-2">
                  내 스터디로 단어 스크랩
                </Text>
              </View>
              <Pressable
                onPress={() => setScrapModalVisible(false)}
                className="min-h-[44px] px-3 flex-row items-center justify-center rounded-full bg-[#F6F4EF]"
              >
                <Feather name="x" size={16} color="#6E6A63" />
              </Pressable>
            </View>

            {scrapTarget && (
              <>
                <View className="p-4 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] mb-4">
                  <Text className="text-xs text-[#C25E00] font-bold uppercase tracking-wider">
                    선택한 단어 · {scrapTarget.post.city_name}
                  </Text>
                  <Text className="text-[22px] font-black text-[#161514] mt-1">
                    {scrapTarget.word}
                  </Text>
                  <Text className="text-[15px] text-[#6E6A63] mt-2 leading-6">
                    “{scrapTarget.sentence}”
                  </Text>
                </View>

                <Text className="text-[13px] font-bold text-[#161514] mb-1.5">
                  기억할 문화적 맥락 & 의미 메모
                </Text>
                <TextInput
                  value={customMeaning}
                  onChangeText={setCustomMeaning}
                  multiline
                  placeholderTextColor="#8C877E"
                  className="bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl p-3.5 text-[15px] text-[#161514] min-h-[84px] mb-5 leading-6"
                />

                <Pressable
                  onPress={handleConfirmScrap}
                  disabled={scrapMutation.isPending}
                  className="min-h-[48px] bg-[#161514] rounded-2xl items-center justify-center flex-row"
                >
                  <Feather name="check" size={16} color="#F5C26B" />
                  <Text className="text-white font-bold text-[15px] ml-2">
                    {scrapMutation.isPending
                      ? "스크랩 저장 중..."
                      : "스크랩하고 3분 복습 퀴즈에 추가하기"}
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
