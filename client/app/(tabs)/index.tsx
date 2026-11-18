import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
  Animated,
  PanResponder,
  Platform,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  CurationCard,
  DEMO_USERS,
  EmojiKey,
  InteractionMode,
  PARENT_TAG_GROUPS,
  fetchDailyCurationCards,
  fetchMvpProfile,
  reactToCardEmoji,
  recordCardSwipeAction,
  reportAndBlockCard,
  resetDemoSwipes,
  setActiveUserId,
  shouldShowAd,
  updateMvpProfile,
  useActiveUserId,
} from "../../lib/lensiMvpApi";

const INTERACTION_MODES: {
  key: InteractionMode;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
}[] = [
  { key: "both", label: "둘 다", icon: "sliders" },
  { key: "swipe", label: "스와이프", icon: "move" },
  { key: "button", label: "버튼", icon: "mouse-pointer" },
];

const EMOJI_OPTIONS: { key: EmojiKey; emoji: string; label: string }[] = [
  { key: "heart", emoji: "❤️", label: "공감" },
  { key: "fire", emoji: "🔥", label: "열정" },
  { key: "sparkle", emoji: "✨", label: "감성" },
  { key: "clap", emoji: "👏", label: "응원" },
];

export default function TodayCurationScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeUserId = useActiveUserId();

  const [selectedGroup, setSelectedGroup] = useState<string>("전체");
  const [showOnboarding, setShowOnboarding] = useState<boolean>(true);
  const [loginModalVisible, setLoginModalVisible] = useState<boolean>(false);
  const [reportModalCard, setReportModalCard] = useState<CurationCard | null>(
    null
  );
  const [matchModalData, setMatchModalData] = useState<{
    nickname: string;
    avatar: string;
    cardImage: string;
  } | null>(null);

  const [commentText, setCommentText] = useState<string>("");
  const [activeStamp, setActiveStamp] = useState<"like" | "pass" | null>(null);
  const [sessionSwipes, setSessionSwipes] = useState<number>(0);
  const [localReactions, setLocalReactions] = useState<
    Record<string, Record<EmojiKey, number>>
  >({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [proPromotionBanner, setProPromotionBanner] = useState<boolean>(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // IME-safe enter guard for 1-line reaction comment
  const commentInputRef = useRef<TextInput>(null);
  const lastCompositionEndRef = useRef<number>(0);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = commentInputRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;
    const onCompositionEnd = () => {
      lastCompositionEndRef.current = Date.now();
    };
    node.addEventListener("compositionend", onCompositionEnd);
    return () => node.removeEventListener("compositionend", onCompositionEnd);
  }, []);

  const { data: profile } = useQuery({
    queryKey: ["mvpProfile", activeUserId],
    queryFn: () => fetchMvpProfile(activeUserId),
  });

  const {
    data: cards = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["dailyCuration", activeUserId, selectedGroup],
    queryFn: () => fetchDailyCurationCards(activeUserId, selectedGroup),
  });

  const interactionMode: InteractionMode =
    profile?.preferences?.interaction_mode || "both";
  const swipeEnabled =
    interactionMode === "both" || interactionMode === "swipe";
  const buttonEnabled =
    interactionMode === "both" || interactionMode === "button";

  const interactionModeMutation = useMutation({
    mutationFn: async (nextMode: InteractionMode) => {
      if (!profile) throw new Error("프로필 로딩 중");
      return updateMvpProfile(activeUserId, {
        preferences: {
          ...profile.preferences,
          interaction_mode: nextMode,
        },
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["mvpProfile", activeUserId], updated);
      Haptics.selectionAsync().catch(() => {});
    },
  });

  const toggleFeedAdsMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error("프로필 로딩 중");
      return updateMvpProfile(activeUserId, {
        preferences: {
          ...profile.preferences,
          ads: {
            ...profile.preferences.ads,
            feed_enabled: false,
          },
        },
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["mvpProfile", activeUserId], updated);
      showToast("피드 광고가 OFF 되었습니다. 설정에서 언제든 다시 켤 수 있어요.");
    },
  });

  const swipeMutation = useMutation({
    mutationFn: ({
      card,
      action,
      comment,
    }: {
      card: CurationCard;
      action: "like" | "pass";
      comment?: string;
    }) => recordCardSwipeAction(activeUserId, card.id, action, comment),
    onSuccess: (res, vars) => {
      setSessionSwipes((n) => n + 1);
      setCommentText("");
      queryClient.invalidateQueries({ queryKey: ["mvpProfile", activeUserId] });
      queryClient.invalidateQueries({
        queryKey: ["dailyCuration", activeUserId],
      });
      queryClient.invalidateQueries({ queryKey: ["myArchive", activeUserId] });
      queryClient.invalidateQueries({ queryKey: ["userMatches", activeUserId] });

      if (res.auto_promoted_pro) {
        setProPromotionBanner(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
        showToast(
          "활동 포인트 300 pt 달성! Pro 30일 무료 구독 및 광고 100% 면제 해금!"
        );
      } else if (res.matched) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
        setMatchModalData({
          nickname: res.matched_nickname || vars.card.author_nickname,
          avatar: res.matched_avatar || vars.card.author_avatar,
          cardImage: vars.card.image_url,
        });
      } else {
        showToast(
          vars.action === "like"
            ? `공감 완료! 태그 취향 +1.0점 · 활동 포인트 +${res.points_added} pt`
            : `다음 카드로 이동 · 활동 포인트 +${res.points_added} pt`
        );
      }
    },
  });

  const reportMutation = useMutation({
    mutationFn: ({
      card,
      reason,
    }: {
      card: CurationCard;
      reason: string;
    }) => reportAndBlockCard(activeUserId, card.id, card.user_id, reason),
    onSuccess: () => {
      setReportModalCard(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {}
      );
      showToast("해당 카드와 작성자를 신고·차단하고 피드에서 제외했습니다.");
      queryClient.invalidateQueries({
        queryKey: ["dailyCuration", activeUserId],
      });
    },
  });

  const currentCard = cards[0] || null;
  const nextCard = cards[1] || null;

  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const isAnimatingRef = useRef(false);
  const swipeEnabledRef = useRef(swipeEnabled);
  swipeEnabledRef.current = swipeEnabled;

  const triggerSwipe = (action: "like" | "pass") => {
    if (!currentCard || isAnimatingRef.current || swipeMutation.isPending) {
      return;
    }
    isAnimatingRef.current = true;
    const cardSnapshot = currentCard;
    const commentSnapshot = commentText.trim();
    setActiveStamp(action);

    Animated.timing(pan, {
      toValue: { x: action === "like" ? 380 : -380, y: 18 },
      duration: 210,
      useNativeDriver: false,
    }).start(() => {
      pan.setValue({ x: 0, y: 0 });
      setActiveStamp(null);
      isAnimatingRef.current = false;
      swipeMutation.mutate({
        card: cardSnapshot,
        action,
        comment: commentSnapshot || undefined,
      });
    });
  };

  const triggerSwipeRef = useRef(triggerSwipe);
  triggerSwipeRef.current = triggerSwipe;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => {
        if (!swipeEnabledRef.current || isAnimatingRef.current) return false;
        return Math.abs(gs.dx) > 14 && Math.abs(gs.dx) > Math.abs(gs.dy);
      },
      onPanResponderMove: (_, gs) => {
        pan.setValue({ x: gs.dx, y: gs.dy * 0.35 });
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dx > 95) {
          triggerSwipeRef.current("like");
        } else if (gs.dx < -95) {
          triggerSwipeRef.current("pass");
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

  const handleEmojiReact = async (card: CurationCard, emoji: EmojiKey) => {
    Haptics.selectionAsync().catch(() => {});
    const current = localReactions[card.id] || card.reactions_json;
    const optimistic = {
      ...current,
      [emoji]: (current[emoji] || 0) + 1,
    };
    setLocalReactions((prev) => ({ ...prev, [card.id]: optimistic }));
    try {
      const updated = await reactToCardEmoji(card.id, emoji);
      setLocalReactions((prev) => ({ ...prev, [card.id]: updated }));
    } catch {
      // Keep optimistic count
    }
  };

  const handleCommentKeyPress = (
    e: NativeSyntheticEvent<TextInputKeyPressEventData>
  ) => {
    const native = e.nativeEvent as TextInputKeyPressEventData & {
      isComposing?: boolean;
      keyCode?: number;
    };
    if (native.key !== "Enter") return;
    if (
      native.isComposing ||
      native.keyCode === 229 ||
      Date.now() - lastCompositionEndRef.current < 50
    ) {
      return;
    }
    triggerSwipe("like");
  };

  const cardRotate = pan.x.interpolate({
    inputRange: [-240, 0, 240],
    outputRange: ["-8deg", "0deg", "8deg"],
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

  const showFeedAd = shouldShowAd(profile, "feed_enabled");
  const isPro = profile?.plan === "pro";
  const activityPoints = profile?.activity_points ?? 245;
  const dailyLimit = profile?.preferences?.daily_limit ?? 10;

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Floating Toast */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center pointer-events-box-none">
          <View className="w-full max-w-[680px] bg-[#161514] px-4 py-3 rounded-2xl flex-row items-center justify-between shadow-lg">
            <View className="flex-row items-center flex-1 mr-3">
              <Feather name="zap" size={16} color="#F5C26B" />
              <Text className="text-white text-[13px] font-bold ml-2 flex-1">
                {toastMessage}
              </Text>
            </View>
            <Pressable
              onPress={() => setToastMessage(null)}
              className="min-h-[40px] px-2 items-center justify-center"
            >
              <Feather name="x" size={16} color="#A39E93" />
            </Pressable>
          </View>
        </View>
      )}

      {/* Editorial Sticky Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-10 pb-3 px-4">
          <View className="flex-row items-center justify-between flex-wrap gap-2">
            <View className="flex-row items-center">
              <Text className="text-[24px] font-black text-[#161514] tracking-tighter">
                Lensi
              </Text>
              <Pressable
                onPress={() => setLoginModalVisible(true)}
                className={`ml-2 px-2.5 py-1 rounded-full flex-row items-center ${
                  isPro
                    ? "bg-[#161514]"
                    : "bg-[#FAF8F4] border border-[#E6E3DC]"
                }`}
              >
                <Feather
                  name={isPro ? "award" : "clock"}
                  size={11}
                  color={isPro ? "#F5C26B" : "#C25E00"}
                />
                <Text
                  className={`text-xs font-extrabold ml-1 ${
                    isPro ? "text-[#F5C26B]" : "text-[#161514]"
                  }`}
                >
                  {isPro
                    ? profile?.pro_source === "activity"
                      ? "PRO · 활동무료"
                      : "PRO · 광고면제"
                    : `FREE · ${dailyLimit}장/일`}
                </Text>
              </Pressable>
            </View>

            {/* Activity Points + Interaction Mode Segmented Toggle */}
            <View className="flex-row items-center gap-2 flex-wrap">
              <Pressable
                onPress={() => router.push("/(tabs)/profile")}
                className="min-h-[44px] px-3 rounded-xl bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center justify-center"
              >
                <Feather name="zap" size={13} color="#C25E00" />
                <Text className="text-xs font-extrabold text-[#C25E00] ml-1">
                  {activityPoints}/300 pt
                </Text>
              </Pressable>

              <View className="flex-row bg-[#F6F4EF] p-1 rounded-xl border border-[#E6E3DC]">
                {INTERACTION_MODES.map((m) => {
                  const active = interactionMode === m.key;
                  return (
                    <Pressable
                      key={m.key}
                      onPress={() => interactionModeMutation.mutate(m.key)}
                      className={`min-h-[38px] px-2.5 rounded-lg flex-row items-center justify-center ${
                        active ? "bg-[#161514]" : "bg-transparent"
                      }`}
                    >
                      <Feather
                        name={m.icon}
                        size={12}
                        color={active ? "#F5C26B" : "#6E6A63"}
                      />
                      <Text
                        className={`text-xs font-bold ml-1 ${
                          active ? "text-white" : "text-[#6E6A63]"
                        }`}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Parent Tag Group Filter Strip */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mt-3"
          >
            {PARENT_TAG_GROUPS.map((group) => {
              const active = selectedGroup === group;
              return (
                <Pressable
                  key={group}
                  onPress={() => setSelectedGroup(group)}
                  className={`min-h-[40px] mr-2 px-3.5 rounded-full border items-center justify-center ${
                    active
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-[#FAF8F4] border-[#E6E3DC]"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? "text-white" : "text-[#6E6A63]"
                    }`}
                  >
                    {group}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-4">
          {/* Zero-Friction Onboarding Card (Screens 1 & 2) */}
          {showOnboarding && (
            <View className="mb-4 p-4 rounded-[22px] bg-[#161514] border border-[#2C2A27]">
              <View className="flex-row items-center justify-between mb-1.5">
                <View className="flex-row items-center">
                  <Feather name="zap" size={14} color="#F5C26B" />
                  <Text className="text-xs font-extrabold text-[#F5C26B] ml-1.5 uppercase tracking-wider">
                    ZERO-FRICTION START · {profile?.nickname || "지훈 · 성수"}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setShowOnboarding(false)}
                  className="px-2 py-1"
                >
                  <Text className="text-xs font-bold text-[#A39E93]">
                    먼저 둘러보기
                  </Text>
                </Pressable>
              </View>
              <Text className="text-white text-[15px] font-bold leading-5 mwg-pretty">
                복잡한 관심사 설문 없이 오늘의 일상 사진 한 장만 올리면 N시간 뒤 자동 삭제되고, 활동 포인트로 Pro도 무료 해금됩니다.
              </Text>
              <View className="flex-row items-center gap-2 mt-3 flex-wrap">
                <Pressable
                  onPress={() => router.push("/(tabs)/post")}
                  className="min-h-[44px] px-4 rounded-xl bg-[#F5C26B] flex-row items-center justify-center"
                >
                  <Feather name="camera" size={14} color="#161514" />
                  <Text className="text-[#161514] text-xs font-extrabold ml-1.5">
                    첫 휘발성 피드 올리기 (+10 pt)
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLoginModalVisible(true)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#262422] flex-row items-center justify-center"
                >
                  <Feather name="log-in" size={13} color="#E6E3DC" />
                  <Text className="text-[#E6E3DC] text-xs font-bold ml-1.5">
                    간편 계정 전환
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Auto-Promotion Banner if 300pt Reached */}
          {proPromotionBanner && (
            <View className="mb-4 p-4 rounded-2xl bg-[#E6F4EF] border border-[#155E4B] flex-row items-center justify-between">
              <View className="flex-1 mr-3">
                <Text className="text-[14px] font-extrabold text-[#155E4B]">
                  활동 포인트 300 pt 달성 → Lensi Pro 30일 무료 해금!
                </Text>
                <Text className="text-xs text-[#155E4B] mt-0.5">
                  모든 광고가 자동 면제되고 큐레이션 상단 부스트가 적용됩니다.
                </Text>
              </View>
              <Pressable
                onPress={() => setProPromotionBanner(false)}
                className="min-h-[40px] px-2 items-center justify-center"
              >
                <Feather name="x" size={16} color="#155E4B" />
              </Pressable>
            </View>
          )}

          {/* Daily Quota Status Pill */}
          <View className="flex-row items-center justify-between mb-3 px-1">
            <Text className="text-xs font-bold text-[#6E6A63]">
              오늘의 큐레이션 남은 카드 {cards.length}장 (한도{" "}
              {isPro && dailyLimit > 20 ? "무제한" : `${dailyLimit}장`}) · 세션{" "}
              {sessionSwipes}건 완료
            </Text>
            <Text className="text-xs font-bold text-[#C25E00]">
              {profile?.preferences?.feed_mode === "recent"
                ? "정렬: 최신순"
                : "알고리즘 70:30"}
            </Text>
          </View>

          {/* 1-Card Tinder Curation Stack */}
          {isLoading ? (
            <View className="py-20 items-center bg-white rounded-[24px] border border-[#E6E3DC]">
              <ActivityIndicator size="large" color="#C25E00" />
              <Text className="text-[15px] text-[#6E6A63] mt-3">
                계층형 태그 점수와 활성 지수 부스트로 큐레이션을 계산 중...
              </Text>
            </View>
          ) : currentCard ? (
            <View className="relative">
              {/* Next Card Preview Stack Layer */}
              {nextCard && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 10,
                    left: 12,
                    right: 12,
                    bottom: -10,
                    transform: [{ scale: 0.97 }],
                    opacity: 0.45,
                    zIndex: 0,
                  }}
                  className="rounded-[24px] bg-white border border-[#E6E3DC]"
                />
              )}

              <Animated.View
                key={currentCard.id}
                {...(swipeEnabled ? panResponder.panHandlers : {})}
                style={{
                  zIndex: 10,
                  transform: [
                    { translateX: pan.x },
                    { translateY: pan.y },
                    { rotate: cardRotate },
                  ],
                }}
              >
                {/* Live LIKE / PASS Stamp Overlays */}
                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: activeStamp === "like" ? 1 : likeStampOpacity,
                    position: "absolute",
                    top: 84,
                    left: 24,
                    zIndex: 30,
                    transform: [{ rotate: "-10deg" }],
                  }}
                  className="px-4 py-2 rounded-xl bg-[#155E4B]/95 border-2 border-white shadow-md"
                >
                  <Text className="text-[16px] font-black text-white tracking-wider">
                    LIKE · 공감
                  </Text>
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: activeStamp === "pass" ? 1 : passStampOpacity,
                    position: "absolute",
                    top: 84,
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

                <View className="rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden shadow-sm">
                  {/* Author Header + Boost Badge + Report/Block */}
                  <View className="flex-row items-center justify-between px-4 py-3.5 border-b border-[#F1EFE9]">
                    <View className="flex-row items-center flex-1 mr-2">
                      <Image
                        source={{ uri: currentCard.author_avatar }}
                        className="w-11 h-11 rounded-full bg-[#EFECE4] border border-[#E6E3DC]"
                      />
                      <View className="ml-3 flex-1">
                        <View className="flex-row items-center flex-wrap gap-1.5">
                          <Text className="text-[15px] font-bold text-[#161514]">
                            {currentCard.author_nickname}
                          </Text>
                          {currentCard.author_plan === "pro" && (
                            <View className="px-2 py-0.5 rounded-full bg-[#161514]">
                              <Text className="text-xs font-extrabold text-[#F5C26B]">
                                PRO
                              </Text>
                            </View>
                          )}
                          {currentCard.is_boosted_creator && (
                            <View className="px-2 py-0.5 rounded-full bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center">
                              <Feather name="trending-up" size={11} color="#C25E00" />
                              <Text className="text-xs font-bold text-[#C25E00] ml-1">
                                활성 과노출
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text className="text-xs text-[#6E6A63] mt-0.5">
                          연속 {currentCard.author_streak_days}일 · 활성 지수{" "}
                          {currentCard.author_activity_points} pt
                        </Text>
                      </View>
                    </View>

                    <Pressable
                      onPress={() => setReportModalCard(currentCard)}
                      className="min-h-[44px] px-3 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                    >
                      <Feather name="flag" size={13} color="#6E6A63" />
                      <Text className="text-xs font-semibold text-[#6E6A63] ml-1">
                        신고
                      </Text>
                    </Pressable>
                  </View>

                  {/* Ephemeral Photo Stage */}
                  <View className="relative w-full h-[350px] bg-[#161514]">
                    <Image
                      source={{ uri: currentCard.image_url }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />

                    {/* Ephemeral TTL Countdown Pill */}
                    <View className="absolute top-3.5 left-3.5 bg-[#161514]/85 px-3 py-1.5 rounded-full border border-[#F5C26B]/40 flex-row items-center">
                      <Feather name="clock" size={12} color="#F5C26B" />
                      <Text className="text-xs font-extrabold text-[#F5C26B] ml-1.5">
                        {currentCard.hours_left}h left · 자동 삭제
                      </Text>
                    </View>

                    {/* Algorithm Match Score Pill */}
                    <View className="absolute top-3.5 right-3.5 bg-black/65 px-3 py-1.5 rounded-full border border-white/15 flex-row items-center">
                      <Feather name="sliders" size={12} color="#86EFAC" />
                      <Text className="text-xs font-extrabold text-white ml-1.5">
                        취향 매칭 {currentCard.match_score}%
                      </Text>
                    </View>

                    <LinearGradient
                      colors={[
                        "transparent",
                        "rgba(18,17,16,0.55)",
                        "rgba(18,17,16,0.94)",
                      ]}
                      locations={[0.35, 0.7, 1]}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        paddingHorizontal: 18,
                        paddingTop: 52,
                        paddingBottom: 16,
                      }}
                    >
                      <Text className="text-[17px] font-bold text-white leading-6 mwg-pretty">
                        {currentCard.caption || "오늘의 순간을 사진으로 기록했어요."}
                      </Text>
                    </LinearGradient>
                  </View>

                  {/* Card Body: Hierarchical Tags, Emoji Reactions, 1-Line Comment */}
                  <View className="p-4">
                    {/* Hierarchical Tag Chips */}
                    <View className="flex-row flex-wrap mb-3">
                      {(currentCard.tags || []).map((tag) => (
                        <View
                          key={tag.id}
                          className="mr-2 mb-1.5 px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC]"
                        >
                          <Text className="text-xs font-bold text-[#161514]">
                            <Text className="text-[#C25E00]">
                              {tag.parent_group}
                            </Text>{" "}
                            · #{tag.name}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {/* Emoji Reactions (Screen 4) */}
                    <View className="flex-row items-center justify-between gap-2 mb-3">
                      {EMOJI_OPTIONS.map((item) => {
                        const counts =
                          localReactions[currentCard.id] ||
                          currentCard.reactions_json;
                        const countVal = counts?.[item.key] ?? 0;
                        return (
                          <Pressable
                            key={item.key}
                            onPress={() =>
                              handleEmojiReact(currentCard, item.key)
                            }
                            className="flex-1 min-h-[44px] px-2 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                          >
                            <Text className="text-[14px]">{item.emoji}</Text>
                            <Text className="text-xs font-bold text-[#161514] ml-1">
                              {countVal}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {/* One-Line Comment Input (+8 pt when swiping/clicking) */}
                    <View className="min-h-[46px] flex-row items-center bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3">
                      <Feather name="message-square" size={14} color="#8C877E" />
                      <TextInput
                        ref={commentInputRef}
                        value={commentText}
                        onChangeText={setCommentText}
                        onKeyPress={handleCommentKeyPress}
                        placeholder="짧은 한 줄 공감 남기기 (LIKE 시 +8 pt 보너스)"
                        placeholderTextColor="#8C877E"
                        className="flex-1 text-[14px] text-[#161514] ml-2 py-2"
                      />
                    </View>
                  </View>
                </View>
              </Animated.View>

              {/* Action Buttons (Shown cleanly when mode is 'both' or 'button') */}
              {buttonEnabled ? (
                <View className="mt-5 flex-row items-center gap-3">
                  <Pressable
                    onPress={() => triggerSwipe("pass")}
                    disabled={swipeMutation.isPending}
                    className="flex-1 min-h-[56px] rounded-2xl bg-white border border-[#E6E3DC] flex-row items-center justify-center shadow-sm"
                  >
                    <Feather name="x" size={20} color="#B91C1C" />
                    <Text className="text-[15px] font-extrabold text-[#161514] ml-2">
                      PASS 넘기기
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => triggerSwipe("like")}
                    disabled={swipeMutation.isPending}
                    className="flex-1 min-h-[56px] rounded-2xl bg-[#161514] flex-row items-center justify-center shadow-sm"
                  >
                    <Feather name="heart" size={18} color="#F5C26B" />
                    <Text className="text-[15px] font-extrabold text-white ml-2">
                      LIKE 공감 (+{commentText.trim() ? 8 : 5} pt)
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View className="mt-4 py-3 px-4 rounded-2xl bg-white border border-[#E6E3DC] items-center">
                  <Text className="text-xs font-bold text-[#6E6A63]">
                    스와이프 전용 모드: ← 좌로 밀면 PASS · 우로 밀면 LIKE 공감 →
                  </Text>
                </View>
              )}
            </View>
          ) : (
            /* Deck Completed State */
            <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
              <View className="w-14 h-14 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] items-center justify-center mb-4">
                <Feather name="check-circle" size={26} color="#155E4B" />
              </View>
              <Text className="text-[19px] font-black text-[#161514] text-center">
                오늘 추천된 휘발성 카드를 모두 확인했어요
              </Text>
              <Text className="text-[14px] text-[#6E6A63] text-center mt-2 leading-6 mwg-pretty">
                방금 기록한 태그 점수가 다음 큐레이션(상위 태그 70% + 탐색 30%)에 즉시 반영되었습니다.
              </Text>
              <View className="w-full gap-2.5 mt-6">
                <Pressable
                  onPress={async () => {
                    await resetDemoSwipes(activeUserId);
                    await refetch();
                    showToast("데모 스와이프 기록을 초기화하고 새 카드를 불러왔습니다.");
                  }}
                  className="min-h-[50px] bg-[#161514] rounded-2xl flex-row items-center justify-center"
                >
                  <Feather name="refresh-cw" size={16} color="#F5C26B" />
                  <Text className="text-white text-[14px] font-bold ml-2">
                    스와이프 기록 초기화 & 다시 매칭하기
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push("/(tabs)/post")}
                  className="min-h-[50px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl flex-row items-center justify-center"
                >
                  <Feather name="plus" size={16} color="#161514" />
                  <Text className="text-[#161514] text-[14px] font-bold ml-2">
                    새 일상 사진 올리고 +10 pt 받기
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Conditional Sponsored Ad Slot (PRD 4.5 — hidden for Pro or ads.feed_enabled = false) */}
          {showFeedAd && (
            <View className="mt-5 p-4 rounded-2xl bg-white border border-[#E6E3DC]">
              <View className="flex-row items-center justify-between mb-1.5">
                <View className="px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#E6E3DC]">
                  <Text className="text-xs font-bold text-[#6E6A63]">
                    SPONSORED · 피드 광고 영역
                  </Text>
                </View>
                <Pressable
                  onPress={() => toggleFeedAdsMutation.mutate()}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#FAF8F4] items-center justify-center"
                >
                  <Text className="text-xs font-bold text-[#C25E00]">
                    피드 광고 끄기
                  </Text>
                </Pressable>
              </View>
              <Text className="text-[14px] font-bold text-[#161514]">
                성수 로스터리 스페셜티 원두 구독 · 첫 달 30% 할인
              </Text>
              <Text className="text-xs text-[#6E6A63] mt-1">
                무료 등급 사용자에게만 노출됩니다. 활동 포인트 300 pt 달성 시 Lensi Pro가 무료 해금되어 모든 영역의 광고가 자동 면제됩니다.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Mutual Match Celebration Modal (Milestone 4) */}
      <Modal
        visible={Boolean(matchModalData)}
        transparent
        animationType="fade"
        onRequestClose={() => setMatchModalData(null)}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-5">
          <View className="w-full max-w-[440px] rounded-[28px] bg-white p-6 border border-[#E6E3DC] items-center">
            <View className="px-3 py-1 rounded-full bg-[#E6F4EF] border border-[#BCE3D6] mb-3">
              <Text className="text-xs font-extrabold text-[#155E4B]">
                MUTUAL MATCH · 취향 연결 완료
              </Text>
            </View>
            {matchModalData && (
              <>
                <Image
                  source={{ uri: matchModalData.avatar }}
                  className="w-20 h-20 rounded-full border-2 border-[#C25E00] mb-3"
                />
                <Text className="text-[20px] font-black text-[#161514] text-center">
                  {matchModalData.nickname}님과 서로 공감했어요!
                </Text>
                <Text className="text-[14px] text-[#6E6A63] text-center mt-2 leading-5 mwg-pretty">
                  서로의 일상 카드에 공감을 표시해 1:1 실시간 채팅방이 열렸습니다.
                </Text>
                <View className="w-full gap-2.5 mt-5">
                  <Pressable
                    onPress={() => {
                      setMatchModalData(null);
                      router.push("/(tabs)/profile");
                    }}
                    className="min-h-[48px] rounded-2xl bg-[#161514] items-center justify-center flex-row"
                  >
                    <Feather name="message-circle" size={16} color="#F5C26B" />
                    <Text className="text-white text-[14px] font-bold ml-2">
                      연결 · 1:1 채팅 바로가기
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setMatchModalData(null)}
                    className="min-h-[44px] rounded-2xl bg-[#FAF8F4] items-center justify-center"
                  >
                    <Text className="text-xs font-bold text-[#6E6A63]">
                      계속 카드 둘러보기
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Report & Block Safety Modal */}
      <Modal
        visible={Boolean(reportModalCard)}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalCard(null)}
      >
        <View className="flex-1 bg-black/55 items-center justify-center p-5">
          <View className="w-full max-w-[440px] rounded-[24px] bg-white p-6 border border-[#E6E3DC]">
            <Text className="text-[17px] font-extrabold text-[#161514] mb-1">
              카드 신고 및 작성자 차단
            </Text>
            <Text className="text-xs text-[#6E6A63] mb-4">
              신고된 카드와 작성자는 즉시 내 큐레이션 피드에서 제외됩니다.
            </Text>
            {reportModalCard && (
              <View className="gap-2.5">
                {[
                  "스팸·홍보성 게시물",
                  "부적절한 이미지(NSFW/폭력)",
                  "불쾌한 내용·사용자 차단",
                ].map((reason) => (
                  <Pressable
                    key={reason}
                    onPress={() =>
                      reportMutation.mutate({ card: reportModalCard, reason })
                    }
                    className="min-h-[46px] px-4 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] justify-center"
                  >
                    <Text className="text-[14px] font-bold text-[#161514]">
                      {reason}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setReportModalCard(null)}
                  className="min-h-[44px] mt-1 rounded-xl items-center justify-center"
                >
                  <Text className="text-xs font-bold text-[#6E6A63]">취소</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Zero-Friction Account Switch / Quick Login Modal (Screen 1) */}
      <Modal
        visible={loginModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLoginModalVisible(false)}
      >
        <View className="flex-1 bg-black/55 items-center justify-center p-5">
          <View className="w-full max-w-[460px] rounded-[26px] bg-white p-6 border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-[18px] font-black text-[#161514]">
                간편 로그인 · 계정 전환
              </Text>
              <Pressable
                onPress={() => setLoginModalVisible(false)}
                className="min-h-[40px] px-2 items-center justify-center"
              >
                <Feather name="x" size={18} color="#6E6A63" />
              </Pressable>
            </View>
            <Text className="text-xs text-[#6E6A63] mb-4 mwg-pretty">
              가입 설문 없이 1탭으로 계정을 전환해 Free 등급과 활동 포인트 무료 Pro 해금 / 유료 Pro 광고 면제 동작을 즉시 비교할 수 있습니다.
            </Text>
            <View className="gap-2.5">
              {DEMO_USERS.map((u) => {
                const selected = activeUserId === u.id;
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => {
                      setActiveUserId(u.id);
                      setLoginModalVisible(false);
                      showToast(`${u.nickname} 계정으로 전환했습니다.`);
                    }}
                    className={`min-h-[54px] px-4 py-3 rounded-2xl border flex-row items-center justify-between ${
                      selected
                        ? "bg-[#161514] border-[#161514]"
                        : "bg-[#FAF8F4] border-[#E6E3DC]"
                    }`}
                  >
                    <View>
                      <Text
                        className={`text-[14px] font-extrabold ${
                          selected ? "text-white" : "text-[#161514]"
                        }`}
                      >
                        {u.nickname}
                      </Text>
                      <Text
                        className={`text-xs mt-0.5 ${
                          selected ? "text-[#F5C26B]" : "text-[#6E6A63]"
                        }`}
                      >
                        {u.badge}
                      </Text>
                    </View>
                    {selected && (
                      <Feather name="check" size={16} color="#F5C26B" />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
