import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  createBookmarkScrap,
  deleteLensiPost,
  fetchBuddyMessages,
  fetchUserProfile,
  sendBuddyMessage,
  toggleLifeBuddy,
  updateUserProfile,
} from "../../lib/api";
import { BuddyMessage, FeedPost, LifeBuddy } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

const LANG_OPTIONS = ["ko", "es", "ja", "sv", "pt", "en"];
const REGION_OPTIONS = [
  { code: "east-asia", label: "🏮 동아시아" },
  { code: "mediterranean", label: "🍋 지중해" },
  { code: "nordic", label: "🌲 북유럽" },
  { code: "latin-america", label: "🌵 라틴아메리카" },
];
const INTEREST_TAG_PRESETS = [
  "StreetFood",
  "NightWalk",
  "CafeCulture",
  "Untranslatable",
  "MorningRoutine",
  "SlowLiving",
  "Fika",
  "Photography",
];

export default function ProfileImpactScreen() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"gallery" | "buddies">("gallery");
  const [selectedPostModal, setSelectedPostModal] = useState<FeedPost | null>(
    null
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Edit profile modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftUsername, setDraftUsername] = useState("");
  const [draftNativeLang, setDraftNativeLang] = useState("ko");
  const [draftTargetLang, setDraftTargetLang] = useState("es");
  const [draftRegions, setDraftRegions] = useState<string[]>([]);
  const [draftTags, setDraftTags] = useState<string[]>([]);

  // 1:1 Cultural Postcard Exchange modal state (Slowly / Tandem inspired)
  const [postcardBuddy, setPostcardBuddy] = useState<LifeBuddy | null>(null);
  const [postcardText, setPostcardText] = useState("");
  const [postcardWord, setPostcardWord] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["userProfile"],
    queryFn: fetchUserProfile,
  });

  const { data: postcardData, isLoading: isPostcardLoading } = useQuery({
    queryKey: ["buddyMessages", postcardBuddy?.id],
    queryFn: () => fetchBuddyMessages(postcardBuddy!.id),
    enabled: Boolean(postcardBuddy?.id),
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const sendPostcardMutation = useMutation({
    mutationFn: ({
      buddyId,
      message,
      sharedWord,
    }: {
      buddyId: string;
      message: string;
      sharedWord?: string;
    }) =>
      sendBuddyMessage(buddyId, {
        message,
        shared_word: sharedWord?.trim() || undefined,
      }),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setPostcardText("");
      setPostcardWord("");
      queryClient.invalidateQueries({
        queryKey: ["buddyMessages", postcardBuddy?.id],
      });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      showToast(
        `✉️ 엽서를 보냈어요! (+${res.points_awarded}pt 적립 & 버디 자동 연결)`
      );
    },
    onError: () => {
      showToast("엽서 전송에 실패했어요. 잠시 후 다시 시도해주세요.");
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: updateUserProfile,
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setEditModalVisible(false);
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      queryClient.invalidateQueries({ queryKey: ["postsFeed"] });
      showToast("프로필과 학습 언어가 저장되었어요!");
    },
  });

  const deletePostMutation = useMutation({
    mutationFn: (postId: string) => deleteLensiPost(postId),
    onSuccess: () => {
      Haptics.selectionAsync().catch(() => {});
      setSelectedPostModal(null);
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      queryClient.invalidateQueries({ queryKey: ["postsFeed"] });
      queryClient.invalidateQueries({ queryKey: ["exploreSnaps"] });
      showToast("포토 카드가 삭제되었어요.");
    },
  });

  const toggleBuddyMutation = useMutation({
    mutationFn: (buddyId: string) => toggleLifeBuddy(buddyId),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      showToast(
        res.connected
          ? "🤝 라이프 버디로 연결되었어요! (+5 Cultural P)"
          : "라이프 버디 연결이 해제되었어요."
      );
    },
  });

  const scrapMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      showToast(`"${vars.saved_word}" 단어를 단어장에 저장했어요!`);
    },
  });

  const openEditModal = () => {
    if (!data) return;
    setDraftUsername(data.user.username || "jihoon_seoul");
    setDraftNativeLang(data.user.native_language || "ko");
    setDraftTargetLang(data.user.target_language || "es");
    setDraftRegions(data.user.preferred_regions || []);
    setDraftTags(data.user.interest_tags || []);
    setEditModalVisible(true);
  };

  const toggleDraftRegion = (code: string) => {
    setDraftRegions((prev) =>
      prev.includes(code) ? prev.filter((r) => r !== code) : [...prev, code]
    );
  };

  const toggleDraftTag = (tag: string) => {
    setDraftTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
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

  const {
    user,
    impact_report,
    my_posts,
    buddy_matching_ready,
    life_buddies,
    connected_buddy_ids = [],
  } = data;

  const myPostIds = new Set(my_posts.map((p) => p.id));

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Toast Notification */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 bg-stone-900/95 px-4 py-3 rounded-2xl shadow-lg">
          <Text className="text-white text-xs font-bold text-center">
            ✨ {toastMessage}
          </Text>
        </View>
      )}

      {/* Top Header */}
      <View className="pt-12 pb-3.5 px-4 bg-white border-b border-stone-200 flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 mr-2">
          <Image
            source={{
              uri:
                user.avatar_url ||
                "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
            }}
            className="w-12 h-12 rounded-full bg-stone-200 mr-3"
          />
          <View className="flex-1">
            <View className="flex-row items-center">
              <Text className="text-base font-black text-stone-900 mr-2">
                @{user.username || "lensi_user"}
              </Text>
              <Pressable
                onPress={openEditModal}
                className="px-2.5 py-0.5 rounded-full bg-stone-100 border border-stone-200"
              >
                <Text className="text-[11px] font-bold text-stone-700">
                  ✏️ 편집
                </Text>
              </Pressable>
            </View>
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
              🖼️ 내 포토 카드 ({my_posts.length})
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
              🤝 취향 라이프 버디 {buddy_matching_ready ? "🔓" : "🔒"}
            </Text>
          </Pressable>
        </View>

        {activeTab === "gallery" ? (
          <View>
            {my_posts.length === 0 ? (
              <View className="p-8 rounded-3xl bg-white border border-stone-200 items-center">
                <Text className="text-sm font-bold text-stone-700">
                  아직 올린 포토 카드가 없어요
                </Text>
                <Text className="text-xs text-stone-500 mt-1">
                  포스팅 탭에서 오늘의 첫 번째 라이프 카드를 기록해보세요!
                </Text>
              </View>
            ) : (
              my_posts.map((post) => (
                <Pressable
                  key={post.id}
                  onPress={() => setSelectedPostModal(post)}
                  className={`mb-3.5 rounded-3xl overflow-hidden bg-white border-2 ${
                    post.is_golden_card
                      ? "border-amber-300"
                      : "border-stone-200"
                  }`}
                >
                  <Image
                    source={{ uri: post.image_url }}
                    className="w-full h-44 bg-stone-200"
                    resizeMode="cover"
                  />
                  <View className="p-4">
                    <View className="flex-row items-center justify-between mb-1">
                      <Text className="text-sm font-black text-stone-900 flex-1 mr-2">
                        {post.key_word}
                      </Text>
                      <View className="px-2.5 py-0.5 rounded-full bg-amber-100">
                        <Text className="text-[11px] font-extrabold text-amber-800">
                          {post.is_golden_card
                            ? `🌟 황금 카드 · ${post.completeness_score}%`
                            : `Daily Snap · ${post.completeness_score}%`}
                        </Text>
                      </View>
                    </View>
                    <Text className="text-xs text-stone-700 leading-5">
                      {post.caption}
                    </Text>
                    <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-stone-100">
                      <Text className="text-[11px] text-stone-500">
                        📍 {post.city_name} · 탭하여 상세 보기
                      </Text>
                      <View className="flex-row items-center">
                        <Text className="text-[11px] font-bold text-amber-800 mr-3">
                          📌 {post.bookmark_count} · 👏 {post.thanks_stamp_count}
                        </Text>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            deletePostMutation.mutate(post.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200"
                        >
                          <Text className="text-[11px] font-bold text-rose-700">
                            🗑️ 삭제
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        ) : (
          /* 7-Day Streak Taste-Based Life Buddy Matching */
          <View>
            <View className="p-4 rounded-2xl bg-amber-50 border border-amber-200 mb-3">
              <Text className="text-xs font-extrabold text-amber-950">
                {buddy_matching_ready
                  ? "🔓 7일 연속 학습 스트릭 달성 혜택 활성화됨!"
                  : "🌱 현재 추천 라이프 버디 리스트"}
              </Text>
              <Text className="text-xs text-stone-700 mt-1 leading-5">
                외모나 프로필 스펙 대신, 내가 설정한 관심 문화 태그와 학습 언어
                취향을 바탕으로 글로벌 라이프 버디를 매칭해드려요. 연결 상태는
                DB에 영구 저장됩니다.
              </Text>
            </View>

            {life_buddies.map((buddy) => {
              const isConnected =
                Boolean(buddy.is_connected) ||
                connected_buddy_ids.includes(buddy.id);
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

                  <View className="flex-row flex-wrap items-center justify-between pt-2.5 border-t border-stone-100">
                    <Text className="text-[11px] font-bold text-amber-800 mb-1.5">
                      최근 공유: {buddy.recent_word}
                    </Text>

                    <View className="flex-row flex-wrap items-center">
                      {buddy.recent_post && (
                        <Pressable
                          onPress={() =>
                            setSelectedPostModal(buddy.recent_post!)
                          }
                          className="mr-2 mb-1 px-3 py-2 rounded-xl bg-stone-100 border border-stone-200"
                        >
                          <Text className="text-stone-800 text-xs font-bold">
                            📍 포토 카드 보기
                          </Text>
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          setPostcardBuddy(buddy);
                          setPostcardWord(buddy.recent_word || "");
                        }}
                        className="mr-2 mb-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200"
                      >
                        <Text className="text-amber-900 text-xs font-extrabold">
                          ✉️ 엽서 주고받기
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => toggleBuddyMutation.mutate(buddy.id)}
                        disabled={toggleBuddyMutation.isPending}
                        className={`mb-1 px-3.5 py-2 rounded-xl ${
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
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Post Detail Modal (for My Gallery & Buddy Posts) */}
      <Modal
        visible={selectedPostModal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPostModal(null)}
      >
        <View className="flex-1 bg-black/60 justify-end">
          <View className="bg-[#FAF7F2] rounded-t-3xl max-h-[90%]">
            <View className="flex-row items-center justify-between px-5 py-4 bg-white rounded-t-3xl border-b border-stone-200">
              <Text className="text-sm font-black text-stone-900">
                📸 라이프 카드 상세 · @{selectedPostModal?.username}
              </Text>
              <View className="flex-row items-center">
                {selectedPostModal && myPostIds.has(selectedPostModal.id) && (
                  <Pressable
                    onPress={() =>
                      deletePostMutation.mutate(selectedPostModal.id)
                    }
                    className="mr-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200"
                  >
                    <Text className="text-xs font-bold text-rose-700">
                      🗑️ 삭제
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setSelectedPostModal(null)}
                  className="px-3 py-1 rounded-full bg-stone-100"
                >
                  <Text className="text-xs font-bold text-stone-700">
                    닫기 ✕
                  </Text>
                </Pressable>
              </View>
            </View>
            <ScrollView className="p-4">
              {selectedPostModal && (
                <PhotoCard
                  post={selectedPostModal}
                  onScrapWord={(word, sentence, post) => {
                    scrapMutation.mutate({
                      post_id: post.id,
                      saved_word: word,
                      saved_sentence: sentence,
                      contextual_meaning:
                        post.cultural_tip ||
                        `${post.city_name} 포토 카드에서 스크랩한 표현`,
                    });
                  }}
                />
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Profile & Target Language Edit Modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View className="flex-1 bg-black/60 justify-end">
          <View className="bg-white rounded-t-3xl p-6 max-h-[88%]">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-base font-black text-stone-900">
                ✏️ 프로필 & 학습 언어 설정
              </Text>
              <Pressable onPress={() => setEditModalVisible(false)}>
                <Text className="text-xs font-bold text-stone-400">닫기 ✕</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text className="text-xs font-bold text-stone-700 mb-1">
                닉네임 (Username)
              </Text>
              <TextInput
                value={draftUsername}
                onChangeText={setDraftUsername}
                placeholder="예: jihoon_seoul"
                className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-sm font-bold text-stone-900 mb-3.5"
              />

              <Text className="text-xs font-bold text-stone-700 mb-1.5">
                나의 모국어 (Native Language)
              </Text>
              <View className="flex-row flex-wrap mb-3.5">
                {LANG_OPTIONS.map((lang) => (
                  <Pressable
                    key={`native-${lang}`}
                    onPress={() => setDraftNativeLang(lang)}
                    className={`mr-2 mb-1.5 px-3 py-1.5 rounded-xl border ${
                      draftNativeLang === lang
                        ? "bg-stone-900 border-stone-900"
                        : "bg-stone-50 border-stone-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold uppercase ${
                        draftNativeLang === lang
                          ? "text-white"
                          : "text-stone-700"
                      }`}
                    >
                      {lang}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text className="text-xs font-bold text-stone-700 mb-1.5">
                집중 학습 언어 (Target Language — 피드 8:2 믹스 기준)
              </Text>
              <View className="flex-row flex-wrap mb-3.5">
                {LANG_OPTIONS.map((lang) => (
                  <Pressable
                    key={`target-${lang}`}
                    onPress={() => setDraftTargetLang(lang)}
                    className={`mr-2 mb-1.5 px-3 py-1.5 rounded-xl border ${
                      draftTargetLang === lang
                        ? "bg-amber-500 border-amber-600"
                        : "bg-stone-50 border-stone-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-extrabold uppercase ${
                        draftTargetLang === lang
                          ? "text-stone-950"
                          : "text-stone-700"
                      }`}
                    >
                      {lang}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text className="text-xs font-bold text-stone-700 mb-1.5">
                관심 문화권 (Preferred Regions)
              </Text>
              <View className="flex-row flex-wrap mb-3.5">
                {REGION_OPTIONS.map((r) => {
                  const selected = draftRegions.includes(r.code);
                  return (
                    <Pressable
                      key={r.code}
                      onPress={() => toggleDraftRegion(r.code)}
                      className={`mr-2 mb-1.5 px-3 py-1.5 rounded-full border ${
                        selected
                          ? "bg-stone-900 border-stone-900"
                          : "bg-stone-50 border-stone-200"
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          selected ? "text-amber-300" : "text-stone-600"
                        }`}
                      >
                        {r.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text className="text-xs font-bold text-stone-700 mb-1.5">
                관심 라이프스타일 태그 (버디 매칭 기준)
              </Text>
              <View className="flex-row flex-wrap mb-5">
                {INTEREST_TAG_PRESETS.map((tag) => {
                  const selected = draftTags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => toggleDraftTag(tag)}
                      className={`mr-1.5 mb-1.5 px-3 py-1.5 rounded-full border ${
                        selected
                          ? "bg-emerald-700 border-emerald-800"
                          : "bg-stone-50 border-stone-200"
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          selected ? "text-white" : "text-stone-600"
                        }`}
                      >
                        #{tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <Pressable
              onPress={() =>
                updateProfileMutation.mutate({
                  username: draftUsername.trim() || "jihoon_seoul",
                  native_language: draftNativeLang,
                  target_language: draftTargetLang,
                  preferred_regions: draftRegions,
                  interest_tags: draftTags,
                })
              }
              disabled={updateProfileMutation.isPending}
              className="bg-amber-500 py-3.5 rounded-2xl items-center"
            >
              <Text className="text-stone-950 font-black text-sm">
                {updateProfileMutation.isPending
                  ? "저장 중..."
                  : "✅ 프로필 설정 저장하기"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 1:1 Cultural Postcard Exchange Modal (Slowly / Tandem inspired) */}
      <Modal
        visible={Boolean(postcardBuddy)}
        transparent
        animationType="slide"
        onRequestClose={() => setPostcardBuddy(null)}
      >
        <View className="flex-1 bg-black/55 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-[#FAF7F2] w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[88%]">
            {postcardBuddy && (
              <>
                <View className="flex-row items-center justify-between mb-3 pb-3 border-b border-stone-200">
                  <View className="flex-row items-center">
                    <Image
                      source={{ uri: postcardBuddy.avatar_url }}
                      className="w-10 h-10 rounded-full bg-stone-200 mr-3"
                    />
                    <View>
                      <Text className="text-sm font-black text-stone-900">
                        ✉️ @{postcardBuddy.username}님과의 문화 엽서함
                      </Text>
                      <Text className="text-[11px] text-stone-500">
                        📍 {postcardBuddy.city} ·{" "}
                        {postcardBuddy.native_language.toUpperCase()} ↔{" "}
                        {postcardBuddy.target_language.toUpperCase()} · 오늘의 단어 1개씩 교환
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => setPostcardBuddy(null)}
                    className="px-2.5 py-1 rounded-full bg-stone-200"
                  >
                    <Text className="text-xs font-bold text-stone-700">
                      닫기 ✕
                    </Text>
                  </Pressable>
                </View>

                <ScrollView
                  className="max-h-72 mb-4"
                  showsVerticalScrollIndicator={false}
                >
                  {isPostcardLoading ? (
                    <View className="py-8 items-center">
                      <ActivityIndicator size="small" color="#D97706" />
                      <Text className="text-xs text-stone-500 mt-2">
                        주고받은 엽서를 불러오는 중...
                      </Text>
                    </View>
                  ) : (postcardData?.messages?.length || 0) === 0 ? (
                    <View className="py-8 px-4 rounded-2xl bg-white border border-stone-200 items-center">
                      <Text className="text-2xl mb-1.5">📮</Text>
                      <Text className="text-xs font-bold text-stone-800 text-center">
                        아직 주고받은 문화 엽서가 없어요.
                      </Text>
                      <Text className="text-[11px] text-stone-500 text-center mt-1">
                        첫 엽서와 오늘의 단어를 보내면 자동으로 라이프 버디가 연결되고 +10pt가 적립돼요!
                      </Text>
                    </View>
                  ) : (
                    postcardData?.messages.map((msg: BuddyMessage) => {
                      const isMine = msg.sender_id === user.id;
                      return (
                        <View
                          key={msg.id}
                          className={`mb-2.5 p-3.5 rounded-2xl border ${
                            isMine
                              ? "bg-amber-50 border-amber-200 ml-6"
                              : "bg-white border-stone-200 mr-6"
                          }`}
                        >
                          <View className="flex-row items-center justify-between mb-1">
                            <Text className="text-[11px] font-black text-stone-800">
                              {isMine
                                ? `나 (@${user.username})`
                                : `@${msg.sender_username || postcardBuddy.username}`}
                            </Text>
                            <Text className="text-[10px] text-stone-400">
                              {new Date(msg.created_at).toLocaleDateString()}
                            </Text>
                          </View>

                          {Boolean(msg.shared_word) && (
                            <View className="self-start px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 mb-1.5">
                              <Text className="text-[11px] font-extrabold text-emerald-900">
                                🏷️ 오늘의 교환 단어: {msg.shared_word}
                              </Text>
                            </View>
                          )}

                          <Text className="text-xs text-stone-800 leading-5">
                            {msg.message}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                <View className="bg-white p-3.5 rounded-2xl border border-stone-200">
                  <Text className="text-[11px] font-bold text-stone-600 mb-1">
                    오늘 함께 나누고 싶은 로컬 단어 (선택)
                  </Text>
                  <TextInput
                    value={postcardWord}
                    onChangeText={setPostcardWord}
                    placeholder="예: Sobremesa, 정(情), Fika..."
                    placeholderTextColor="#A8A29E"
                    className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-semibold text-stone-900 mb-2.5"
                  />

                  <Text className="text-[11px] font-bold text-stone-600 mb-1">
                    엽서 메시지
                  </Text>
                  <TextInput
                    value={postcardText}
                    onChangeText={setPostcardText}
                    placeholder={`@${postcardBuddy.username}님에게 오늘의 일상 문화 이야기를 전해보세요...`}
                    placeholderTextColor="#A8A29E"
                    multiline
                    numberOfLines={3}
                    className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 mb-3 min-h-[68px]"
                  />

                  <Pressable
                    onPress={() => {
                      if (!postcardText.trim()) return;
                      sendPostcardMutation.mutate({
                        buddyId: postcardBuddy.id,
                        message: postcardText.trim(),
                        sharedWord: postcardWord,
                      });
                    }}
                    disabled={
                      sendPostcardMutation.isPending || !postcardText.trim()
                    }
                    className={`py-3 rounded-xl items-center ${
                      sendPostcardMutation.isPending || !postcardText.trim()
                        ? "bg-stone-300"
                        : "bg-stone-900"
                    }`}
                  >
                    <Text className="text-white text-xs font-black">
                      {sendPostcardMutation.isPending
                        ? "전송 중..."
                        : "📮 문화 엽서 보내기 (+10pt)"}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
