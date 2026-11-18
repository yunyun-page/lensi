import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  TextInput,
  Modal,
  Switch,
  Platform,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import {
  CardVisibility,
  ChatMessage,
  DEMO_USERS,
  InteractionMode,
  LensiPreferences,
  MatchThread,
  claimFreeProByActivity,
  fetchMatchMessages,
  fetchMvpProfile,
  fetchMyArchiveAndScores,
  fetchUserMatches,
  sendMatchChatMessage,
  setActiveUserId,
  shouldShowAd,
  switchToFreePlan,
  updateMvpProfile,
  upgradeToPaidPro,
  useActiveUserId,
} from "../../lib/lensiMvpApi";
import { supabase } from "../../lib/supabase";

type SubTab = "chat" | "archive" | "settings";

export default function ConnectionsArchiveSettingsScreen() {
  const queryClient = useQueryClient();
  const activeUserId = useActiveUserId();

  const [subTab, setSubTab] = useState<SubTab>("chat");
  const [selectedMatch, setSelectedMatch] = useState<MatchThread | null>(null);
  const [chatDraft, setChatDraft] = useState<string>("");
  const [archiveFilter, setArchiveFilter] = useState<"all" | "active" | "expired">(
    "all"
  );
  const [paywallVisible, setPaywallVisible] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // IME-safe enter submit for 1:1 chat box
  const chatInputRef = useRef<TextInput>(null);
  const lastCompositionEndRef = useRef<number>(0);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = chatInputRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;
    const onCompositionEnd = () => {
      lastCompositionEndRef.current = Date.now();
    };
    node.addEventListener("compositionend", onCompositionEnd);
    return () => node.removeEventListener("compositionend", onCompositionEnd);
  }, [selectedMatch?.id, subTab]);

  const { data: profile } = useQuery({
    queryKey: ["mvpProfile", activeUserId],
    queryFn: () => fetchMvpProfile(activeUserId),
  });

  const { data: matches = [] } = useQuery({
    queryKey: ["userMatches", activeUserId],
    queryFn: () => fetchUserMatches(activeUserId),
  });

  useEffect(() => {
    if (matches.length > 0 && !selectedMatch) {
      setSelectedMatch(matches[0]);
    } else if (
      matches.length > 0 &&
      selectedMatch &&
      !matches.some((m) => m.id === selectedMatch.id)
    ) {
      setSelectedMatch(matches[0]);
    } else if (matches.length === 0) {
      setSelectedMatch(null);
    }
  }, [matches, activeUserId]);

  const { data: messages = [] } = useQuery({
    queryKey: ["matchMessages", selectedMatch?.id],
    queryFn: () =>
      selectedMatch ? fetchMatchMessages(selectedMatch.id) : Promise.resolve([]),
    enabled: Boolean(selectedMatch?.id),
  });

  // Supabase Realtime subscription on messages table
  useEffect(() => {
    if (!selectedMatch?.id) return;
    const matchId = selectedMatch.id;
    const channel = supabase
      .channel(`room-messages-${matchId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `match_id=eq.${matchId}`,
        },
        (payload) => {
          const incoming = payload.new as ChatMessage;
          queryClient.setQueryData<ChatMessage[]>(
            ["matchMessages", matchId],
            (prev = []) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, incoming];
            }
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedMatch?.id]);

  const { data: archiveData } = useQuery({
    queryKey: ["myArchive", activeUserId],
    queryFn: () => fetchMyArchiveAndScores(activeUserId),
  });

  const sendMessageMutation = useMutation({
    mutationFn: () => {
      if (!selectedMatch) throw new Error("채팅 상대를 선택해 주세요.");
      return sendMatchChatMessage(selectedMatch.id, activeUserId, chatDraft);
    },
    onSuccess: (msg) => {
      setChatDraft("");
      queryClient.setQueryData<ChatMessage[]>(
        ["matchMessages", msg.match_id],
        (prev = []) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg])
      );
    },
  });

  const prefsMutation = useMutation({
    mutationFn: async (nextPrefs: LensiPreferences) =>
      updateMvpProfile(activeUserId, { preferences: nextPrefs }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["mvpProfile", activeUserId], updated);
      queryClient.invalidateQueries({
        queryKey: ["dailyCuration", activeUserId],
      });
      Haptics.selectionAsync().catch(() => {});
    },
  });

  const isPro = profile?.plan === "pro";
  const showChatAd = shouldShowAd(profile, "chat_enabled");
  const activityPoints = profile?.activity_points ?? 245;
  const progressPct = Math.min(100, Math.round((activityPoints / 300) * 100));

  const updatePrefField = <K extends keyof LensiPreferences>(
    key: K,
    value: LensiPreferences[K]
  ) => {
    if (!profile) return;
    prefsMutation.mutate({
      ...profile.preferences,
      [key]: value,
    });
  };

  const updateAdSlot = (
    slot: keyof LensiPreferences["ads"],
    enabled: boolean
  ) => {
    if (!profile) return;
    prefsMutation.mutate({
      ...profile.preferences,
      ads: {
        ...profile.preferences.ads,
        [slot]: enabled,
      },
    });
  };

  const filteredArchiveCards = useMemo(() => {
    const all = archiveData?.cards || [];
    if (archiveFilter === "active") return all.filter((c) => !c.is_expired);
    if (archiveFilter === "expired") return all.filter((c) => c.is_expired);
    return all;
  }, [archiveData?.cards, archiveFilter]);

  const handleChatKeyPress = (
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
    e.preventDefault?.();
    if (chatDraft.trim() && !sendMessageMutation.isPending) {
      sendMessageMutation.mutate();
    }
  };

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {toastMsg && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center pointer-events-box-none">
          <View className="w-full max-w-[680px] bg-[#161514] px-4 py-3 rounded-2xl flex-row items-center shadow-lg">
            <Feather name="check-circle" size={16} color="#F5C26B" />
            <Text className="text-white text-xs font-bold ml-2">{toastMsg}</Text>
          </View>
        </View>
      )}

      {/* Header + 3 Sub-Tabs */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-10 pb-3 px-4">
          <View className="flex-row items-center justify-between mb-3 flex-wrap gap-2">
            <View className="flex-row items-center">
              <Image
                source={{
                  uri:
                    profile?.avatar_url ||
                    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200",
                }}
                className="w-11 h-11 rounded-full bg-[#EFECE4] border border-[#E6E3DC]"
              />
              <View className="ml-3">
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-[18px] font-black text-[#161514]">
                    {profile?.nickname || "지훈 · 성수"}
                  </Text>
                  <View
                    className={`px-2 py-0.5 rounded-full ${
                      isPro ? "bg-[#161514]" : "bg-[#FAF8F4] border border-[#E6E3DC]"
                    }`}
                  >
                    <Text
                      className={`text-xs font-extrabold ${
                        isPro ? "text-[#F5C26B]" : "text-[#6E6A63]"
                      }`}
                    >
                      {isPro
                        ? profile?.pro_source === "activity"
                          ? "PRO (활동무료)"
                          : "PRO 구독"
                        : "FREE"}
                    </Text>
                  </View>
                </View>
                <Text className="text-xs text-[#6E6A63] mt-0.5">
                  연속 {profile?.streak_days ?? 5}일 · 활동 포인트{" "}
                  {activityPoints} pt
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => setPaywallVisible(true)}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#161514] flex-row items-center justify-center"
            >
              <Feather name="award" size={14} color="#F5C26B" />
              <Text className="text-white text-xs font-extrabold ml-1.5">
                {isPro ? "Pro 혜택 보기" : "Lensi Pro 안내"}
              </Text>
            </Pressable>
          </View>

          <View className="flex-row bg-[#F6F4EF] p-1 rounded-xl border border-[#E6E3DC]">
            {[
              { key: "chat" as SubTab, label: `1:1 채팅 (${matches.length})`, icon: "message-circle" as const },
              {
                key: "archive" as SubTab,
                label: `내 보관함 (${archiveData?.cards?.length || 0})`,
                icon: "archive" as const,
              },
              { key: "settings" as SubTab, label: "포인트 · 설정", icon: "sliders" as const },
            ].map((t) => {
              const active = subTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => setSubTab(t.key)}
                  className={`flex-1 min-h-[42px] px-2 rounded-lg flex-row items-center justify-center ${
                    active ? "bg-[#161514]" : "bg-transparent"
                  }`}
                >
                  <Feather
                    name={t.icon}
                    size={13}
                    color={active ? "#F5C26B" : "#6E6A63"}
                  />
                  <Text
                    className={`text-xs font-extrabold ml-1.5 ${
                      active ? "text-white" : "text-[#6E6A63]"
                    }`}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-4">
          {/* ================= SUBTAB 1: 1:1 REALTIME CHAT ================= */}
          {subTab === "chat" && (
            <View>
              {/* Conditional Chat Ad Banner (PRD 4.5) */}
              {showChatAd ? (
                <View className="mb-3.5 p-3.5 rounded-2xl bg-white border border-[#E6E3DC] flex-row items-center justify-between">
                  <View className="flex-1 mr-3">
                    <Text className="text-xs font-extrabold text-[#C25E00]">
                      AD · 1:1 채팅 슬림 배너
                    </Text>
                    <Text className="text-xs text-[#161514] font-semibold mt-0.5">
                      무료 등급 전용 배너입니다. Pro 해금 또는 채팅 광고 OFF 시 즉시 사라집니다.
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => updateAdSlot("chat_enabled", false)}
                    className="min-h-[38px] px-3 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] justify-center"
                  >
                    <Text className="text-xs font-bold text-[#6E6A63]">
                      채팅 광고 끄기
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View className="mb-3.5 px-3.5 py-2 rounded-xl bg-[#E6F4EF] border border-[#BCE3D6] flex-row items-center">
                  <Feather name="shield" size={13} color="#155E4B" />
                  <Text className="text-xs font-bold text-[#155E4B] ml-2">
                    {isPro
                      ? "Lensi Pro 등급 혜택으로 채팅 광고가 100% 면제되었습니다."
                      : "사용자 설정에 의해 채팅 광고가 OFF 상태입니다."}
                  </Text>
                </View>
              )}

              {/* Matched Connections Strip */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mb-4"
              >
                {matches.map((m) => {
                  const selected = selectedMatch?.id === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => setSelectedMatch(m)}
                      className={`mr-2.5 p-3 rounded-2xl border flex-row items-center ${
                        selected
                          ? "bg-[#161514] border-[#161514]"
                          : "bg-white border-[#E6E3DC]"
                      }`}
                    >
                      <Image
                        source={{ uri: m.partner_avatar }}
                        className="w-10 h-10 rounded-full border border-[#E6E3DC]"
                      />
                      <View className="ml-2.5">
                        <Text
                          className={`text-[13px] font-extrabold ${
                            selected ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {m.partner_nickname}
                        </Text>
                        <Text
                          className={`text-xs ${
                            selected ? "text-[#F5C26B]" : "text-[#6E6A63]"
                          }`}
                        >
                          상호 공감 매칭
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {selectedMatch ? (
                <View className="rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden">
                  {/* Origin Card Context Banner */}
                  {selectedMatch.origin_card_image && (
                    <View className="p-3.5 bg-[#FAF8F4] border-b border-[#E6E3DC] flex-row items-center">
                      <Image
                        source={{ uri: selectedMatch.origin_card_image }}
                        className="w-12 h-12 rounded-xl"
                      />
                      <View className="ml-3 flex-1">
                        <Text className="text-xs font-bold text-[#C25E00]">
                          매칭이 시작된 일상 카드 · Supabase Realtime 연결됨
                        </Text>
                        <Text
                          numberOfLines={1}
                          className="text-xs font-semibold text-[#161514] mt-0.5"
                        >
                          {selectedMatch.origin_card_caption ||
                            "서로 공감을 표시해 연결되었어요"}
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Chat Messages List */}
                  <View className="p-4 gap-2.5 min-h-[240px]">
                    {messages.map((msg) => {
                      const isMine = msg.sender_id === activeUserId;
                      return (
                        <View
                          key={msg.id}
                          className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl ${
                            isMine
                              ? "self-end bg-[#161514]"
                              : "self-start bg-[#FAF8F4] border border-[#E6E3DC]"
                          }`}
                        >
                          <Text
                            className={`text-[14px] leading-5 ${
                              isMine ? "text-white" : "text-[#161514]"
                            }`}
                          >
                            {msg.content}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {/* Chat Composer */}
                  <View className="p-3 border-t border-[#E6E3DC] flex-row items-center gap-2 bg-[#FAF8F4]">
                    <TextInput
                      ref={chatInputRef}
                      value={chatDraft}
                      onChangeText={setChatDraft}
                      onKeyPress={handleChatKeyPress}
                      placeholder="매칭된 상대에게 메시지 보내기..."
                      placeholderTextColor="#8C877E"
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E6E3DC] text-[14px] text-[#161514]"
                    />
                    <Pressable
                      onPress={() => sendMessageMutation.mutate()}
                      disabled={!chatDraft.trim() || sendMessageMutation.isPending}
                      className="min-h-[44px] px-4 rounded-xl bg-[#161514] items-center justify-center"
                    >
                      <Feather name="send" size={16} color="#F5C26B" />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
                  <Text className="text-[16px] font-bold text-[#161514]">
                    아직 상호 공감 매칭이 없어요
                  </Text>
                  <Text className="text-xs text-[#6E6A63] mt-1.5 text-center">
                    오늘 탭에서 마음에 드는 일상 카드에 LIKE 공명을 보내보세요!
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* ================= SUBTAB 2: ARCHIVE & TAG SCORES ================= */}
          {subTab === "archive" && (
            <View>
              {/* Tag Affinity Summary */}
              <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
                <Text className="text-[15px] font-extrabold text-[#161514] mb-1">
                  내 계층형 태그 알고리즘 점수표
                </Text>
                <Text className="text-xs text-[#6E6A63] mb-3">
                  업로드(+3점), LIKE(+1점), PASS(-0.5점)가 쌓여 오늘의 큐레이션 70% 맞춤 비중을 결정합니다.
                </Text>
                <View className="flex-row flex-wrap">
                  {(archiveData?.tagScores || []).slice(0, 8).map((ts) => (
                    <View
                      key={ts.tag_id}
                      className="mr-2 mb-2 px-3 py-1.5 rounded-full bg-[#FAF8F4] border border-[#E6E3DC]"
                    >
                      <Text className="text-xs font-bold text-[#161514]">
                        #{ts.name}{" "}
                        <Text className="text-[#C25E00]">
                          {ts.score >= 0 ? `+${ts.score}` : ts.score}
                        </Text>
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Archive Filter Bar */}
              <View className="flex-row items-center justify-between mb-3">
                <View className="flex-row gap-2">
                  {[
                    { key: "all" as const, label: "전체 기록" },
                    { key: "active" as const, label: "피드 노출 중" },
                    { key: "expired" as const, label: "만료 보관함" },
                  ].map((f) => {
                    const active = archiveFilter === f.key;
                    return (
                      <Pressable
                        key={f.key}
                        onPress={() => setArchiveFilter(f.key)}
                        className={`min-h-[40px] px-3.5 rounded-full border items-center justify-center ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-white border-[#E6E3DC]"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-white" : "text-[#6E6A63]"
                          }`}
                        >
                          {f.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text className="text-xs font-bold text-[#155E4B]">
                  {isPro ? "영구 아카이브 (Pro)" : "최근 30일 보관 (Free)"}
                </Text>
              </View>

              {/* Cards List */}
              <View className="gap-3.5">
                {filteredArchiveCards.map((card) => (
                  <View
                    key={card.id}
                    className="rounded-[22px] bg-white border border-[#E6E3DC] overflow-hidden"
                  >
                    <View className="flex-row p-3.5">
                      <Image
                        source={{ uri: card.image_url }}
                        className="w-24 h-24 rounded-2xl bg-[#161514]"
                      />
                      <View className="ml-3.5 flex-1">
                        <View className="flex-row items-center flex-wrap gap-1.5 mb-1">
                          <View
                            className={`px-2.5 py-0.5 rounded-full ${
                              card.is_expired
                                ? "bg-[#EFECE4]"
                                : "bg-[#E6F4EF] border border-[#BCE3D6]"
                            }`}
                          >
                            <Text
                              className={`text-xs font-extrabold ${
                                card.is_expired
                                  ? "text-[#6E6A63]"
                                  : "text-[#155E4B]"
                              }`}
                            >
                              {card.is_expired
                                ? "만료됨 · 타인 피드 삭제됨"
                                : `${card.hours_left}h left · 노출 중`}
                            </Text>
                          </View>
                          <Text className="text-xs font-semibold text-[#C25E00]">
                            {card.visibility}
                          </Text>
                        </View>
                        <Text className="text-[14px] font-bold text-[#161514] leading-5">
                          {card.caption || "캡션 없음"}
                        </Text>
                        <View className="flex-row flex-wrap mt-2">
                          {card.tags.map((t) => (
                            <Text
                              key={t.id}
                              className="text-xs font-semibold text-[#6E6A63] mr-2"
                            >
                              #{t.name}
                            </Text>
                          ))}
                        </View>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* ================= SUBTAB 3: ACTIVITY POINTS, PREFERENCES & ADS ================= */}
          {subTab === "settings" && profile && (
            <View className="gap-4">
              {/* Activity Points & Pro Free Unlock Card */}
              <View className="p-5 rounded-[24px] bg-[#161514]">
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-xs font-extrabold text-[#F5C26B] uppercase tracking-wider">
                    ACTIVITY POINTS · FREE PRO
                  </Text>
                  <Text className="text-xs font-bold text-[#E6E3DC]">
                    {activityPoints} / 300 pt ({progressPct}%)
                  </Text>
                </View>

                <Text className="text-white text-[18px] font-black">
                  {isPro
                    ? profile.pro_source === "activity"
                      ? "활동 포인트로 Lensi Pro 무료 사용 중"
                      : "Lensi Pro 유료 구독 활성화 중"
                    : `Pro 무료 해금까지 ${Math.max(
                        0,
                        300 - activityPoints
                      )} pt 남았어요`}
                </Text>

                {/* Progress Bar */}
                <View className="w-full h-3 rounded-full bg-[#2C2A27] mt-3 overflow-hidden">
                  <View
                    style={{ width: `${progressPct}%` }}
                    className="h-full rounded-full bg-[#F5C26B]"
                  />
                </View>

                <Text className="text-xs text-[#C8C3B8] mt-2.5 leading-5">
                  업로드 +10pt · 스와이프 +5pt · 한줄댓글 +8pt · 7일 스트릭 +20pt. 300 pt 도달 시 자동으로 30일간 Pro 부여 + 피드/채팅/알림 광고 100% 면제 + 큐레이션 상단 과노출 부스트!
                </Text>

                <View className="flex-row flex-wrap gap-2 mt-4">
                  {!isPro ? (
                    <Pressable
                      onPress={async () => {
                        const updated = await claimFreeProByActivity(activeUserId);
                        queryClient.setQueryData(
                          ["mvpProfile", activeUserId],
                          updated
                        );
                        showToast(
                          "300 pt 달성 무료 Pro가 해금되었습니다! 모든 광고가 자동 면제됩니다."
                        );
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#F5C26B] items-center justify-center"
                    >
                      <Text className="text-[#161514] text-xs font-extrabold">
                        300 pt 달성 Pro 무료 해금 체험
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={async () => {
                        const updated = await switchToFreePlan(activeUserId);
                        queryClient.setQueryData(
                          ["mvpProfile", activeUserId],
                          updated
                        );
                        showToast("테스트를 위해 Free 등급(245 pt)으로 전환했습니다.");
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#262422] items-center justify-center"
                    >
                      <Text className="text-[#E6E3DC] text-xs font-bold">
                        Free 등급으로 전환 (광고 ON/OFF 테스트)
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {/* Per-Slot Ad Control (PRD 4.5) */}
              <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC]">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-[16px] font-extrabold text-[#161514]">
                    영역별 광고 노출 설정 (ON / OFF)
                  </Text>
                  {isPro && (
                    <View className="px-2.5 py-1 rounded-full bg-[#E6F4EF]">
                      <Text className="text-xs font-extrabold text-[#155E4B]">
                        Pro 전체 광고 면제됨
                      </Text>
                    </View>
                  )}
                </View>
                <Text className="text-xs text-[#6E6A63] mb-3">
                  {isPro
                    ? "현재 Pro 등급이므로 아래 스위치 상태와 무관하게 피드·채팅·알림 광고가 100% 비노출됩니다."
                    : "무료 등급에서도 피드·1:1 채팅·앱 알림 광고를 영역별로 직접 끄거나 켤 수 있습니다."}
                </Text>

                {[
                  {
                    key: "feed_enabled" as const,
                    title: "피드 스폰서 카드 광고",
                    sub: "오늘 큐레이션 카드 하단 스폰서 카드 (기본 ON)",
                  },
                  {
                    key: "chat_enabled" as const,
                    title: "1:1 채팅 슬림 배너 광고",
                    sub: "채팅방 상단 슬림 배너 (기본 ON)",
                  },
                  {
                    key: "push_enabled" as const,
                    title: "앱 알림(혜택 푸시) 광고",
                    sub: "사용자 선택 알림 광고 (기본 OFF)",
                  },
                ].map((slot) => (
                  <View
                    key={slot.key}
                    className="py-2.5 border-t border-[#F1EFE9] flex-row items-center justify-between"
                  >
                    <View className="flex-1 mr-3">
                      <Text className="text-[14px] font-bold text-[#161514]">
                        {slot.title}
                      </Text>
                      <Text className="text-xs text-[#6E6A63]">{slot.sub}</Text>
                    </View>
                    <Switch
                      value={Boolean(profile.preferences.ads[slot.key])}
                      onValueChange={(v) => updateAdSlot(slot.key, v)}
                      disabled={isPro}
                      trackColor={{ false: "#D1CDC3", true: "#C25E00" }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                ))}
              </View>

              {/* Full User Preferences Editor */}
              <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC]">
                <Text className="text-[16px] font-extrabold text-[#161514] mb-3">
                  큐레이션 · 업로드 기본 설정 (Preferences)
                </Text>

                <Text className="text-xs font-bold text-[#6E6A63] mb-1.5">
                  조작 방식 (모두 무료)
                </Text>
                <View className="flex-row gap-2 mb-3.5">
                  {(
                    [
                      { key: "both", label: "둘 다 (하이브리드)" },
                      { key: "swipe", label: "스와이프 전용" },
                      { key: "button", label: "버튼 전용" },
                    ] as { key: InteractionMode; label: string }[]
                  ).map((opt) => {
                    const active = profile.preferences.interaction_mode === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => updatePrefField("interaction_mode", opt.key)}
                        className={`flex-1 min-h-[42px] px-2 rounded-xl border items-center justify-center ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="text-xs font-bold text-[#6E6A63] mb-1.5">
                  일일 큐레이션 노출 한도 (Free 최대 10장 · Pro 20장/무제한)
                </Text>
                <View className="flex-row flex-wrap gap-2 mb-3.5">
                  {[
                    { limit: 5, label: "5장", proOnly: false },
                    { limit: 10, label: "10장", proOnly: false },
                    { limit: 20, label: "20장 (Pro)", proOnly: true },
                    { limit: 100, label: "무제한 (Pro)", proOnly: true },
                  ].map((opt) => {
                    const locked = opt.proOnly && !isPro;
                    const active = profile.preferences.daily_limit === opt.limit;
                    return (
                      <Pressable
                        key={opt.limit}
                        onPress={() =>
                          locked
                            ? setPaywallVisible(true)
                            : updatePrefField("daily_limit", opt.limit)
                        }
                        className={`min-h-[42px] px-3.5 rounded-xl border flex-row items-center justify-center ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : locked
                            ? "bg-[#F6F4EF] border-[#E6E3DC] opacity-70"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        {locked && <Feather name="lock" size={11} color="#C25E00" />}
                        <Text
                          className={`text-xs font-bold ${locked ? "ml-1" : ""} ${
                            active ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="text-xs font-bold text-[#6E6A63] mb-1.5">
                  기본 삭제 시간 & 공개 범위
                </Text>
                <View className="flex-row flex-wrap gap-2 mb-3.5">
                  {[6, 12, 24, 48, 72].map((h) => {
                    const locked = h > 24 && !isPro;
                    const active = profile.preferences.default_ttl_hours === h;
                    return (
                      <Pressable
                        key={h}
                        onPress={() =>
                          locked
                            ? setPaywallVisible(true)
                            : updatePrefField("default_ttl_hours", h)
                        }
                        className={`min-h-[40px] px-3 rounded-xl border flex-row items-center ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        {locked && <Feather name="lock" size={11} color="#C25E00" />}
                        <Text
                          className={`text-xs font-bold ${locked ? "ml-1" : ""} ${
                            active ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {h}h
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View className="flex-row flex-wrap gap-2 mb-3.5">
                  {(
                    [
                      { key: "public", label: "전체 공개", proOnly: false },
                      { key: "private", label: "나만 보기", proOnly: false },
                      { key: "group", label: "태그 그룹 (Pro)", proOnly: true },
                      { key: "connections", label: "연결 친구 (Pro)", proOnly: true },
                    ] as { key: CardVisibility; label: string; proOnly: boolean }[]
                  ).map((v) => {
                    const locked = v.proOnly && !isPro;
                    const active = profile.preferences.default_visibility === v.key;
                    return (
                      <Pressable
                        key={v.key}
                        onPress={() =>
                          locked
                            ? setPaywallVisible(true)
                            : updatePrefField("default_visibility", v.key)
                        }
                        className={`min-h-[40px] px-3 rounded-xl border flex-row items-center ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        {locked && <Feather name="lock" size={11} color="#C25E00" />}
                        <Text
                          className={`text-xs font-bold ${locked ? "ml-1" : ""} ${
                            active ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {v.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View className="pt-3 border-t border-[#F1EFE9] flex-row items-center justify-between">
                  <View>
                    <Text className="text-[14px] font-bold text-[#161514]">
                      AI 이미지 자동 태그 추천
                    </Text>
                    <Text className="text-xs text-[#6E6A63]">
                      업로드 시 공식 20개 태그 중 1~3개 자동 추천
                    </Text>
                  </View>
                  <Switch
                    value={profile.preferences.auto_tag}
                    onValueChange={(val) => updatePrefField("auto_tag", val)}
                    trackColor={{ false: "#D1CDC3", true: "#155E4B" }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {/* Demo Account Switcher */}
              <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC]">
                <Text className="text-[15px] font-extrabold text-[#161514] mb-2">
                  테스트용 계정 빠른 전환
                </Text>
                <View className="gap-2">
                  {DEMO_USERS.map((u) => {
                    const active = activeUserId === u.id;
                    return (
                      <Pressable
                        key={u.id}
                        onPress={() => setActiveUserId(u.id)}
                        className={`min-h-[46px] px-3.5 rounded-xl border flex-row items-center justify-between ${
                          active
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            active ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {u.nickname} · {u.badge}
                        </Text>
                        {active && (
                          <Feather name="check" size={14} color="#F5C26B" />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Lensi Pro Paywall Modal */}
      <Modal
        visible={paywallVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPaywallVisible(false)}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-5">
          <View className="w-full max-w-[460px] rounded-[28px] bg-white p-6 border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-extrabold text-[#C25E00] uppercase tracking-wider">
                FREE VS LENSI PRO
              </Text>
              <Pressable
                onPress={() => setPaywallVisible(false)}
                className="min-h-[40px] px-2 items-center justify-center"
              >
                <Feather name="x" size={18} color="#6E6A63" />
              </Pressable>
            </View>
            <Text className="text-[20px] font-black text-[#161514]">
              활동으로 무료 달성하거나 Pro로 확장하세요
            </Text>
            <View className="mt-3 p-3.5 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] gap-1.5">
              <Text className="text-xs text-[#161514]">
                • 일일 큐레이션: Free 5~10장 → Pro 20장/무제한
              </Text>
              <Text className="text-xs text-[#161514]">
                • 삭제 시간(TTL): Free 6~24h → Pro 48h/72h/커스텀
              </Text>
              <Text className="text-xs text-[#161514]">
                • 공개 범위: Free 전체/나만 → Pro 태그그룹/연결친구
              </Text>
              <Text className="text-xs text-[#161514]">
                • 아카이브: Free 최근 30일 → Pro 영구 보관
              </Text>
              <Text className="text-xs text-[#155E4B] font-bold">
                • 광고 면제: 활동 포인트 300 pt 무료 Pro도 모든 영역 광고 100% 면제!
              </Text>
            </View>

            <View className="gap-2.5 mt-5">
              <Pressable
                onPress={async () => {
                  const updated = await claimFreeProByActivity(activeUserId);
                  queryClient.setQueryData(["mvpProfile", activeUserId], updated);
                  setPaywallVisible(false);
                  showToast("활동 포인트 무료 Pro 해금 완료!");
                }}
                className="min-h-[48px] rounded-2xl bg-[#155E4B] items-center justify-center"
              >
                <Text className="text-white text-xs font-extrabold">
                  활동 포인트 300 pt 무료 Pro 해금 체험
                </Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const updated = await upgradeToPaidPro(activeUserId);
                  queryClient.setQueryData(["mvpProfile", activeUserId], updated);
                  setPaywallVisible(false);
                  showToast("Lensi Pro 구독 활성화 완료!");
                }}
                className="min-h-[48px] rounded-2xl bg-[#161514] items-center justify-center"
              >
                <Text className="text-[#F5C26B] text-xs font-extrabold">
                  Lensi Pro 유료 구독 활성화 (₩4,900/월 데모)
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
