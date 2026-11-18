import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  TextInput,
  Platform,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
  useWindowDimensions,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import {
  ChatMessage,
  MatchThread,
  fetchMatchMessages,
  fetchMvpProfile,
  fetchUserMatches,
  sendMatchChatMessage,
  shouldShowAd,
  updateMvpProfile,
  useActiveUserId,
} from "../../lib/lensiMvpApi";
import { supabase } from "../../lib/supabase";

export default function ConnectionsChatScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeUserId = useActiveUserId();
  const { width } = useWindowDimensions();
  const isCompact = width < 560;

  const [selectedMatch, setSelectedMatch] = useState<MatchThread | null>(null);
  const [chatDraft, setChatDraft] = useState<string>("");

  const messagesScrollRef = useRef<ScrollView>(null);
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
  }, [selectedMatch?.id]);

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

  // Supabase Realtime subscription on public.messages
  useEffect(() => {
    if (!selectedMatch?.id) return;
    const matchId = selectedMatch.id;
    const channel = supabase
      .channel(`explore-messages-${matchId}`)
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

  const sendMessageMutation = useMutation({
    mutationFn: () => {
      if (!selectedMatch) throw new Error("채팅 상대를 선택해 주세요.");
      return sendMatchChatMessage(selectedMatch.id, activeUserId, chatDraft);
    },
    onSuccess: (msg) => {
      setChatDraft("");
      Haptics.selectionAsync().catch(() => {});
      queryClient.setQueryData<ChatMessage[]>(
        ["matchMessages", msg.match_id],
        (prev = []) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg])
      );
    },
  });

  const turnOffChatAdMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error("프로필 로딩 중");
      return updateMvpProfile(activeUserId, {
        preferences: {
          ...profile.preferences,
          ads: {
            ...profile.preferences.ads,
            chat_enabled: false,
          },
        },
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["mvpProfile", activeUserId], updated);
    },
  });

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

  const showChatAd = shouldShowAd(profile, "chat_enabled");

  return (
    <View className="flex-1 bg-[#09090B]">
      {/* Header: "연결" */}
      <View className="bg-[#09090B]/95 border-b border-white/10">
        <View className="w-full max-w-[920px] self-center pt-10 pb-3 px-4 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2.5">
            <Text className="text-[22px] font-black text-white tracking-tight">
              연결
            </Text>
            <View className="px-2.5 py-0.5 rounded-full glass-pill bg-white/15 border border-white/20">
              <Text className="text-xs font-extrabold text-white">
                {matches.length}
              </Text>
            </View>
          </View>
          <Text className="text-xs font-semibold text-[#A1A1AA]">
            실시간 대화
          </Text>
        </View>
      </View>

      {/* Standard Split Messenger Layout: Left Connections List + Right Chat Room */}
      <View className="flex-1 flex-row gap-3 w-full max-w-[920px] self-center px-3 pt-3 pb-[96px]">
        {/* Left Connections List Sidebar */}
        <View
          style={{ width: isCompact ? 136 : 260 }}
          className="rounded-[28px] glass-panel bg-white/[0.06] border border-white/15 overflow-hidden"
        >
          <View className="px-3.5 py-3 border-b border-white/10 flex-row items-center justify-between">
            <Text className="text-xs font-extrabold text-[#A1A1AA] uppercase tracking-wider">
              연결 목록
            </Text>
            <Feather name="users" size={13} color="#A1A1AA" />
          </View>

          <ScrollView className="flex-1 p-2">
            {matches.length > 0 ? (
              matches.map((m) => {
                const selected = selectedMatch?.id === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setSelectedMatch(m)}
                    className={`mb-1.5 p-2.5 rounded-2xl border flex-row items-center ${
                      selected
                        ? "glass-pill bg-white/20 border-white/35"
                        : "bg-transparent border-transparent"
                    }`}
                  >
                    <View className="relative">
                      <Image
                        source={{ uri: m.partner_avatar }}
                        className="w-10 h-10 rounded-full border border-white/25"
                      />
                      <View className="w-2.5 h-2.5 rounded-full bg-[#86EFAC] border border-[#121216] absolute bottom-0 right-0" />
                    </View>
                    <View className="ml-2.5 flex-1">
                      <Text
                        numberOfLines={1}
                        className="text-[13px] font-extrabold text-white"
                      >
                        {m.partner_nickname}
                      </Text>
                      {!isCompact && (
                        <Text
                          numberOfLines={1}
                          className="text-xs text-[#A1A1AA] mt-0.5"
                        >
                          {m.origin_card_caption || "일상 카드로 연결됨"}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              })
            ) : (
              <View className="py-8 px-2 items-center">
                <Text className="text-xs text-[#A1A1AA] text-center">
                  연결된 상대가 없습니다
                </Text>
              </View>
            )}
          </ScrollView>
        </View>

        {/* Right Active Chat Pane */}
        <View className="flex-1 rounded-[28px] glass-panel bg-white/[0.06] border border-white/15 overflow-hidden">
          {selectedMatch ? (
            <View className="flex-1">
              {/* Partner Chat Top Bar */}
              <View className="px-4 py-3 bg-white/[0.05] border-b border-white/10 flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 mr-2">
                  <Image
                    source={{ uri: selectedMatch.partner_avatar }}
                    className="w-10 h-10 rounded-full border border-white/25"
                  />
                  <View className="ml-3 flex-1">
                    <Text
                      numberOfLines={1}
                      className="text-[15px] font-extrabold text-white"
                    >
                      {selectedMatch.partner_nickname}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-xs text-[#93C5FD] mt-0.5"
                    >
                      {selectedMatch.origin_card_caption ||
                        "상호 공감으로 연결됨"}
                    </Text>
                  </View>
                </View>

                {selectedMatch.origin_card_image && (
                  <Image
                    source={{ uri: selectedMatch.origin_card_image }}
                    className="w-10 h-10 rounded-xl border border-white/20"
                  />
                )}
              </View>

              {/* Conditional Slim Chat Ad Pill */}
              {showChatAd && (
                <View className="px-4 py-2 bg-white/[0.04] border-b border-white/10 flex-row items-center justify-between">
                  <Text
                    numberOfLines={1}
                    className="text-xs text-[#F5C26B] font-semibold flex-1 mr-2"
                  >
                    AD · 무료 등급 배너 (Pro 시 자동 면제)
                  </Text>
                  <Pressable
                    onPress={() => turnOffChatAdMutation.mutate()}
                    className="px-2.5 py-1 rounded-full glass-pill bg-white/10 border border-white/20"
                  >
                    <Text className="text-xs font-bold text-white">끄기</Text>
                  </Pressable>
                </View>
              )}

              {/* Scrollable Message Bubbles */}
              <ScrollView
                ref={messagesScrollRef}
                onContentSizeChange={() =>
                  messagesScrollRef.current?.scrollToEnd({ animated: true })
                }
                className="flex-1"
                contentContainerStyle={{ padding: 16, gap: 10 }}
              >
                {messages.map((msg) => {
                  const isMine = msg.sender_id === activeUserId;
                  return (
                    <View
                      key={msg.id}
                      className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl ${
                        isMine
                          ? "self-end bg-[#FF3B5C]"
                          : "self-start bg-white/12 border border-white/15"
                      }`}
                    >
                      <Text className="text-[14px] leading-5 text-white">
                        {msg.content}
                      </Text>
                    </View>
                  );
                })}
              </ScrollView>

              {/* Bottom Chat Composer */}
              <View className="p-3 border-t border-white/10 flex-row items-center gap-2 bg-black/35">
                <TextInput
                  ref={chatInputRef}
                  value={chatDraft}
                  onChangeText={setChatDraft}
                  onKeyPress={handleChatKeyPress}
                  placeholder="메시지 입력..."
                  placeholderTextColor="#71717A"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-white/[0.08] border border-white/15 text-[14px] text-white"
                />
                <Pressable
                  onPress={() => sendMessageMutation.mutate()}
                  disabled={!chatDraft.trim() || sendMessageMutation.isPending}
                  className="w-11 h-11 rounded-full bg-[#FF3B5C] items-center justify-center"
                >
                  <Feather name="send" size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          ) : (
            <View className="flex-1 p-6 items-center justify-center">
              <View className="w-14 h-14 rounded-full glass-orb bg-white/12 items-center justify-center mb-3">
                <Feather name="heart" size={22} color="#FF3B5C" />
              </View>
              <Text className="text-[16px] font-bold text-white text-center">
                아직 연결된 대화가 없어요
              </Text>
              <Text className="text-xs text-[#A1A1AA] mt-1.5 text-center leading-5 mwg-pretty">
                오늘 탭에서 마음에 드는 일상 카드에 하트를 보내보세요.
              </Text>
              <Pressable
                onPress={() => router.push("/(tabs)")}
                className="mt-4 min-h-[44px] px-5 rounded-full bg-[#FF3B5C] items-center justify-center"
              >
                <Text className="text-white text-xs font-extrabold">
                  오늘 카드 보러 가기
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
