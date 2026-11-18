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

const EMOJI_OPTIONS: { key: EmojiKey; emoji: string; label: string }[] = [
  { key: "heart", emoji: "❤️", label: "공감" },
  { key: "fire", emoji: "🔥", label: "열정" },
  { key: "sparkle", emoji: "✨", label: "감성" },
  { key: "clap", emoji: "👏", label: "응원" },
];

interface SponsoredAdItem {
  id: string;
  brand: string;
  title: string;
  caption: string;
  image_url: string;
  tag_label: string;
  cta_label: string;
}

const SPONSORED_FEED_ADS: SponsoredAdItem[] = [
  {
    id: "sponsored-ad-1",
    brand: "성수 로스터리",
    title: "스페셜티 핸드드립 정기 구독 · 첫 달 30%",
    caption:
      "아침 루틴과 홈카페를 사랑하는 Lensi 유저를 위한 오늘의 스폰서 픽.",
    image_url:
      "https://images.unsplash.com/photo-1511920170033-f8396924c348?w=1080&auto=format&fit=crop&q=80",
    tag_label: "카페·일상 추천 스폰서",
    cta_label: "혜택 보기",
  },
  {
    id: "sponsored-ad-2",
    brand: "한강 러닝 클럽",
    title: "야간 러닝 리플렉티브 윈드브레이커 체험단",
    caption: "Lensi Pro 전환 시 모든 영역의 스폰서 카드가 비노출됩니다.",
    image_url:
      "https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=1080&auto=format&fit=crop&q=80",
    tag_label: "운동·루틴 추천 스폰서",
    cta_label: "체험단 보기",
  },
];

type DeckItem =
  | { id: string; kind: "upload_prompt" }
  | { id: string; kind: "curation"; card: CurationCard }
  | { id: string; kind: "sponsored"; ad: SponsoredAdItem };

