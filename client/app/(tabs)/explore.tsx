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

  const [selectedMatch, setSelectedMatch] = useState<MatchThread | null>(null);
  const [chatDraft, setChatDraft] = useState<string>("");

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

  const isPro = profile?.plan === "pro";
  const showChatAd = shouldShowAd(profile, "chat_enabled");

  return (
    <View className="flex-1 bg-[#09090B]">
      {/* Dark Glass Header */}
      <View className="bg-[#09090B]/95 border-b border-white/10">
        <View className="w-full max-w-[560px] self-center pt-10 pb-3.5 px-4 flex-row items-center justify-between">
          <View>
            <Text className="text-[22px] font-black text-white tracking-tight">
              연결 · 1:1 채팅
            </Text>
            <Text className="text-xs font-semibold text-[#A1A1AA] mt-0.5">
              상호 공감 매칭 {matches.length}명 · Supabase Realtime 연결됨
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/(tabs)/profile")}
            className="w-10 h-10 rounded-full glass-orb bg-white/12 border border-white/20 items-center justify-center"
          >
            <Feather name="sliders" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 120 }}
      >
        <View className="w-full max-w-[560px] self-center px-4 pt-4">
          {/* Conditional Slim Chat Ad Banner (PRD 4.5) */}
          {showChatAd ? (
            <View className="mb-4 p-3.5 rounded-2xl glass-panel bg-white/[0.06] border border-white/15 flex-row items-center justify-between">
              <View className="flex-1 mr-3">
                <Text className="text-xs font-extrabold text-[#F5C26B]">
                  AD · 1:1 채팅 슬림 배너
                </Text>
                <Text className="text-xs text-[#E4E4E7] mt-0.5">
                  무료 등급 전용 배너입니다. Pro 해금 또는 채팅 광고 OFF 시 즉시 사라집니다.
                </Text>
              </View>
              <Pressable
                onPress={() => turnOffChatAdMutation.mutate()}
                className="min-h-[38px] px-3 rounded-full glass-pill bg-white/15 border border-white/25 justify-center"
              >
                <Text className="text-xs font-bold text-white">광고 끄기</Text>
              </Pressable>
            </View>
          ) : (
            <View className="mb-4 px-3.5 py-2.5 rounded-2xl bg-[#155E4B]/30 border border-[#86EFAC]/30 flex-row items-center">
              <Feather name="shield" size={13} color="#86EFAC" />
              <Text className="text-xs font-bold text-[#86EFAC] ml-2">
                {isPro
                  ? "Lensi Pro 혜택으로 채팅 광고가 100% 면제되었습니다."
                  : "채팅 광고가 OFF 상태입니다."}
              </Text>
            </View>
          )}

          {/* Horizontal Match Avatar Strip */}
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
                      ? "glass-pill bg-white/20 border-white/40"
                      : "bg-white/[0.06] border-white/15"
                  }`}
                >
                  <Image
                    source={{ uri: m.partner_avatar }}
                    className="w-11 h-11 rounded-full border border-white/25"
                  />
                  <View className="ml-2.5">
                    <Text className="text-[14px] font-extrabold text-white">
                      {m.partner_nickname}
                    </Text>
                    <Text className="text-xs text-[#FF3B5C] font-semibold">
                      상호 공감 매칭
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {selectedMatch ? (
            <View className="rounded-[28px] glass-panel bg-white/[0.06] border border-white/15 overflow-hidden">
              {selectedMatch.origin_card_image && (
                <View className="p-3.5 bg-white/[0.05] border-b border-white/10 flex-row items-center">
                  <Image
                    source={{ uri: selectedMatch.origin_card_image }}
                    className="w-12 h-12 rounded-xl"
                  />
                  <View className="ml-3 flex-1">
                    <Text className="text-xs font-bold text-[#93C5FD]">
                      연결이 시작된 일상 카드
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-xs font-semibold text-white mt-0.5"
                    >
                      {selectedMatch.origin_card_caption ||
                        "서로 공감을 표시해 연결되었어요"}
                    </Text>
                  </View>
                </View>
              )}

              <View className="p-4 gap-2.5 min-h-[280px]">
                {messages.map((msg) => {
                  const isMine = msg.sender_id === activeUserId;
                  return (
                    <View
                      key={msg.id}
                      className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl ${
                        isMine
                          ? "self-end bg-[#FF3B5C]"
                          : "self-start bg-white/10 border border-white/15"
                      }`}
                    >
                      <Text className="text-[14px] leading-5 text-white">
                        {msg.content}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <View className="p-3 border-t border-white/10 flex-row items-center gap-2 bg-black/35">
                <TextInput
                  ref={chatInputRef}
                  value={chatDraft}
                  onChangeText={setChatDraft}
                  onKeyPress={handleChatKeyPress}
                  placeholder="매칭된 상대에게 메시지 보내기..."
                  placeholderTextColor="#71717A"
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-full bg-white/[0.08] border border-white/15 text-[14px] text-white"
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
            <View className="p-8 rounded-[28px] glass-panel bg-white/[0.06] border border-white/15 items-center">
              <View className="w-14 h-14 rounded-full glass-orb bg-white/12 items-center justify-center mb-3">
                <Feather name="heart" size={22} color="#FF3B5C" />
              </View>
              <Text className="text-[17px] font-bold text-white">
                아직 연결된 대화가 없어요
              </Text>
              <Text className="text-xs text-[#A1A1AA] mt-1.5 text-center leading-5 mwg-pretty">
                오늘 탭에서 마음에 드는 일상 카드에 하트를 보내보세요. 서로 공감하면 1:1 채팅방이 열립니다.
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
      </ScrollView>
    </View>
  );
}
