import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  TextInput,
  Animated,
  PanResponder,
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
  sendThanksStamp,
} from "../../lib/api";
import { FeedPost } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];
type InteractionMode = "swipe" | "click";
type CardAction = "like" | "pass" | "scrap";

interface DecisionRecord {
  post: FeedPost;
  action: CardAction;
}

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

  const [interactionMode, setInteractionMode] =
    useState<InteractionMode>("swipe");
  const [selectedAnchor, setSelectedAnchor] = useState<string>("all");
  const [selectedChipId, setSelectedChipId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showFilterDrawer, setShowFilterDrawer] = useState<boolean>(false);

  const [decisionHistory, setDecisionHistory] = useState<DecisionRecord[]>([]);
  const [affinityBoosts, setAffinityBoosts] = useState<Record<string, number>>(
    {}
  );
  const [activeStamp, setActiveStamp] = useState<CardAction | null>(null);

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
  const preferredRegions = profileData?.user?.preferred_regions || [];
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
      showToast(res.message);
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
    },
  });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.posts || []).filter((post) => {
      if (!q) return true;
      return (
        post.key_word.toLowerCase().includes(q) ||
        post.caption.toLowerCase().includes(q) ||
        post.city_name.toLowerCase().includes(q) ||
        (post.cultural_tip || "").toLowerCase().includes(q) ||
        post.culture_tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [data?.posts, searchQuery]);

  const remainingCards = useMemo(() => {
    const swipedIds = new Set(decisionHistory.map((d) => d.post.id));

    return filteredPosts
      .filter((post) => !swipedIds.has(post.id))
      .map((post) => {
        let score = 82;
        const reasonParts: string[] = [];

        if (post.language_code.toLowerCase() === targetLanguage) {
          score += 9;
          reasonParts.push(
            `내 학습 언어(${post.language_code.toUpperCase()}) 일치`
          );
        }

        if (preferredRegions.includes(post.region_code)) {
          score += 5;
          reasonParts.push("선호 권역 라이프스타일");
        }

        if (post.is_golden_card) {
          score += 4;
          reasonParts.push("문화 노트 골든카드");
        }

        const langBoost = affinityBoosts[`lang:${post.language_code}`] || 0;
        const regionBoost = affinityBoosts[`region:${post.region_code}`] || 0;
        score += langBoost + regionBoost;

        if (langBoost > 0 || regionBoost > 0) {
          reasonParts.push("최근 공명 취향 반영");
        }

        const clampedScore = Math.max(80, Math.min(99, score));
        const sourceLabel =
          post.smart_mix_source === "global_golden_20"
            ? "글로벌 20% 골든픽"
            : "맞춤 80% 타겟";

        const reason =
          reasonParts.length > 0
            ? `${reasonParts.join(" · ")} 기반 추천`
            : "8:2 스마트 믹스 실시간 추천";

        return {
          post,
          matchBadge: {
            score: clampedScore,
            reason,
            sourceLabel,
          },
        };
      })
      .sort((a, b) => b.matchBadge.score - a.matchBadge.score);
  }, [
    filteredPosts,
    decisionHistory,
    targetLanguage,
    preferredRegions,
    affinityBoosts,
  ]);

  const currentCard = remainingCards[0] || null;
  const nextCard = remainingCards[1] || null;

  // Pan & animation state for Tinder swipe / click fling
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const isAnimatingRef = useRef(false);
  const interactionModeRef = useRef<InteractionMode>(interactionMode);
  interactionModeRef.current = interactionMode;

  const commitCardAction = (action: CardAction, post: FeedPost) => {
    const langKey = `lang:${post.language_code}`;
    const regionKey = `region:${post.region_code}`;

    if (action === "like") {
      sendThanksStamp(post.id).catch(() => {});
      setAffinityBoosts((prev) => ({
        ...prev,
        [langKey]: (prev[langKey] || 0) + 8,
        [regionKey]: (prev[regionKey] || 0) + 8,
      }));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      showToast("문화 공명 완료! 비슷한 결의 카드를 우선 추천합니다.");
    } else if (action === "scrap") {
      createBookmarkScrap({
        post_id: post.id,
        saved_word: post.key_word,
        saved_sentence: post.caption,
        contextual_meaning:
          post.cultural_tip ||
          `${post.city_name} 현지 일상에서 자주 쓰이는 핵심 표현`,
      })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
          queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
          queryClient.invalidateQueries({ queryKey: ["userProfile"] });
        })
        .catch(() => {});
      setAffinityBoosts((prev) => ({
        ...prev,
        [langKey]: (prev[langKey] || 0) + 10,
        [regionKey]: (prev[regionKey] || 0) + 10,
      }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      showToast(`'${post.key_word}' 단어장에 즉시 스크랩했습니다!`);
    } else {
      setAffinityBoosts((prev) => ({
        ...prev,
        [langKey]: (prev[langKey] || 0) - 4,
        [regionKey]: (prev[regionKey] || 0) - 4,
      }));
      Haptics.selectionAsync().catch(() => {});
    }

    setDecisionHistory((prev) => [...prev, { post, action }]);
  };

  const triggerCardAction = (action: CardAction) => {
    if (!currentCard || isAnimatingRef.current) return;
    isAnimatingRef.current = true;
    const targetPost = currentCard.post;

    setActiveStamp(action);

    const toValue =
      action === "like"
        ? { x: 380, y: 20 }
        : action === "pass"
        ? { x: -380, y: 20 }
        : { x: 0, y: -320 };

    Animated.timing(pan, {
      toValue,
      duration: 210,
      useNativeDriver: false,
    }).start(() => {
      commitCardAction(action, targetPost);
      pan.setValue({ x: 0, y: 0 });
      setActiveStamp(null);
      isAnimatingRef.current = false;
    });
  };

  const triggerCardActionRef = useRef(triggerCardAction);
  triggerCardActionRef.current = triggerCardAction;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (interactionModeRef.current !== "swipe" || isAnimatingRef.current) {
          return false;
        }
        const horizontalSwipe =
          Math.abs(gestureState.dx) > 12 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy);
        const upwardSwipe =
          gestureState.dy < -16 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
        return horizontalSwipe || upwardSwipe;
      },
      onPanResponderMove: (_, gestureState) => {
        pan.setValue({ x: gestureState.dx, y: gestureState.dy });
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 95) {
          triggerCardActionRef.current("like");
        } else if (gestureState.dx < -95) {
          triggerCardActionRef.current("pass");
        } else if (
          gestureState.dy < -85 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx)
        ) {
          triggerCardActionRef.current("scrap");
        } else {
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            useNativeDriver: false,
            friction: 6,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(pan, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
          friction: 6,
        }).start();
      },
    })
  ).current;

  const handleRewind = () => {
    if (decisionHistory.length === 0 || isAnimatingRef.current) return;
    const last = decisionHistory[decisionHistory.length - 1];
    const delta =
      last.action === "like" ? 8 : last.action === "scrap" ? 10 : -4;
    const langKey = `lang:${last.post.language_code}`;
    const regionKey = `region:${last.post.region_code}`;

    setAffinityBoosts((prev) => ({
      ...prev,
      [langKey]: (prev[langKey] || 0) - delta,
      [regionKey]: (prev[regionKey] || 0) - delta,
    }));
    setDecisionHistory((prev) => prev.slice(0, -1));
    pan.setValue({ x: 0, y: 0 });
    Haptics.selectionAsync().catch(() => {});
    showToast("이전 카드를 덱으로 되돌렸습니다.");
  };

  const handleResetDeck = () => {
    setDecisionHistory([]);
    pan.setValue({ x: 0, y: 0 });
    Haptics.selectionAsync().catch(() => {});
  };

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

  const cardRotate = pan.x.interpolate({
    inputRange: [-260, 0, 260],
    outputRange: ["-9deg", "0deg", "9deg"],
    extrapolate: "clamp",
  });

  const likeStampOpacity = pan.x.interpolate({
    inputRange: [0, 35, 110],
    outputRange: [0, 0, 1],
    extrapolate: "clamp",
  });

  const passStampOpacity = pan.x.interpolate({
    inputRange: [-110, -35, 0],
    outputRange: [1, 0, 0],
    extrapolate: "clamp",
  });

  const scrapStampOpacity = pan.y.interpolate({
    inputRange: [-100, -30, 0],
    outputRange: [1, 0, 0],
    extrapolate: "clamp",
  });

  const activeBanner =
    LIFE_RHYTHM_BANNERS.find((b) => b.key === selectedAnchor) ||
    LIFE_RHYTHM_BANNERS[0];

  const statsSummary = useMemo(() => {
    return decisionHistory.reduce(
      (acc, cur) => {
        acc[cur.action] += 1;
        return acc;
      },
      { like: 0, scrap: 0, pass: 0 }
    );
  }, [decisionHistory]);

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Toast Notification */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center pointer-events-box-none">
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
        <View className="w-full max-w-[680px] self-center pt-11 pb-3.5 px-4 flex-row items-center justify-between flex-wrap gap-2">
          <View className="flex-1 mr-2 min-w-[200px]">
            <View className="flex-row items-center">
              <Text className="text-[25px] font-black text-[#161514] tracking-tighter">
                Lensi
              </Text>
              <View className="ml-2 px-2.5 py-1 rounded-full bg-[#161514]">
                <Text className="text-xs font-extrabold text-[#F5C26B] tracking-wide">
                  AI MATCH DECK
                </Text>
              </View>
            </View>
            <Text className="text-[13px] text-[#6E6A63] mt-0.5 mwg-balance">
              알고리즘이 고른 단 하나의 일상 카드
            </Text>
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => router.push("/(tabs)/study")}
              className="min-h-[44px] bg-[#FAF8F4] border border-[#E6E3DC] px-3 rounded-2xl flex-row items-center justify-center"
            >
              <Feather name="zap" size={14} color="#C25E00" />
              <Text className="text-xs font-extrabold text-[#161514] ml-1">
                {streakCount}일
              </Text>
              <Text className="text-xs text-[#C8C3B8] mx-1">·</Text>
              <Feather name="bookmark" size={13} color="#161514" />
              <Text className="text-xs font-bold text-[#6E6A63] ml-1">
                {bookmarksCount}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowFilterDrawer((prev) => !prev)}
              className={`min-h-[44px] px-3.5 rounded-2xl border flex-row items-center justify-center ${
                showFilterDrawer
                  ? "bg-[#161514] border-[#161514]"
                  : "bg-white border-[#E6E3DC]"
              }`}
            >
              <Feather
                name="sliders"
                size={14}
                color={showFilterDrawer ? "#F5C26B" : "#161514"}
              />
              <Text
                className={`text-xs font-bold ml-1.5 ${
                  showFilterDrawer ? "text-white" : "text-[#161514]"
                }`}
              >
                필터 · 챌린지
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-4">
          {/* Interaction Mode Selector + Progress Bar */}
          <View className="p-3 rounded-[20px] bg-white border border-[#E6E3DC] mb-4">
            <View className="flex-row items-center justify-between flex-wrap gap-2">
              {/* Swipe vs Click Mode Segmented Control */}
              <View className="flex-row bg-[#F6F4EF] p-1 rounded-xl border border-[#E6E3DC] flex-1 min-w-[230px]">
                <Pressable
                  onPress={() => {
                    setInteractionMode("swipe");
                    Haptics.selectionAsync().catch(() => {});
                  }}
                  className={`flex-1 min-h-[44px] px-3 rounded-lg flex-row items-center justify-center ${
                    interactionMode === "swipe" ? "bg-[#161514]" : "bg-transparent"
                  }`}
                >
                  <Feather
                    name="move"
                    size={14}
                    color={interactionMode === "swipe" ? "#F5C26B" : "#6E6A63"}
                  />
                  <Text
                    className={`text-xs font-extrabold ml-1.5 ${
                      interactionMode === "swipe"
                        ? "text-white"
                        : "text-[#6E6A63]"
                    }`}
                  >
                    스와이프식
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setInteractionMode("click");
                    Haptics.selectionAsync().catch(() => {});
                  }}
                  className={`flex-1 min-h-[44px] px-3 rounded-lg flex-row items-center justify-center ${
                    interactionMode === "click" ? "bg-[#161514]" : "bg-transparent"
                  }`}
                >
                  <Feather
                    name="mouse-pointer"
                    size={14}
                    color={interactionMode === "click" ? "#F5C26B" : "#6E6A63"}
                  />
                  <Text
                    className={`text-xs font-extrabold ml-1.5 ${
                      interactionMode === "click"
                        ? "text-white"
                        : "text-[#6E6A63]"
                    }`}
                  >
                    클릭식
                  </Text>
                </Pressable>
              </View>

              {/* Deck Counter + Rewind Button */}
              <View className="flex-row items-center gap-2">
                <View className="px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC]">
                  <Text className="text-xs font-bold text-[#161514]">
                    남은 {remainingCards.length}장 · 완료 {decisionHistory.length}장
                  </Text>
                </View>

                <Pressable
                  onPress={handleRewind}
                  disabled={decisionHistory.length === 0}
                  className={`min-h-[44px] px-3 rounded-xl border flex-row items-center justify-center ${
                    decisionHistory.length > 0
                      ? "bg-white border-[#E6E3DC]"
                      : "bg-[#F6F4EF] border-[#E6E3DC] opacity-45"
                  }`}
                >
                  <Feather name="rotate-ccw" size={14} color="#C25E00" />
                  <Text className="text-xs font-bold text-[#161514] ml-1.5">
                    되돌리기
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Mode Helper Strip */}
            <View className="mt-2.5 pt-2.5 border-t border-[#F1EFE9] flex-row items-center justify-between flex-wrap gap-2">
              {interactionMode === "swipe" ? (
                <Text className="text-xs font-semibold text-[#6E6A63]">
                  ← 좌로 밀면 PASS · ↑ 위로 밀면 단어장 스크랩 · 우로 밀면 LIKE 공명 →
                </Text>
              ) : (
                <Text className="text-xs font-semibold text-[#6E6A63]">
                  클릭식 활성: 카드 아래 또는 상단 결정 버튼으로 차분히 선택하세요
                </Text>
              )}
              <Text className="text-xs font-bold text-[#C25E00]">
                {activeChip.label} · {activeBanner.shortLabel}
              </Text>
            </View>
          </View>

          {/* Collapsible Filter & Daily Challenge Drawer */}
          {showFilterDrawer && (
            <View className="mb-5">
              {/* Time-of-Day Life Rhythm Card */}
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
                  <Feather name={activeBanner.icon} size={18} color="#F5C26B" />
                  <Text className="text-white text-[17px] font-bold ml-2 tracking-tight">
                    {activeBanner.title}
                  </Text>
                </View>
                <Text className="text-[#C8C3B8] text-[14px] mt-1 leading-5">
                  {activeBanner.subtitle}
                </Text>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  className="mt-3.5"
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

              {/* Daily Global Prompt */}
              {dailyPrompt && (
                <View className="mt-3 p-5 rounded-[24px] bg-white border border-[#E6E3DC]">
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

                  <Text className="text-[16px] font-bold text-[#161514] mt-1 leading-6 mwg-balance">
                    “{dailyPrompt.title}”
                  </Text>
                  <Text className="text-[14px] text-[#6E6A63] mt-1 leading-6 mwg-pretty">
                    {dailyPrompt.prompt_question}
                  </Text>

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
                    className="mt-3.5 min-h-[46px] bg-[#161514] px-4 rounded-2xl flex-row items-center justify-center"
                  >
                    <Feather name="camera" size={15} color="#F5C26B" />
                    <Text className="text-white text-[13px] font-bold ml-2 mr-1.5">
                      이 주제로 내 일상 기록하고 +{dailyPrompt.reward_points}P 받기
                    </Text>
                    <Feather name="arrow-right" size={14} color="#F5C26B" />
                  </Pressable>
                </View>
              )}

              {/* Region Chips + Search */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="py-3.5"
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
          )}

          {/* Tinder-Style Action Dock in Click Mode (Quick Top Access) */}
          {interactionMode === "click" && currentCard && (
            <View className="flex-row items-center gap-2.5 mb-4">
              <Pressable
                onPress={() => triggerCardAction("pass")}
                className="flex-1 min-h-[54px] rounded-2xl bg-white border border-[#FECACA] flex-row items-center justify-center px-3"
              >
                <Feather name="x" size={18} color="#B91C1C" />
                <Text className="text-[14px] font-extrabold text-[#B91C1C] ml-1.5">
                  PASS 넘기기
                </Text>
              </Pressable>

              <Pressable
                onPress={() => triggerCardAction("scrap")}
                className="flex-1 min-h-[54px] rounded-2xl bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center justify-center px-3"
              >
                <Feather name="bookmark" size={17} color="#C25E00" />
                <Text className="text-[14px] font-extrabold text-[#C25E00] ml-1.5">
                  단어 스크랩
                </Text>
              </Pressable>

              <Pressable
                onPress={() => triggerCardAction("like")}
                className="flex-1 min-h-[54px] rounded-2xl bg-[#155E4B] flex-row items-center justify-center px-3"
              >
                <Feather name="heart" size={17} color="#FFFFFF" />
                <Text className="text-[14px] font-extrabold text-white ml-1.5">
                  LIKE 공명
                </Text>
              </Pressable>
            </View>
          )}

          {/* Single-Card Deck Stage */}
          {isLoading ? (
            <View className="py-20 items-center bg-white rounded-[24px] border border-[#E6E3DC]">
              <ActivityIndicator size="large" color="#C25E00" />
              <Text className="text-[15px] text-[#6E6A63] mt-3">
                8:2 스마트 믹스 알고리즘이 최적의 카드를 고르는 중...
              </Text>
            </View>
          ) : currentCard ? (
            <View className="relative">
              {/* Physical Deck Depth Preview (Next Card Behind) */}
              {nextCard && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    right: 12,
                    bottom: -12,
                    transform: [{ scale: 0.97 }],
                    opacity: 0.45,
                    zIndex: 0,
                  }}
                  className="rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden"
                >
                  <View className="p-5">
                    <Text className="text-xs font-bold text-[#8C877E]">
                      다음 추천 후보 · 알고리즘 매칭 {nextCard.matchBadge.score}%
                    </Text>
                    <Text className="text-[16px] font-bold text-[#6E6A63] mt-1">
                      {nextCard.post.key_word} ({nextCard.post.city_name})
                    </Text>
                  </View>
                </View>
              )}

              {/* Active Front Card (Animated Swipeable / Clickable) */}
              <Animated.View
                key={currentCard.post.id}
                {...(interactionMode === "swipe" ? panResponder.panHandlers : {})}
                style={{
                  zIndex: 10,
                  transform: [
                    { translateX: pan.x },
                    { translateY: pan.y },
                    { rotate: cardRotate },
                  ],
                }}
              >
                {/* Live Tinder Stamp Overlays */}
                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: activeStamp === "like" ? 1 : likeStampOpacity,
                    position: "absolute",
                    top: 72,
                    left: 24,
                    zIndex: 30,
                    transform: [{ rotate: "-10deg" }],
                  }}
                  className="px-4 py-2 rounded-xl bg-[#155E4B]/95 border-2 border-white shadow-md"
                >
                  <Text className="text-[16px] font-black text-white tracking-wider">
                    LIKE · 문화 공명
                  </Text>
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: activeStamp === "pass" ? 1 : passStampOpacity,
                    position: "absolute",
                    top: 72,
                    right: 24,
                    zIndex: 30,
                    transform: [{ rotate: "10deg" }],
                  }}
                  className="px-4 py-2 rounded-xl bg-[#B91C1C]/95 border-2 border-white shadow-md"
                >
                  <Text className="text-[16px] font-black text-white tracking-wider">
                    PASS · 넘기기
                  </Text>
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: activeStamp === "scrap" ? 1 : scrapStampOpacity,
                    position: "absolute",
                    top: 120,
                    alignSelf: "center",
                    zIndex: 30,
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#C25E00]/95 border-2 border-white shadow-md"
                >
                  <Text className="text-[16px] font-black text-white tracking-wider">
                    SUPER SCRAP · 단어장 저장
                  </Text>
                </Animated.View>

                <PhotoCard
                  post={currentCard.post}
                  onScrapWord={handleOpenScrapSheet}
                  noBottomMargin
                  matchBadge={currentCard.matchBadge}
                />
              </Animated.View>

              {/* Bottom Tinder Control Dock (Always Accessible in Both Swipe & Click Modes) */}
              <View className="mt-6 flex-row items-center justify-center gap-3">
                <Pressable
                  onPress={() => triggerCardAction("pass")}
                  className="flex-1 min-h-[56px] rounded-2xl bg-white border border-[#E6E3DC] flex-row items-center justify-center shadow-sm"
                >
                  <Feather name="x" size={20} color="#B91C1C" />
                  <Text className="text-[14px] font-extrabold text-[#161514] ml-2">
                    PASS
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => triggerCardAction("scrap")}
                  className="flex-1 min-h-[56px] rounded-2xl bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center justify-center shadow-sm"
                >
                  <Feather name="bookmark" size={18} color="#C25E00" />
                  <Text className="text-[14px] font-extrabold text-[#C25E00] ml-2">
                    단어 스크랩
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => triggerCardAction("like")}
                  className="flex-1 min-h-[56px] rounded-2xl bg-[#161514] flex-row items-center justify-center shadow-sm"
                >
                  <Feather name="heart" size={18} color="#F5C26B" />
                  <Text className="text-[14px] font-extrabold text-white ml-2">
                    LIKE 공명
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            /* Deck Exhausted / Summary Screen */
            <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
              <View className="w-14 h-14 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] items-center justify-center mb-4">
                <Feather name="check-circle" size={26} color="#155E4B" />
              </View>
              <Text className="text-[20px] font-black text-[#161514] text-center">
                오늘 추천된 알고리즘 덱을 모두 확인했어요
              </Text>
              <Text className="text-[14px] text-[#6E6A63] text-center mt-2 leading-6 mwg-pretty">
                방금 남긴 선택 취향을 반영해 다음 피드를 정렬할 준비가 되었습니다.
              </Text>

              <View className="flex-row items-center gap-3 mt-5 w-full">
                <View className="flex-1 p-3.5 rounded-2xl bg-[#E6F4EF] border border-[#BCE3D6] items-center">
                  <Text className="text-xs font-bold text-[#155E4B]">
                    LIKE 공명
                  </Text>
                  <Text className="text-[20px] font-black text-[#155E4B] mt-0.5">
                    {statsSummary.like}
                  </Text>
                </View>
                <View className="flex-1 p-3.5 rounded-2xl bg-[#FFF6EC] border border-[#F2D5B3] items-center">
                  <Text className="text-xs font-bold text-[#C25E00]">
                    단어 스크랩
                  </Text>
                  <Text className="text-[20px] font-black text-[#C25E00] mt-0.5">
                    {statsSummary.scrap}
                  </Text>
                </View>
                <View className="flex-1 p-3.5 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] items-center">
                  <Text className="text-xs font-bold text-[#6E6A63]">PASS</Text>
                  <Text className="text-[20px] font-black text-[#6E6A63] mt-0.5">
                    {statsSummary.pass}
                  </Text>
                </View>
              </View>

              <View className="w-full gap-2.5 mt-6">
                <Pressable
                  onPress={() => {
                    handleResetDeck();
                    refetch();
                  }}
                  className="min-h-[50px] bg-[#161514] rounded-2xl flex-row items-center justify-center"
                >
                  <Feather name="refresh-cw" size={16} color="#F5C26B" />
                  <Text className="text-white text-[15px] font-bold ml-2">
                    취향 반영해 덱 다시 매칭하기
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push("/(tabs)/study")}
                  className="min-h-[50px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl flex-row items-center justify-center"
                >
                  <Feather name="book-open" size={16} color="#161514" />
                  <Text className="text-[#161514] text-[15px] font-bold ml-2">
                    스크랩한 표현 3분 퀴즈 풀기
                  </Text>
                </Pressable>
              </View>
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