export default function TodayCurationScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeUserId = useActiveUserId();

  const [dismissedDeckIds, setDismissedDeckIds] = useState<string[]>([]);
  const [showDetailDrawer, setShowDetailDrawer] = useState<boolean>(false);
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
  const [localReactions, setLocalReactions] = useState<
    Record<string, Record<EmojiKey, number>>
  >({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setDismissedDeckIds([]);
  }, [activeUserId]);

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
  }, [showDetailDrawer]);

  const { data: profile } = useQuery({
    queryKey: ["mvpProfile", activeUserId],
    queryFn: () => fetchMvpProfile(activeUserId),
  });

  const {
    data: cards = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["dailyCuration", activeUserId, "전체"],
    queryFn: () => fetchDailyCurationCards(activeUserId, "전체"),
  });

  const interactionMode: InteractionMode =
    profile?.preferences?.interaction_mode || "both";
  const swipeEnabled =
    interactionMode === "both" || interactionMode === "swipe";
  const buttonEnabled =
    interactionMode === "both" || interactionMode === "button";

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
      showToast("피드 광고가 OFF 되었습니다.");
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
      setCommentText("");
      setShowDetailDrawer(false);
      queryClient.invalidateQueries({ queryKey: ["mvpProfile", activeUserId] });
      queryClient.invalidateQueries({
        queryKey: ["dailyCuration", activeUserId],
      });
      queryClient.invalidateQueries({ queryKey: ["myArchive", activeUserId] });
      queryClient.invalidateQueries({ queryKey: ["userMatches", activeUserId] });

      if (res.auto_promoted_pro) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
        showToast("Lensi Pro 무료 혜택과 광고 면제가 해금되었습니다!");
      } else if (res.matched) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
        setMatchModalData({
          nickname: res.matched_nickname || vars.card.author_nickname,
          avatar: res.matched_avatar || vars.card.author_avatar,
          cardImage: vars.card.image_url,
        });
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
      setShowDetailDrawer(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {}
      );
      showToast("신고 및 차단 처리되었습니다.");
      queryClient.invalidateQueries({
        queryKey: ["dailyCuration", activeUserId],
      });
    },
  });

  const showFeedAd = shouldShowAd(profile, "feed_enabled");

  const deckItems = useMemo<DeckItem[]>(() => {
    const items: DeckItem[] = [];
    const dismissedSet = new Set(dismissedDeckIds);

    if (!dismissedSet.has("prompt-upload-card")) {
      items.push({ id: "prompt-upload-card", kind: "upload_prompt" });
    }

    cards.forEach((card, idx) => {
      if (!dismissedSet.has(card.id)) {
        items.push({ id: card.id, kind: "curation", card });
      }
      if (showFeedAd && idx === 1 && !dismissedSet.has(SPONSORED_FEED_ADS[0].id)) {
        items.push({
          id: SPONSORED_FEED_ADS[0].id,
          kind: "sponsored",
          ad: SPONSORED_FEED_ADS[0],
        });
      }
      if (showFeedAd && idx === 3 && !dismissedSet.has(SPONSORED_FEED_ADS[1].id)) {
        items.push({
          id: SPONSORED_FEED_ADS[1].id,
          kind: "sponsored",
          ad: SPONSORED_FEED_ADS[1],
        });
      }
    });

    return items;
  }, [cards, dismissedDeckIds, showFeedAd]);

  const currentItem = deckItems[0] || null;
  const nextItem = deckItems[1] || null;

  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const isAnimatingRef = useRef(false);
  const swipeEnabledRef = useRef(swipeEnabled);
  swipeEnabledRef.current = swipeEnabled;

  const triggerDeckAction = (action: "like" | "pass") => {
    if (!currentItem || isAnimatingRef.current || swipeMutation.isPending) {
      return;
    }
    isAnimatingRef.current = true;
    const itemSnapshot = currentItem;
    const commentSnapshot = commentText.trim();
    setActiveStamp(action);

    Animated.timing(pan, {
      toValue: { x: action === "like" ? 390 : -390, y: 22 },
      duration: 210,
      useNativeDriver: false,
    }).start(() => {
      pan.setValue({ x: 0, y: 0 });
      setActiveStamp(null);
      isAnimatingRef.current = false;

      if (itemSnapshot.kind === "curation") {
        setDismissedDeckIds((prev) => [...prev, itemSnapshot.id]);
        swipeMutation.mutate({
          card: itemSnapshot.card,
          action,
          comment: commentSnapshot || undefined,
        });
      } else if (itemSnapshot.kind === "upload_prompt") {
        setDismissedDeckIds((prev) => [...prev, itemSnapshot.id]);
        if (action === "like") {
          Haptics.selectionAsync().catch(() => {});
          router.push("/(tabs)/post");
        }
      } else if (itemSnapshot.kind === "sponsored") {
        setDismissedDeckIds((prev) => [...prev, itemSnapshot.id]);
        if (action === "like") {
          showToast(`${itemSnapshot.ad.brand} 스폰서 혜택을 확인했습니다.`);
        }
      }
    });
  };

  const triggerDeckActionRef = useRef(triggerDeckAction);
  triggerDeckActionRef.current = triggerDeckAction;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => {
        if (!swipeEnabledRef.current || isAnimatingRef.current) return false;
        return Math.abs(gs.dx) > 14 && Math.abs(gs.dx) > Math.abs(gs.dy);
      },
      onPanResponderMove: (_, gs) => {
        pan.setValue({ x: gs.dx, y: gs.dy * 0.3 });
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dx > 95) {
          triggerDeckActionRef.current("like");
        } else if (gs.dx < -95) {
          triggerDeckActionRef.current("pass");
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
    if (dismissedDeckIds.length === 0 || isAnimatingRef.current) return;
    Haptics.selectionAsync().catch(() => {});
    setDismissedDeckIds((prev) => prev.slice(0, -1));
    showToast("이전 카드를 다시 불러왔습니다.");
  };

  const handleStarButton = () => {
    if (!currentItem) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (currentItem.kind === "curation") {
      handleEmojiReact(currentItem.card, "sparkle");
      setShowDetailDrawer(true);
    } else if (currentItem.kind === "upload_prompt") {
      router.push("/(tabs)/post");
    } else {
      triggerDeckAction("like");
    }
  };

  const handleSendButton = () => {
    if (!currentItem) return;
    Haptics.selectionAsync().catch(() => {});
    if (currentItem.kind === "curation") {
      if (commentText.trim()) {
        triggerDeckAction("like");
      } else {
        setShowDetailDrawer((v) => !v);
      }
    } else if (currentItem.kind === "upload_prompt") {
      router.push("/(tabs)/post");
    } else {
      triggerDeckAction("like");
    }
  };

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
      // keep optimistic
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
    triggerDeckAction("like");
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

  const cardImageUri = currentItem
    ? currentItem.kind === "curation"
      ? currentItem.card.image_url
      : currentItem.kind === "sponsored"
      ? currentItem.ad.image_url
      : "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1080&auto=format&fit=crop&q=80"
    : "";

  const progressBars = deckItems.slice(0, 7);

  return (
    <View className="flex-1 bg-[#09090B]">
      {/* Floating Glass Toast */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center pointer-events-box-none">
          <View className="w-full max-w-[420px] glass-panel bg-[#18181D]/90 px-4 py-3 rounded-2xl border border-white/20 flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 mr-3">
              <Feather name="zap" size={15} color="#FF3B5C" />
              <Text className="text-white text-xs font-bold ml-2 flex-1">
                {toastMessage}
              </Text>
            </View>
            <Pressable
              onPress={() => setToastMessage(null)}
              className="min-h-[36px] px-2 items-center justify-center"
            >
              <Feather name="x" size={15} color="#A1A1AA" />
            </Pressable>
          </View>
        </View>
      )}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 112 }}
      >
        <View className="w-full max-w-[440px] self-center px-3 pt-4">
          {isLoading ? (
            <View className="h-[650px] rounded-[36px] glass-panel bg-[#141418] border border-white/15 items-center justify-center">
              <ActivityIndicator size="large" color="#FF3B5C" />
              <Text className="text-sm text-[#A1A1AA] mt-3 font-semibold">
                취향 카드를 불러오는 중...
              </Text>
            </View>
          ) : currentItem ? (
            <View className="relative">
              {/* Next Card Subtle Back Layer */}
              {nextItem && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 10,
                    left: 14,
                    right: 14,
                    bottom: -10,
                    transform: [{ scale: 0.96 }],
                    opacity: 0.45,
                    zIndex: 0,
                  }}
                  className="rounded-[36px] bg-[#141418] border border-white/10"
                />
              )}

              {/* Main Full-Bleed Liquid Glass Card */}
              <Animated.View
                key={currentItem.id}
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
                <View className="relative h-[650px] rounded-[36px] overflow-hidden border border-white/20 bg-[#121215]">
                  {/* Background Photo */}
                  <Image
                    source={{ uri: cardImageUri }}
                    className="absolute inset-0 w-full h-full"
                    resizeMode="cover"
                  />

                  {/* Top Gradient Overlay */}
                  <LinearGradient
                    colors={[
                      "rgba(9,9,11,0.78)",
                      "rgba(9,9,11,0.28)",
                      "transparent",
                    ]}
                    locations={[0, 0.55, 1]}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      paddingTop: 16,
                      paddingHorizontal: 16,
                      paddingBottom: 42,
                      zIndex: 15,
                    }}
                  >
                    {/* Top Row: Filter/Settings Orb | "For you" Pill | Boost/Account Orb */}
                    <View className="flex-row items-center justify-between">
                      <Pressable
                        onPress={() => router.push("/(tabs)/profile")}
                        className="w-11 h-11 rounded-full glass-orb bg-white/15 border border-white/25 items-center justify-center"
                      >
                        <Feather name="sliders" size={18} color="#FFFFFF" />
                      </Pressable>

                      <View className="px-4 py-2 rounded-full glass-pill bg-white/15 border border-white/30">
                        <Text className="text-[13px] font-bold text-white tracking-tight">
                          For you · 오늘
                        </Text>
                      </View>

                      <Pressable
                        onPress={() => setLoginModalVisible(true)}
                        className="w-11 h-11 rounded-full glass-orb bg-white/15 border border-white/25 items-center justify-center"
                      >
                        <Feather name="zap" size={18} color="#E879F9" />
                      </Pressable>
                    </View>

                    {/* Story / Deck Progress Dashes */}
                    <View className="flex-row items-center justify-center gap-1.5 mt-3">
                      {progressBars.map((item, idx) => (
                        <View
                          key={item.id}
                          className={`h-1 rounded-full ${
                            idx === 0 ? "w-6 bg-white" : "w-3.5 bg-white/30"
                          }`}
                        />
                      ))}
                    </View>
                  </LinearGradient>

                  {/* Live LIKE / PASS Glass Stamps */}
                  <Animated.View
                    pointerEvents="none"
                    style={{
                      opacity: activeStamp === "like" ? 1 : likeStampOpacity,
                      position: "absolute",
                      top: 108,
                      left: 24,
                      zIndex: 30,
                      transform: [{ rotate: "-10deg" }],
                    }}
                    className="px-4 py-2 rounded-2xl glass-pill bg-[#155E4B]/80 border-2 border-[#86EFAC]"
                  >
                    <Text className="text-[16px] font-black text-white tracking-wider">
                      {currentItem.kind === "upload_prompt"
                        ? "GO · 올리기"
                        : "LIKE · 공감"}
                    </Text>
                  </Animated.View>

                  <Animated.View
                    pointerEvents="none"
                    style={{
                      opacity: activeStamp === "pass" ? 1 : passStampOpacity,
                      position: "absolute",
                      top: 108,
                      right: 24,
                      zIndex: 30,
                      transform: [{ rotate: "10deg" }],
                    }}
                    className="px-4 py-2 rounded-2xl glass-pill bg-[#991B1B]/80 border-2 border-[#FCA5A5]"
                  >
                    <Text className="text-[16px] font-black text-white tracking-wider">
                      PASS · 넘기기
                    </Text>
                  </Animated.View>

                  {/* Bottom Gradient Scrim + Card Info + 5 Circular Liquid Glass Buttons */}
                  <LinearGradient
                    colors={[
                      "transparent",
                      "rgba(9,9,11,0.58)",
                      "rgba(9,9,11,0.94)",
                    ]}
                    locations={[0, 0.42, 1]}
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      paddingHorizontal: 18,
                      paddingTop: 72,
                      paddingBottom: 20,
                      zIndex: 20,
                    }}
                  >
                    {/* Card Title + Verified / Action Toggle Orb */}
                    <View className="flex-row items-center justify-between mb-1.5">
                      <View className="flex-row items-center flex-1 mr-3">
                        <Text className="text-[28px] font-black text-white tracking-tight">
                          {currentItem.kind === "curation"
                            ? currentItem.card.author_nickname
                            : currentItem.kind === "upload_prompt"
                            ? "오늘의 첫 기록"
                            : currentItem.ad.brand}
                        </Text>
                        <View className="ml-2">
                          <Feather
                            name={
                              currentItem.kind === "sponsored"
                                ? "tag"
                                : "check-circle"
                            }
                            size={19}
                            color={
                              currentItem.kind === "curation" &&
                              currentItem.card.author_plan === "pro"
                                ? "#60A5FA"
                                : "#F4F4F5"
                            }
                          />
                        </View>
                      </View>

                      <Pressable
                        onPress={() => setShowDetailDrawer((v) => !v)}
                        className="w-10 h-10 rounded-full glass-orb bg-white/15 border border-white/25 items-center justify-center"
                      >
                        <Feather
                          name={showDetailDrawer ? "chevron-down" : "arrow-up"}
                          size={18}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    </View>

                    {/* Metadata Line 1 */}
                    {currentItem.kind === "curation" && (
                      <View className="flex-row items-center flex-wrap gap-3 mb-1.5">
                        <View className="flex-row items-center">
                          <Feather name="clock" size={12} color="#D4D4D8" />
                          <Text className="text-xs font-semibold text-[#E4E4E7] ml-1">
                            {currentItem.card.hours_left}h left · 자동 삭제
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          <Feather name="compass" size={12} color="#86EFAC" />
                          <Text className="text-xs font-semibold text-[#E4E4E7] ml-1">
                            취향 매칭 {currentItem.card.match_score}%
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          <Feather name="award" size={12} color="#F5C26B" />
                          <Text className="text-xs font-semibold text-[#E4E4E7] ml-1">
                            연속 {currentItem.card.author_streak_days}일
                          </Text>
                        </View>
                      </View>
                    )}

                    {currentItem.kind === "upload_prompt" && (
                      <View className="flex-row items-center flex-wrap gap-3 mb-1.5">
                        <View className="flex-row items-center">
                          <Feather name="camera" size={12} color="#F5C26B" />
                          <Text className="text-xs font-semibold text-[#E4E4E7] ml-1">
                            이미지 필수 · N시간 후 자동 삭제 · 내 보관함 유지
                          </Text>
                        </View>
                      </View>
                    )}

                    {currentItem.kind === "sponsored" && (
                      <View className="flex-row items-center justify-between mb-1.5">
                        <View className="flex-row items-center">
                          <Feather name="tag" size={12} color="#F5C26B" />
                          <Text className="text-xs font-bold text-[#F5C26B] ml-1">
                            SPONSORED · {currentItem.ad.tag_label}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => toggleFeedAdsMutation.mutate()}
                          className="px-2.5 py-1 rounded-full glass-pill bg-white/15 border border-white/25"
                        >
                          <Text className="text-xs font-bold text-white">
                            광고 끄기
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {/* Caption + Translucent Glass Tag Pills */}
                    <Text
                      numberOfLines={2}
                      className="text-[15px] text-white/95 font-medium leading-5 mb-2.5 mwg-pretty"
                    >
                      {currentItem.kind === "curation"
                        ? currentItem.card.caption ||
                          "오늘의 일상 한 조각을 공유했어요."
                        : currentItem.kind === "upload_prompt"
                        ? "지금 눈앞의 순간을 사진 한 장으로 가볍게 올려볼까요? 하트나 오른쪽 스와이프로 바로 작성할 수 있어요."
                        : currentItem.ad.title}
                    </Text>

                    {currentItem.kind === "curation" && (
                      <View className="flex-row flex-wrap mb-3.5">
                        {(currentItem.card.tags || []).map((tag) => (
                          <View
                            key={tag.id}
                            className="mr-1.5 mb-1 px-2.5 py-1 rounded-full bg-white/15 border border-white/20"
                          >
                            <Text className="text-xs font-semibold text-white">
                              #{tag.name}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Expandable Liquid Glass Drawer: Emoji Reactions, 1-Line Comment & Report */}
                    {showDetailDrawer && currentItem.kind === "curation" && (
                      <View className="glass-panel bg-[#18181D]/85 border border-white/20 rounded-2xl p-3 mb-3.5">
                        <View className="flex-row items-center justify-between gap-1.5 mb-2.5">
                          {EMOJI_OPTIONS.map((item) => {
                            const counts =
                              localReactions[currentItem.card.id] ||
                              currentItem.card.reactions_json;
                            return (
                              <Pressable
                                key={item.key}
                                onPress={() =>
                                  handleEmojiReact(currentItem.card, item.key)
                                }
                                className="flex-1 min-h-[40px] rounded-xl bg-white/10 border border-white/15 flex-row items-center justify-center"
                              >
                                <Text className="text-[13px]">{item.emoji}</Text>
                                <Text className="text-xs font-bold text-white ml-1">
                                  {counts?.[item.key] ?? 0}
                                </Text>
                              </Pressable>
                            );
                          })}
                          <Pressable
                            onPress={() => setReportModalCard(currentItem.card)}
                            className="min-h-[40px] px-2.5 rounded-xl bg-white/10 border border-white/15 items-center justify-center"
                          >
                            <Feather name="flag" size={14} color="#FCA5A5" />
                          </Pressable>
                        </View>

                        <View className="min-h-[42px] flex-row items-center bg-black/35 border border-white/15 rounded-xl px-3">
                          <TextInput
                            ref={commentInputRef}
                            value={commentText}
                            onChangeText={setCommentText}
                            onKeyPress={handleCommentKeyPress}
                            placeholder="한 줄 공감 댓글 남기기 (Enter 전송)"
                            placeholderTextColor="#A1A1AA"
                            className="flex-1 text-[13px] text-white py-1.5"
                          />
                        </View>
                      </View>
                    )}

                    {/* 5 Circular Liquid Glass Action Buttons (Reference Tinder Glass Layout) */}
                    {buttonEnabled ? (
                      <View className="flex-row items-center justify-between px-1 mt-1">
                        {/* 1. Rewind */}
                        <Pressable
                          onPress={handleRewind}
                          disabled={dismissedDeckIds.length === 0}
                          className={`w-12 h-12 rounded-full glass-orb bg-white/12 border border-white/25 items-center justify-center ${
                            dismissedDeckIds.length === 0 ? "opacity-45" : ""
                          }`}
                        >
                          <Feather name="rotate-ccw" size={19} color="#E4E4E7" />
                        </Pressable>

                        {/* 2. Pass (Large White X) */}
                        <Pressable
                          onPress={() => triggerDeckAction("pass")}
                          disabled={swipeMutation.isPending}
                          className="w-16 h-16 rounded-full glass-orb bg-white/15 border border-white/30 items-center justify-center"
                        >
                          <Feather name="x" size={30} color="#FFFFFF" />
                        </Pressable>

                        {/* 3. Super Star Reaction */}
                        <Pressable
                          onPress={handleStarButton}
                          className="w-12 h-12 rounded-full glass-orb bg-white/12 border border-white/25 items-center justify-center"
                        >
                          <Feather name="star" size={20} color="#93C5FD" />
                        </Pressable>

                        {/* 4. Like (Large Vibrant Coral/Crimson Heart) */}
                        <Pressable
                          onPress={() => triggerDeckAction("like")}
                          disabled={swipeMutation.isPending}
                          className="w-16 h-16 rounded-full glass-orb bg-white/15 border border-white/30 items-center justify-center"
                        >
                          <Feather name="heart" size={28} color="#FF3B5C" />
                        </Pressable>

                        {/* 5. Send / Comment */}
                        <Pressable
                          onPress={handleSendButton}
                          className="w-12 h-12 rounded-full glass-orb bg-white/12 border border-white/25 items-center justify-center"
                        >
                          <Feather name="send" size={19} color="#93C5FD" />
                        </Pressable>
                      </View>
                    ) : (
                      <View className="py-2.5 px-4 rounded-full glass-pill bg-white/10 border border-white/20 items-center">
                        <Text className="text-xs font-bold text-white/90">
                          스와이프 전용 모드 · ← 넘기기 / 공감 →
                        </Text>
                      </View>
                    )}
                  </LinearGradient>
                </View>
              </Animated.View>
            </View>
          ) : (
            /* Deck Exhausted Dark Glass Card */
            <View className="h-[650px] p-8 rounded-[36px] glass-panel bg-[#141418] border border-white/15 items-center justify-center">
              <View className="w-16 h-16 rounded-full glass-orb bg-white/15 border border-white/25 items-center justify-center mb-5">
                <Feather name="check-circle" size={28} color="#86EFAC" />
              </View>
              <Text className="text-[20px] font-black text-white text-center">
                오늘 추천된 휘발성 카드를 모두 확인했어요
              </Text>
              <Text className="text-[14px] text-[#A1A1AA] text-center mt-2 leading-6 mwg-pretty">
                기록한 반응이 다음 큐레이션 알고리즘에 즉시 반영되었습니다.
              </Text>
              <View className="w-full gap-3 mt-7">
                <Pressable
                  onPress={async () => {
                    await resetDemoSwipes(activeUserId);
                    setDismissedDeckIds([]);
                    await refetch();
                    showToast("새 추천 덱을 불러왔습니다.");
                  }}
                  className="min-h-[52px] rounded-full glass-pill bg-white/20 border border-white/30 flex-row items-center justify-center"
                >
                  <Feather name="refresh-cw" size={16} color="#FFFFFF" />
                  <Text className="text-white text-[14px] font-extrabold ml-2">
                    추천 덱 다시 받기
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push("/(tabs)/post")}
                  className="min-h-[52px] rounded-full bg-[#FF3B5C] flex-row items-center justify-center"
                >
                  <Feather name="plus" size={17} color="#FFFFFF" />
                  <Text className="text-white text-[14px] font-extrabold ml-2">
                    새 일상 사진 올리기
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Mutual Match Celebration Dark Glass Modal */}
      <Modal
        visible={Boolean(matchModalData)}
        transparent
        animationType="fade"
        onRequestClose={() => setMatchModalData(null)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center p-5">
          <View className="w-full max-w-[420px] rounded-[32px] glass-panel bg-[#141418]/95 p-6 border border-white/20 items-center">
            <View className="px-3 py-1 rounded-full bg-[#155E4B]/40 border border-[#86EFAC]/40 mb-3">
              <Text className="text-xs font-extrabold text-[#86EFAC]">
                MUTUAL MATCH
              </Text>
            </View>
            {matchModalData && (
              <>
                <Image
                  source={{ uri: matchModalData.avatar }}
                  className="w-20 h-20 rounded-full border-2 border-[#FF3B5C] mb-3"
                />
                <Text className="text-[20px] font-black text-white text-center">
                  {matchModalData.nickname}님과 서로 공감했어요!
                </Text>
                <Text className="text-[14px] text-[#A1A1AA] text-center mt-2 leading-5 mwg-pretty">
                  1:1 실시간 채팅방이 열렸습니다.
                </Text>
                <View className="w-full gap-2.5 mt-5">
                  <Pressable
                    onPress={() => {
                      setMatchModalData(null);
                      router.push("/(tabs)/profile");
                    }}
                    className="min-h-[48px] rounded-full bg-[#FF3B5C] items-center justify-center flex-row"
                  >
                    <Feather name="message-circle" size={16} color="#FFFFFF" />
                    <Text className="text-white text-[14px] font-extrabold ml-2">
                      1:1 채팅 바로가기
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setMatchModalData(null)}
                    className="min-h-[44px] rounded-full glass-pill bg-white/10 items-center justify-center"
                  >
                    <Text className="text-xs font-bold text-[#E4E4E7]">
                      계속 카드 둘러보기
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Report & Block Dark Glass Modal */}
      <Modal
        visible={Boolean(reportModalCard)}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalCard(null)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center p-5">
          <View className="w-full max-w-[420px] rounded-[28px] glass-panel bg-[#141418]/95 p-6 border border-white/20">
            <Text className="text-[17px] font-extrabold text-white mb-1">
              카드 신고 및 작성자 차단
            </Text>
            <Text className="text-xs text-[#A1A1AA] mb-4">
              신고된 카드와 작성자는 즉시 피드에서 제외됩니다.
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
                    className="min-h-[46px] px-4 rounded-2xl bg-white/10 border border-white/15 justify-center"
                  >
                    <Text className="text-[14px] font-bold text-white">
                      {reason}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setReportModalCard(null)}
                  className="min-h-[44px] mt-1 rounded-2xl items-center justify-center"
                >
                  <Text className="text-xs font-bold text-[#A1A1AA]">취소</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Quick Account Switch Dark Glass Modal */}
      <Modal
        visible={loginModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLoginModalVisible(false)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center p-5">
          <View className="w-full max-w-[420px] rounded-[28px] glass-panel bg-[#141418]/95 p-6 border border-white/20">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-[18px] font-black text-white">
                계정 전환 · 등급 테스트
              </Text>
              <Pressable
                onPress={() => setLoginModalVisible(false)}
                className="min-h-[40px] px-2 items-center justify-center"
              >
                <Feather name="x" size={18} color="#A1A1AA" />
              </Pressable>
            </View>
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
                        ? "bg-[#FF3B5C]/20 border-[#FF3B5C]"
                        : "bg-white/10 border-white/15"
                    }`}
                  >
                    <View>
                      <Text className="text-[14px] font-extrabold text-white">
                        {u.nickname}
                      </Text>
                      <Text className="text-xs mt-0.5 text-[#A1A1AA]">
                        {u.badge}
                      </Text>
                    </View>
                    {selected && (
                      <Feather name="check" size={16} color="#FF3B5C" />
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
