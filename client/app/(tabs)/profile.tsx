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
import { Feather } from "@expo/vector-icons";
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
  { code: "east-asia", label: "동아시아" },
  { code: "mediterranean", label: "지중해" },
  { code: "nordic", label: "북유럽" },
  { code: "latin-america", label: "라틴아메리카" },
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

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftUsername, setDraftUsername] = useState("");
  const [draftNativeLang, setDraftNativeLang] = useState("ko");
  const [draftTargetLang, setDraftTargetLang] = useState("es");
  const [draftRegions, setDraftRegions] = useState<string[]>([]);
  const [draftTags, setDraftTags] = useState<string[]>([]);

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
        `엽서를 보냈어요! (+${res.points_awarded}pt 적립 & 버디 자동 연결)`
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
      showToast("프로필과 학습 언어가 저장되었어요.");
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
        res.status === "connected"
          ? "라이프 버디와 일상 스냅 교환이 연결되었어요."
          : "라이프 버디 연결이 해제되었어요."
      );
    },
  });

  const scrapMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      showToast(`"${vars.saved_word}" 단어를 단어장에 저장했어요.`);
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
      <View className="flex-1 bg-[#F6F4EF] items-center justify-center">
        <ActivityIndicator size="large" color="#C25E00" />
        <Text className="text-[15px] text-[#6E6A63] mt-3">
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
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Toast Notification */}
      {toastMessage && (
        <View className="absolute top-12 left-4 right-4 z-50 items-center">
          <View className="w-full max-w-[680px] bg-[#161514] px-4 py-3.5 rounded-2xl shadow-lg flex-row items-center justify-center">
            <Feather name="check-circle" size={16} color="#F5C26B" />
            <Text className="text-white text-[13px] font-bold ml-2">
              {toastMessage}
            </Text>
          </View>
        </View>
      )}

      {/* Editorial Profile Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-12 pb-4 px-4 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 mr-3">
            <Image
              source={{
                uri:
                  user.avatar_url ||
                  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
              }}
              className="w-14 h-14 rounded-full bg-[#EFECE4] border border-[#E6E3DC] mr-3.5"
            />
            <View className="flex-1">
              <View className="flex-row items-center flex-wrap gap-2">
                <Text className="text-[18px] font-black text-[#161514] tracking-tight">
                  @{user.username || "lensi_user"}
                </Text>
                <Pressable
                  onPress={openEditModal}
                  className="min-h-[44px] px-3 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                >
                  <Feather name="sliders" size={12} color="#161514" />
                  <Text className="text-xs font-bold text-[#161514] ml-1.5">
                    편집
                  </Text>
                </Pressable>
              </View>
              <Text className="text-[13px] text-[#6E6A63] mt-0.5 font-medium">
                모국어 {(user.native_language || "ko").toUpperCase()} → 학습 언어{" "}
                {(user.target_language || "es").toUpperCase()} · Seoul, Korea
              </Text>
            </View>
          </View>

          <View className="items-end">
            <View className="px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center">
              <Feather name="zap" size={13} color="#C25E00" />
              <Text className="text-xs font-extrabold text-[#161514] ml-1">
                {user.streak_count}일 스트릭
              </Text>
            </View>
            <Text className="text-xs font-bold text-[#C25E00] mt-1.5">
              {user.cultural_points} Cultural P
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 46 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {/* Positive Impact Editorial Dashboard */}
          <View className="p-6 rounded-[24px] bg-[#161514] mb-5">
            <View className="flex-row items-center justify-between mb-2 flex-wrap gap-2">
              <Text className="text-[#F5C26B] text-xs font-bold uppercase tracking-widest">
                IMPACT REPORT
              </Text>
              <View className="px-3 py-1 rounded-full bg-[#F5C26B]">
                <Text className="text-xs font-extrabold text-[#161514]">
                  Cultural Ambassador
                </Text>
              </View>
            </View>

            <Text className="text-white text-[19px] font-bold leading-7 mt-1">
              “내 설명으로 해외 유저 {impact_report.learners_helped_count}명이
              단어를 배웠어요.”
            </Text>
            <Text className="text-[#C8C3B8] text-[14px] mt-1.5 leading-5">
              내가 남긴 황금 카드와 문화 각주가 전 세계 학습자들의 단어장에
              기록되고 있습니다.
            </Text>

            <View className="flex-row justify-between mt-5 pt-5 border-t border-[#2E2C29]">
              <View className="items-center flex-1">
                <Text className="text-[#F5C26B] text-[26px] font-black tracking-tight">
                  {impact_report.golden_cards_count}
                </Text>
                <Text className="text-[#A39E93] text-xs font-medium mt-1">
                  황금 카드
                </Text>
              </View>
              <View className="items-center flex-1 border-x border-[#2E2C29]">
                <Text className="text-white text-[26px] font-black tracking-tight">
                  {impact_report.total_bookmarks_received}
                </Text>
                <Text className="text-[#A39E93] text-xs font-medium mt-1">
                  단어 스크랩
                </Text>
              </View>
              <View className="items-center flex-1">
                <Text className="text-[#86EFAC] text-[26px] font-black tracking-tight">
                  {impact_report.total_thanks_received}
                </Text>
                <Text className="text-[#A39E93] text-xs font-medium mt-1">
                  고마워요
                </Text>
              </View>
            </View>
          </View>

          {/* Sub-Tabs */}
          <View className="flex-row bg-[#EFECE4] p-1 rounded-2xl mb-5">
            <Pressable
              onPress={() => setActiveTab("gallery")}
              className={`min-h-[44px] flex-1 rounded-xl flex-row items-center justify-center ${
                activeTab === "gallery" ? "bg-white shadow-sm" : "bg-transparent"
              }`}
            >
              <Feather
                name="image"
                size={14}
                color={activeTab === "gallery" ? "#161514" : "#6E6A63"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  activeTab === "gallery" ? "text-[#161514]" : "text-[#6E6A63]"
                }`}
              >
                내 포토 카드 ({my_posts.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("buddies")}
              className={`min-h-[44px] flex-1 rounded-xl flex-row items-center justify-center ${
                activeTab === "buddies" ? "bg-white shadow-sm" : "bg-transparent"
              }`}
            >
              <Feather
                name="users"
                size={14}
                color={activeTab === "buddies" ? "#C25E00" : "#6E6A63"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  activeTab === "buddies" ? "text-[#C25E00]" : "text-[#6E6A63]"
                }`}
              >
                글로벌 라이프 버디
              </Text>
            </Pressable>
          </View>

          {activeTab === "gallery" ? (
            <View>
              {my_posts.length === 0 ? (
                <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
                  <Text className="text-[16px] font-bold text-[#161514]">
                    아직 올린 포토 카드가 없어요
                  </Text>
                  <Text className="text-[14px] text-[#6E6A63] mt-1">
                    일상 기록 탭에서 첫 번째 라이프 카드를 기록해보세요.
                  </Text>
                </View>
              ) : (
                my_posts.map((post) => (
                  <Pressable
                    key={post.id}
                    onPress={() => setSelectedPostModal(post)}
                    className="mb-4 rounded-[24px] overflow-hidden bg-white border border-[#E6E3DC]"
                  >
                    <Image
                      source={{ uri: post.image_url }}
                      className="w-full h-52 bg-[#EFECE4]"
                      resizeMode="cover"
                    />
                    <View className="p-5">
                      <View className="flex-row items-center justify-between mb-2 flex-wrap gap-2">
                        <Text className="text-[18px] font-black text-[#161514] flex-1 mr-2">
                          {post.key_word}
                        </Text>
                        <View
                          className={`px-3 py-1 rounded-full ${
                            post.is_golden_card ? "bg-[#161514]" : "bg-[#FAF8F4]"
                          }`}
                        >
                          <Text
                            className={`text-xs font-bold ${
                              post.is_golden_card
                                ? "text-[#F5C26B]"
                                : "text-[#6E6A63]"
                            }`}
                          >
                            {post.is_golden_card
                              ? `CULTURE PICK · ${post.completeness_score}%`
                              : `Daily Snap · ${post.completeness_score}%`}
                          </Text>
                        </View>
                      </View>
                      <Text className="text-[15px] text-[#2C2A27] leading-6">
                        {post.caption}
                      </Text>
                      <View className="flex-row items-center justify-between mt-4 pt-3 border-t border-[#F1EFE9]">
                        <View className="flex-row items-center">
                          <Feather name="map-pin" size={12} color="#8C877E" />
                          <Text className="text-xs font-medium text-[#6E6A63] ml-1">
                            {post.city_name} · 탭하여 상세 보기
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          <Text className="text-xs font-bold text-[#161514] mr-3">
                            스크랩 {post.bookmark_count} · 고마워요{" "}
                            {post.thanks_stamp_count}
                          </Text>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              deletePostMutation.mutate(post.id);
                            }}
                            className="min-h-[44px] px-3 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                          >
                            <Feather name="trash-2" size={13} color="#B91C1C" />
                            <Text className="text-xs font-bold text-[#B91C1C] ml-1">
                              삭제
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
            /* Global Taste-Based Life Buddy Matching */
            <View>
              <View className="p-4 rounded-[20px] bg-white border border-[#E6E3DC] mb-4">
                <View className="flex-row items-center mb-1">
                  <Feather
                    name={buddy_matching_ready ? "unlock" : "users"}
                    size={14}
                    color="#C25E00"
                  />
                  <Text className="text-[14px] font-bold text-[#161514] ml-2">
                    {buddy_matching_ready
                      ? "7일 연속 학습 스트릭 달성 혜택 활성화됨"
                      : "추천 라이프 버디 리스트"}
                  </Text>
                </View>
                <Text className="text-[14px] text-[#6E6A63] mt-1 leading-6">
                  내가 설정한 관심 문화 태그와 학습 언어 취향을 바탕으로 글로벌
                  라이프 버디를 매칭합니다. 엽서 교환과 연결 상태는 DB에 영구
                  저장됩니다.
                </Text>
              </View>

              {life_buddies.map((buddy) => {
                const isConnected =
                  Boolean(buddy.is_connected) ||
                  connected_buddy_ids.includes(buddy.id);
                return (
                  <View
                    key={buddy.id}
                    className="mb-3.5 p-5 rounded-[24px] bg-white border border-[#E6E3DC]"
                  >
                    <View className="flex-row items-center justify-between mb-3">
                      <View className="flex-row items-center flex-1 mr-2">
                        <Image
                          source={{ uri: buddy.avatar_url }}
                          className="w-12 h-12 rounded-full bg-[#EFECE4] border border-[#E6E3DC] mr-3"
                        />
                        <View className="flex-1">
                          <Text className="text-[16px] font-bold text-[#161514]">
                            @{buddy.username}
                          </Text>
                          <View className="flex-row items-center mt-0.5 flex-wrap">
                            <Feather name="map-pin" size={12} color="#8C877E" />
                            <Text className="text-xs text-[#6E6A63] ml-1">
                              {buddy.city} ·{" "}
                              {buddy.native_language.toUpperCase()} ↔{" "}
                              {buddy.target_language.toUpperCase()}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View className="px-3 py-1 rounded-full bg-[#E6F4EF] border border-[#BCE3D6]">
                        <Text className="text-xs font-extrabold text-[#155E4B]">
                          취향 일치 {buddy.match_score}%
                        </Text>
                      </View>
                    </View>

                    <Text className="text-[15px] text-[#2C2A27] leading-6 mb-3">
                      “{buddy.status_message}”
                    </Text>

                    <View className="flex-row flex-wrap mb-3.5">
                      {buddy.shared_tags.map((tag) => (
                        <View
                          key={tag}
                          className="mr-2 mb-1.5 px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC]"
                        >
                          <Text className="text-xs font-semibold text-[#6E6A63]">
                            {tag}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View className="pt-3.5 border-t border-[#F1EFE9]">
                      <Text className="text-xs font-bold text-[#C25E00] mb-3">
                        최근 공유 표현 · {buddy.recent_word}
                      </Text>

                      <View className="flex-row flex-wrap items-center">
                        {buddy.recent_post && (
                          <Pressable
                            onPress={() =>
                              setSelectedPostModal(buddy.recent_post!)
                            }
                            className="min-h-[44px] mr-2 mb-2 px-3.5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                          >
                            <Feather name="image" size={14} color="#161514" />
                            <Text className="text-[#161514] text-xs font-bold ml-1.5">
                              포토 카드 보기
                            </Text>
                          </Pressable>
                        )}

                        <Pressable
                          onPress={() => {
                            setPostcardBuddy(buddy);
                            setPostcardWord(buddy.recent_word || "");
                          }}
                          className="min-h-[44px] mr-2 mb-2 px-3.5 rounded-xl bg-[#FAF8F4] border border-[#C25E00] flex-row items-center justify-center"
                        >
                          <Feather name="mail" size={14} color="#C25E00" />
                          <Text className="text-[#C25E00] text-xs font-extrabold ml-1.5">
                            엽서 주고받기
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => toggleBuddyMutation.mutate(buddy.id)}
                          disabled={toggleBuddyMutation.isPending}
                          className={`min-h-[44px] mb-2 px-4 rounded-xl flex-row items-center justify-center ${
                            isConnected ? "bg-[#155E4B]" : "bg-[#161514]"
                          }`}
                        >
                          <Feather
                            name={isConnected ? "check" : "user-plus"}
                            size={14}
                            color="#FFFFFF"
                          />
                          <Text className="text-white text-xs font-bold ml-1.5">
                            {isConnected
                              ? "라이프 버디 연결됨"
                              : "일상 스냅 교환 신청"}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Post Detail Modal */}
      <Modal
        visible={selectedPostModal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPostModal(null)}
      >
        <View className="flex-1 bg-black/60 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-[#F6F4EF] w-full max-w-[680px] rounded-t-[28px] sm:rounded-[28px] max-h-[90%] overflow-hidden">
            <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E6E3DC]">
              <Text className="text-[15px] font-bold text-[#161514]">
                라이프 카드 상세 · @{selectedPostModal?.username}
              </Text>
              <View className="flex-row items-center">
                {selectedPostModal && myPostIds.has(selectedPostModal.id) && (
                  <Pressable
                    onPress={() =>
                      deletePostMutation.mutate(selectedPostModal.id)
                    }
                    className="min-h-[44px] mr-2 px-3 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                  >
                    <Feather name="trash-2" size={14} color="#B91C1C" />
                    <Text className="text-xs font-bold text-[#B91C1C] ml-1">
                      삭제
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setSelectedPostModal(null)}
                  className="min-h-[44px] px-3.5 rounded-full bg-[#F6F4EF] flex-row items-center justify-center"
                >
                  <Feather name="x" size={16} color="#161514" />
                  <Text className="text-xs font-bold text-[#161514] ml-1">
                    닫기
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
        <View className="flex-1 bg-black/60 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-white w-full max-w-[540px] rounded-t-[28px] sm:rounded-[28px] p-6 max-h-[88%] border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-[17px] font-extrabold text-[#161514]">
                프로필 & 학습 언어 설정
              </Text>
              <Pressable
                onPress={() => setEditModalVisible(false)}
                className="min-h-[44px] px-3 rounded-full bg-[#F6F4EF] items-center justify-center"
              >
                <Feather name="x" size={16} color="#161514" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text className="text-[13px] font-bold text-[#161514] mb-1.5">
                닉네임 (Username)
              </Text>
              <TextInput
                value={draftUsername}
                onChangeText={setDraftUsername}
                placeholder="예: jihoon_seoul"
                placeholderTextColor="#8C877E"
                className="min-h-[48px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[15px] font-bold text-[#161514] mb-4"
              />

              <Text className="text-[13px] font-bold text-[#161514] mb-2">
                나의 모국어 (Native Language)
              </Text>
              <View className="flex-row flex-wrap mb-4">
                {LANG_OPTIONS.map((lang) => (
                  <Pressable
                    key={`native-${lang}`}
                    onPress={() => setDraftNativeLang(lang)}
                    className={`min-h-[44px] mr-2 mb-2 px-4 rounded-xl border items-center justify-center ${
                      draftNativeLang === lang
                        ? "bg-[#161514] border-[#161514]"
                        : "bg-[#FAF8F4] border-[#E6E3DC]"
                    }`}
                  >
                    <Text
                      className={`text-xs font-extrabold uppercase ${
                        draftNativeLang === lang
                          ? "text-white"
                          : "text-[#6E6A63]"
                      }`}
                    >
                      {lang}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text className="text-[13px] font-bold text-[#161514] mb-2">
                집중 학습 언어 (Target Language · 피드 8:2 믹스 기준)
              </Text>
              <View className="flex-row flex-wrap mb-4">
                {LANG_OPTIONS.map((lang) => (
                  <Pressable
                    key={`target-${lang}`}
                    onPress={() => setDraftTargetLang(lang)}
                    className={`min-h-[44px] mr-2 mb-2 px-4 rounded-xl border items-center justify-center ${
                      draftTargetLang === lang
                        ? "bg-[#C25E00] border-[#C25E00]"
                        : "bg-[#FAF8F4] border-[#E6E3DC]"
                    }`}
                  >
                    <Text
                      className={`text-xs font-extrabold uppercase ${
                        draftTargetLang === lang
                          ? "text-white"
                          : "text-[#6E6A63]"
                      }`}
                    >
                      {lang}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text className="text-[13px] font-bold text-[#161514] mb-2">
                관심 문화권 (Preferred Regions)
              </Text>
              <View className="flex-row flex-wrap mb-4">
                {REGION_OPTIONS.map((r) => {
                  const selected = draftRegions.includes(r.code);
                  return (
                    <Pressable
                      key={r.code}
                      onPress={() => toggleDraftRegion(r.code)}
                      className={`min-h-[44px] mr-2 mb-2 px-4 rounded-full border items-center justify-center ${
                        selected
                          ? "bg-[#161514] border-[#161514]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-bold ${
                          selected ? "text-[#F5C26B]" : "text-[#6E6A63]"
                        }`}
                      >
                        {r.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text className="text-[13px] font-bold text-[#161514] mb-2">
                관심 라이프스타일 태그 (버디 매칭 기준)
              </Text>
              <View className="flex-row flex-wrap mb-5">
                {INTEREST_TAG_PRESETS.map((tag) => {
                  const selected = draftTags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => toggleDraftTag(tag)}
                      className={`min-h-[44px] mr-2 mb-2 px-3.5 rounded-full border items-center justify-center ${
                        selected
                          ? "bg-[#155E4B] border-[#155E4B]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-bold ${
                          selected ? "text-white" : "text-[#6E6A63]"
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
              className="min-h-[50px] bg-[#161514] rounded-2xl items-center justify-center"
            >
              <Text className="text-white font-bold text-[15px]">
                {updateProfileMutation.isPending
                  ? "저장 중..."
                  : "프로필 설정 저장하기"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 1:1 Cultural Postcard Exchange Modal */}
      <Modal
        visible={Boolean(postcardBuddy)}
        transparent
        animationType="slide"
        onRequestClose={() => setPostcardBuddy(null)}
      >
        <View className="flex-1 bg-black/55 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-[#F6F4EF] w-full max-w-[540px] rounded-t-[28px] sm:rounded-[28px] p-5 max-h-[88%] border border-[#E6E3DC]">
            {postcardBuddy && (
              <>
                <View className="flex-row items-center justify-between mb-4 pb-3.5 border-b border-[#E6E3DC]">
                  <View className="flex-row items-center flex-1 mr-2">
                    <Image
                      source={{ uri: postcardBuddy.avatar_url }}
                      className="w-11 h-11 rounded-full bg-[#EFECE4] border border-[#E6E3DC] mr-3"
                    />
                    <View className="flex-1">
                      <Text className="text-[16px] font-bold text-[#161514]">
                        @{postcardBuddy.username}님과의 문화 엽서함
                      </Text>
                      <Text className="text-xs text-[#6E6A63] mt-0.5">
                        {postcardBuddy.city} ·{" "}
                        {postcardBuddy.native_language.toUpperCase()} ↔{" "}
                        {postcardBuddy.target_language.toUpperCase()} · 오늘의
                        단어 교환
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => setPostcardBuddy(null)}
                    className="min-h-[44px] px-3.5 rounded-full bg-white border border-[#E6E3DC] flex-row items-center justify-center"
                  >
                    <Feather name="x" size={15} color="#161514" />
                    <Text className="text-xs font-bold text-[#161514] ml-1">
                      닫기
                    </Text>
                  </Pressable>
                </View>

                <ScrollView
                  className="max-h-72 mb-4"
                  showsVerticalScrollIndicator={false}
                >
                  {isPostcardLoading ? (
                    <View className="py-10 items-center">
                      <ActivityIndicator size="small" color="#C25E00" />
                      <Text className="text-[14px] text-[#6E6A63] mt-2">
                        주고받은 엽서를 불러오는 중...
                      </Text>
                    </View>
                  ) : (postcardData?.messages?.length || 0) === 0 ? (
                    <View className="py-8 px-4 rounded-2xl bg-white border border-[#E6E3DC] items-center">
                      <Feather name="mail" size={24} color="#C25E00" />
                      <Text className="text-[15px] font-bold text-[#161514] text-center mt-2">
                        아직 주고받은 문화 엽서가 없어요.
                      </Text>
                      <Text className="text-[14px] text-[#6E6A63] text-center mt-1 leading-5">
                        첫 엽서와 오늘의 단어를 보내면 자동으로 라이프 버디가
                        연결되고 +10pt가 적립됩니다.
                      </Text>
                    </View>
                  ) : (
                    postcardData?.messages.map((msg: BuddyMessage) => {
                      const isMine = msg.sender_id === user.id;
                      return (
                        <View
                          key={msg.id}
                          className={`mb-3 p-4 rounded-2xl border ${
                            isMine
                              ? "bg-white border-[#C25E00] ml-6"
                              : "bg-white border-[#E6E3DC] mr-6"
                          }`}
                        >
                          <View className="flex-row items-center justify-between mb-1.5">
                            <Text className="text-xs font-extrabold text-[#161514]">
                              {isMine
                                ? `나 (@${user.username})`
                                : `@${
                                    msg.sender_username ||
                                    postcardBuddy.username
                                  }`}
                            </Text>
                            <Text className="text-xs text-[#8C877E]">
                              {new Date(msg.created_at).toLocaleDateString()}
                            </Text>
                          </View>

                          {Boolean(msg.shared_word) && (
                            <View className="self-start px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] mb-2">
                              <Text className="text-xs font-bold text-[#155E4B]">
                                오늘의 교환 단어 · {msg.shared_word}
                              </Text>
                            </View>
                          )}

                          <Text className="text-[15px] text-[#2C2A27] leading-6">
                            {msg.message}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                <View className="bg-white p-4 rounded-2xl border border-[#E6E3DC]">
                  <Text className="text-xs font-bold text-[#6E6A63] mb-1.5">
                    오늘 함께 나누고 싶은 로컬 단어 (선택)
                  </Text>
                  <TextInput
                    value={postcardWord}
                    onChangeText={setPostcardWord}
                    placeholder="예: Sobremesa, 정(情), Fika..."
                    placeholderTextColor="#8C877E"
                    className="min-h-[46px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-[#161514] mb-3"
                  />

                  <Text className="text-xs font-bold text-[#6E6A63] mb-1.5">
                    엽서 메시지
                  </Text>
                  <TextInput
                    value={postcardText}
                    onChangeText={setPostcardText}
                    placeholder={`@${postcardBuddy.username}님에게 오늘의 일상 문화 이야기를 전해보세요...`}
                    placeholderTextColor="#8C877E"
                    multiline
                    numberOfLines={3}
                    className="bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3.5 py-2.5 text-[15px] text-[#161514] mb-3.5 min-h-[76px] leading-6"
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
                    className={`min-h-[48px] rounded-xl items-center justify-center flex-row ${
                      sendPostcardMutation.isPending || !postcardText.trim()
                        ? "bg-[#C8C3B8]"
                        : "bg-[#161514]"
                    }`}
                  >
                    <Feather name="send" size={14} color="#F5C26B" />
                    <Text className="text-white text-[14px] font-bold ml-2">
                      {sendPostcardMutation.isPending
                        ? "전송 중..."
                        : "문화 엽서 보내기 (+10pt)"}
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
