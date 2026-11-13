import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  TextInput,
  Modal,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withSpring,
} from "react-native-reanimated";
import {
  completeStudySession,
  createBookmarkScrap,
  deleteBookmark,
  evaluatePronunciationShadowing,
  fetchBookmarks,
  fetchStudyQuiz,
  playVoiceOrSpeak,
  updateBookmarkMastery,
} from "../../lib/api";
import { CompleteStudyResponse, ShadowingResult } from "../../lib/types";

export default function StudyPipelineScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [subTab, setSubTab] = useState<"quiz" | "srs" | "vocab">("quiz");

  const [srsIdx, setSrsIdx] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [isShadowing, setIsShadowing] = useState(false);
  const [shadowResult, setShadowResult] = useState<ShadowingResult | null>(
    null
  );
  const [srsToast, setSrsToast] = useState<string | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(
    null
  );
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [completedResult, setCompletedResult] =
    useState<CompleteStudyResponse | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [vocabSearch, setVocabSearch] = useState("");
  const [vocabFilter, setVocabFilter] = useState<
    "all" | "pending" | "mastered"
  >("all");
  const [addWordModalVisible, setAddWordModalVisible] = useState(false);
  const [newWord, setNewWord] = useState("");
  const [newSentence, setNewSentence] = useState("");
  const [newMeaning, setNewMeaning] = useState("");

  const cardShake = useSharedValue(0);
  const cardScale = useSharedValue(1);

  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cardShake.value }, { scale: cardScale.value }],
  }));

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["studyQuiz"],
    queryFn: fetchStudyQuiz,
  });

  const { data: bookmarksData, isLoading: loadingBookmarks } = useQuery({
    queryKey: ["bookmarks"],
    queryFn: () => fetchBookmarks(),
  });

  const completeMutation = useMutation({
    mutationFn: completeStudySession,
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setCompletedResult(res);
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
    },
  });

  const deleteBookmarkMutation = useMutation({
    mutationFn: (id: string) => deleteBookmark(id),
    onSuccess: () => {
      Haptics.selectionAsync().catch(() => {});
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
    },
  });

  const addBookmarkMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setAddWordModalVisible(false);
      setNewWord("");
      setNewSentence("");
      setNewMeaning("");
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
    },
  });

  const questions = data?.quiz || [];
  const currentQuestion = questions[currentIdx];
  const bookmarks = bookmarksData?.bookmarks || [];

  const filteredBookmarks = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (vocabFilter === "pending" && b.is_reviewed) return false;
      if (vocabFilter === "mastered" && !b.is_reviewed) return false;
      if (!q) return true;
      return (
        b.saved_word.toLowerCase().includes(q) ||
        b.saved_sentence.toLowerCase().includes(q) ||
        b.contextual_meaning.toLowerCase().includes(q) ||
        b.post_city_name.toLowerCase().includes(q)
      );
    });
  }, [bookmarks, vocabFilter, vocabSearch]);

  const handlePlayAudio = (
    key: string,
    text: string,
    langCode: string,
    audioUrl?: string | null
  ) => {
    Haptics.selectionAsync().catch(() => {});
    playVoiceOrSpeak({
      audioUrl,
      text,
      langCode,
      onStart: () => setSpeakingId(key),
      onEnd: () => setSpeakingId(null),
    });
  };

  const handleSelectOption = (idx: number) => {
    if (isAnswerChecked || !currentQuestion) return;
    setSelectedOptionIdx(idx);
    setIsAnswerChecked(true);

    const isCorrect = idx === currentQuestion.correct_index;
    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      cardScale.value = withSequence(
        withSpring(1.02, { damping: 8 }),
        withSpring(1, { damping: 12 })
      );
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => {}
      );
      cardShake.value = withSequence(
        withTiming(-10, { duration: 60 }),
        withTiming(10, { duration: 60 }),
        withTiming(-6, { duration: 60 }),
        withTiming(0, { duration: 60 })
      );
    }
  };

  const handleNextQuestion = () => {
    if (!currentQuestion) return;
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOptionIdx(null);
      setIsAnswerChecked(false);
    } else {
      completeMutation.mutate({
        reviewed_word: currentQuestion.saved_word,
        correct_count: correctCount,
        total_count: questions.length,
      });
    }
  };

  const handleRestartQuiz = () => {
    setCompletedResult(null);
    setCurrentIdx(0);
    setSelectedOptionIdx(null);
    setIsAnswerChecked(false);
    setCorrectCount(0);
    refetch();
  };

  const handleCreateCustomBookmark = () => {
    if (!newWord.trim() || !newSentence.trim()) return;
    addBookmarkMutation.mutate({
      post_id: "",
      saved_word: newWord.trim(),
      saved_sentence: newSentence.trim(),
      contextual_meaning:
        newMeaning.trim() || "내 스터디 단어장에 직접 추가한 표현",
    });
  };

  const srsMutation = useMutation({
    mutationFn: (vars: {
      bookmarkId: string;
      rating: "hard" | "good" | "easy";
    }) => updateBookmarkMastery(vars.bookmarkId, vars.rating),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      setIsCardFlipped(false);
      setShadowResult(null);
      if (bookmarks.length > 1) {
        setSrsIdx((prev) => (prev + 1) % bookmarks.length);
      }
      const msg =
        res.points_awarded > 0
          ? `마스터리 Lv.${res.bookmark.mastery_level} 달성! (+${res.points_awarded} Cultural P)`
          : "어려움 표시됨 · 다음 복습 순번에 다시 보여드릴게요.";
      setSrsToast(msg);
      setTimeout(() => setSrsToast(null), 2800);
    },
  });

  const activeSrsCard =
    bookmarks.length > 0 ? bookmarks[srsIdx % bookmarks.length] : null;

  const handleRunShadowing = async () => {
    if (!activeSrsCard || isShadowing) return;
    setIsShadowing(true);
    setShadowResult(null);
    const result = await evaluatePronunciationShadowing({
      targetText: activeSrsCard.saved_sentence,
      langCode: activeSrsCard.post_language_code || "es",
    });
    setShadowResult(result);
    setIsShadowing(false);
  };

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Editorial Study Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-12 pb-3.5 px-4">
          <View className="flex-row items-center justify-between flex-wrap gap-2">
            <View className="flex-1 mr-2">
              <Text className="text-xs font-bold text-[#C25E00] uppercase tracking-widest mb-1">
                DAILY STUDY LOOP
              </Text>
              <Text className="text-[22px] font-black text-[#161514] tracking-tight">
                나의 스터디 파이프라인
              </Text>
              <Text className="text-[14px] text-[#6E6A63] mt-0.5">
                스크랩한 실제 사진과 문장으로 3분 복습을 완성하세요
              </Text>
            </View>

            <View className="flex-row items-center">
              <View className="min-h-[44px] px-3.5 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center">
                <Feather name="zap" size={14} color="#C25E00" />
                <Text className="text-xs font-extrabold text-[#161514] ml-1">
                  {completedResult?.streak_count ?? data?.streak_count ?? 7}일
                </Text>
              </View>
              <View className="ml-2 min-h-[44px] px-3.5 rounded-2xl bg-[#161514] flex-row items-center justify-center">
                <Feather name="bookmark" size={13} color="#F5C26B" />
                <Text className="text-xs font-bold text-white ml-1.5">
                  {bookmarks.length || data?.collected_words_count || 0}단어
                </Text>
              </View>
            </View>
          </View>

          {/* 3-Segment Editorial Switcher */}
          <View className="flex-row bg-[#EFECE4] p-1 rounded-2xl mt-4">
            <Pressable
              onPress={() => setSubTab("quiz")}
              className={`min-h-[44px] flex-1 rounded-xl flex-row items-center justify-center ${
                subTab === "quiz" ? "bg-white shadow-sm" : "bg-transparent"
              }`}
            >
              <Feather
                name="check-circle"
                size={14}
                color={subTab === "quiz" ? "#161514" : "#6E6A63"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  subTab === "quiz" ? "text-[#161514]" : "text-[#6E6A63]"
                }`}
              >
                3분 퀴즈
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setSubTab("srs")}
              className={`min-h-[44px] flex-1 rounded-xl flex-row items-center justify-center ${
                subTab === "srs" ? "bg-white shadow-sm" : "bg-transparent"
              }`}
            >
              <Feather
                name="layers"
                size={14}
                color={subTab === "srs" ? "#155E4B" : "#6E6A63"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  subTab === "srs" ? "text-[#155E4B]" : "text-[#6E6A63]"
                }`}
              >
                플래시카드·쉐도잉
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setSubTab("vocab")}
              className={`min-h-[44px] flex-1 rounded-xl flex-row items-center justify-center ${
                subTab === "vocab" ? "bg-white shadow-sm" : "bg-transparent"
              }`}
            >
              <Feather
                name="book-open"
                size={14}
                color={subTab === "vocab" ? "#C25E00" : "#6E6A63"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  subTab === "vocab" ? "text-[#C25E00]" : "text-[#6E6A63]"
                }`}
              >
                단어장 ({bookmarks.length})
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 44 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {subTab === "srs" ? (
            /* SRS Flashcard & Pronunciation Shadowing Mode */
            <View>
              {srsToast && (
                <View className="mb-4 px-4 py-3 rounded-2xl bg-[#155E4B] flex-row items-center justify-center">
                  <Feather name="check-circle" size={16} color="#FFFFFF" />
                  <Text className="text-white text-[13px] font-bold ml-2">
                    {srsToast}
                  </Text>
                </View>
              )}

              {!activeSrsCard ? (
                <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
                  <Text className="text-[16px] font-bold text-[#161514]">
                    아직 플래시카드로 복습할 단어가 없어요
                  </Text>
                </View>
              ) : (
                <View>
                  <View className="flex-row items-center justify-between mb-3">
                    <Text className="text-xs font-extrabold text-[#155E4B] uppercase tracking-wider">
                      SRS CARD {(srsIdx % bookmarks.length) + 1} /{" "}
                      {bookmarks.length}
                    </Text>
                    <View className="px-3 py-1 rounded-full bg-white border border-[#E6E3DC]">
                      <Text className="text-xs font-bold text-[#161514]">
                        현재 Lv.{activeSrsCard.mastery_level} ·{" "}
                        {activeSrsCard.is_reviewed ? "복습 완료" : "미복습"}
                      </Text>
                    </View>
                  </View>

                  {/* Flippable Editorial Flashcard */}
                  <Pressable
                    onPress={() => setIsCardFlipped((prev) => !prev)}
                    className="rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden shadow-sm mb-4"
                  >
                    {activeSrsCard.post_image_url ? (
                      <Image
                        source={{ uri: activeSrsCard.post_image_url }}
                        className="w-full h-52 bg-[#EFECE4]"
                        resizeMode="cover"
                      />
                    ) : null}

                    <View className="p-6 items-center">
                      <View className="px-3 py-1 rounded-full bg-[#FAF8F4] border border-[#E6E3DC] mb-3">
                        <Text className="text-xs font-bold text-[#6E6A63] uppercase tracking-wider">
                          {isCardFlipped
                            ? "뒷면 · 뜻 & 문화적 맥락"
                            : `앞면 · ${(
                                activeSrsCard.post_language_code || "es"
                              ).toUpperCase()} · ${
                                activeSrsCard.post_city_name || "Lensi"
                              }`}
                        </Text>
                      </View>

                      <Text className="text-[26px] font-black text-[#161514] text-center tracking-tight">
                        {activeSrsCard.saved_word}
                      </Text>

                      {!isCardFlipped ? (
                        <View className="mt-3 items-center">
                          <Text className="text-[16px] text-[#2C2A27] text-center leading-6">
                            “{activeSrsCard.saved_sentence}”
                          </Text>
                          <View className="flex-row items-center mt-5 px-4 py-2 rounded-full bg-[#FAF8F4] border border-[#E6E3DC]">
                            <Feather
                              name="refresh-cw"
                              size={13}
                              color="#C25E00"
                            />
                            <Text className="text-xs font-bold text-[#C25E00] ml-1.5">
                              카드를 탭해서 뜻과 문화 팁 확인하기
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <View className="w-full mt-4 p-4 rounded-2xl bg-[#FAF8F4] border-l-[3px] border-[#C25E00]">
                          <Text className="text-xs font-extrabold text-[#C25E00] uppercase tracking-wider mb-1">
                            문맥적 의미
                          </Text>
                          <Text className="text-[15px] text-[#161514] leading-6 font-medium">
                            {activeSrsCard.contextual_meaning}
                          </Text>
                          {activeSrsCard.post_cultural_tip ? (
                            <Text className="text-[14px] text-[#6E6A63] mt-2.5 leading-5">
                              {activeSrsCard.post_cultural_tip}
                            </Text>
                          ) : null}
                        </View>
                      )}
                    </View>
                  </Pressable>

                  {/* Audio Speed + Pronunciation Shadowing Studio */}
                  <View className="p-5 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
                    <View className="flex-row items-center mb-3">
                      <Feather name="mic" size={15} color="#161514" />
                      <Text className="text-[15px] font-bold text-[#161514] ml-2">
                        원어민 음성 따라 말하기 (Shadowing)
                      </Text>
                    </View>

                    <View className="flex-row flex-wrap items-center mb-1">
                      <Pressable
                        onPress={() =>
                          playVoiceOrSpeak({
                            audioUrl: activeSrsCard.post_audio_url,
                            text: activeSrsCard.saved_sentence,
                            langCode: activeSrsCard.post_language_code || "es",
                            rate: 0.92,
                            onStart: () => setSpeakingId("srs-normal"),
                            onEnd: () => setSpeakingId(null),
                          })
                        }
                        className={`min-h-[44px] mr-2 mb-2 px-4 rounded-xl border flex-row items-center justify-center ${
                          speakingId === "srs-normal"
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        <Feather
                          name="volume-2"
                          size={14}
                          color={
                            speakingId === "srs-normal" ? "#F5C26B" : "#161514"
                          }
                        />
                        <Text
                          className={`text-[13px] font-bold ml-1.5 ${
                            speakingId === "srs-normal"
                              ? "text-white"
                              : "text-[#161514]"
                          }`}
                        >
                          {speakingId === "srs-normal"
                            ? "재생 중..."
                            : "1.0x 원어민 발음"}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          playVoiceOrSpeak({
                            audioUrl: activeSrsCard.post_audio_url,
                            text: activeSrsCard.saved_sentence,
                            langCode: activeSrsCard.post_language_code || "es",
                            rate: 0.6,
                            onStart: () => setSpeakingId("srs-slow"),
                            onEnd: () => setSpeakingId(null),
                          })
                        }
                        className={`min-h-[44px] mr-2 mb-2 px-4 rounded-xl border flex-row items-center justify-center ${
                          speakingId === "srs-slow"
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        <Feather
                          name="sliders"
                          size={14}
                          color={
                            speakingId === "srs-slow" ? "#F5C26B" : "#161514"
                          }
                        />
                        <Text
                          className={`text-[13px] font-bold ml-1.5 ${
                            speakingId === "srs-slow"
                              ? "text-white"
                              : "text-[#161514]"
                          }`}
                        >
                          0.6x 느리게 듣기
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={handleRunShadowing}
                        disabled={isShadowing}
                        className={`min-h-[44px] mb-2 px-4 rounded-xl flex-row items-center justify-center ${
                          isShadowing ? "bg-[#B91C1C]" : "bg-[#155E4B]"
                        }`}
                      >
                        <Feather name="mic" size={14} color="#FFFFFF" />
                        <Text className="text-white text-[13px] font-bold ml-1.5">
                          {isShadowing
                            ? "음성 인식 중..."
                            : "따라 말하기 체크"}
                        </Text>
                      </Pressable>
                    </View>

                    {shadowResult && (
                      <View className="mt-2 p-4 rounded-2xl bg-[#FAF8F4] border border-[#BCE3D6]">
                        <View className="flex-row items-center justify-between mb-1.5">
                          <Text className="text-xs font-extrabold text-[#155E4B] uppercase tracking-wider">
                            발음 쉐도잉 정확도
                          </Text>
                          <View className="px-3 py-0.5 rounded-full bg-[#155E4B]">
                            <Text className="text-white text-xs font-black">
                              {shadowResult.accuracyScore}%
                            </Text>
                          </View>
                        </View>
                        <Text className="text-[14px] text-[#6E6A63] mb-1 leading-5">
                          인식된 발화: “{shadowResult.recognizedText}”
                        </Text>
                        <Text className="text-[15px] font-bold text-[#155E4B] leading-6">
                          {shadowResult.feedback}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* SRS 3-Level Spaced Repetition Rating Buttons */}
                  <View className="p-4 rounded-[24px] bg-[#161514]">
                    <Text className="text-[#C8C3B8] text-[13px] font-bold mb-3 text-center">
                      이 표현이 얼마나 잘 기억났나요? (DB 마스터리 즉시 반영)
                    </Text>
                    <View className="flex-row justify-between">
                      <Pressable
                        onPress={() =>
                          srsMutation.mutate({
                            bookmarkId: activeSrsCard.id,
                            rating: "hard",
                          })
                        }
                        disabled={srsMutation.isPending}
                        className="min-h-[56px] flex-1 mr-2 py-2.5 px-2 rounded-2xl bg-[#262422] border border-[#423D36] items-center justify-center"
                      >
                        <Text className="text-[#FCA5A5] text-[14px] font-bold">
                          어려움
                        </Text>
                        <Text className="text-[#A39E93] text-xs mt-0.5">
                          다시 복습
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          srsMutation.mutate({
                            bookmarkId: activeSrsCard.id,
                            rating: "good",
                          })
                        }
                        disabled={srsMutation.isPending}
                        className="min-h-[56px] flex-1 mx-1 py-2.5 px-2 rounded-2xl bg-[#155E4B] items-center justify-center"
                      >
                        <Text className="text-white text-[14px] font-bold">
                          보통
                        </Text>
                        <Text className="text-[#A7F3D0] text-xs mt-0.5">
                          Lv+1 · +5P
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          srsMutation.mutate({
                            bookmarkId: activeSrsCard.id,
                            rating: "easy",
                          })
                        }
                        disabled={srsMutation.isPending}
                        className="min-h-[56px] flex-1 ml-2 py-2.5 px-2 rounded-2xl bg-[#F5C26B] items-center justify-center"
                      >
                        <Text className="text-[#161514] text-[14px] font-extrabold">
                          완벽
                        </Text>
                        <Text className="text-[#161514] text-xs font-bold mt-0.5">
                          Lv+2 · +10P
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}
            </View>
          ) : subTab === "vocab" ? (
            /* Vocabulary Book Tab */
            <View>
              <View className="flex-row items-center justify-between mb-3.5">
                <View className="min-h-[48px] flex-1 flex-row items-center bg-white border border-[#E6E3DC] rounded-2xl px-4 mr-2.5">
                  <Feather name="search" size={16} color="#8C877E" />
                  <TextInput
                    value={vocabSearch}
                    onChangeText={setVocabSearch}
                    placeholder="저장한 단어, 문장, 도시 검색..."
                    placeholderTextColor="#8C877E"
                    className="flex-1 text-[15px] text-[#161514] ml-2.5 py-2"
                  />
                </View>
                <Pressable
                  onPress={() => setAddWordModalVisible(true)}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#161514] flex-row items-center justify-center"
                >
                  <Feather name="plus" size={15} color="#F5C26B" />
                  <Text className="text-white text-[13px] font-bold ml-1.5">
                    직접 추가
                  </Text>
                </Pressable>
              </View>

              {/* Filter Chips */}
              <View className="flex-row flex-wrap mb-4">
                {[
                  { key: "all", label: `전체 (${bookmarks.length})` },
                  {
                    key: "pending",
                    label: `복습 필요 (${
                      bookmarks.filter((b) => !b.is_reviewed).length
                    })`,
                  },
                  {
                    key: "mastered",
                    label: `복습 완료 (${
                      bookmarks.filter((b) => b.is_reviewed).length
                    })`,
                  },
                ].map((chip) => (
                  <Pressable
                    key={chip.key}
                    onPress={() => setVocabFilter(chip.key as any)}
                    className={`min-h-[44px] mr-2 mb-1.5 px-4 rounded-full border items-center justify-center ${
                      vocabFilter === chip.key
                        ? "bg-[#161514] border-[#161514]"
                        : "bg-white border-[#E6E3DC]"
                    }`}
                  >
                    <Text
                      className={`text-[13px] font-bold ${
                        vocabFilter === chip.key
                          ? "text-white"
                          : "text-[#6E6A63]"
                      }`}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {loadingBookmarks ? (
                <ActivityIndicator size="small" color="#C25E00" />
              ) : filteredBookmarks.length === 0 ? (
                <View className="p-8 rounded-[24px] bg-white border border-[#E6E3DC] items-center">
                  <Text className="text-[16px] font-bold text-[#161514]">
                    조건에 맞는 스크랩 단어가 아직 없어요
                  </Text>
                  <Text className="text-[14px] text-[#6E6A63] mt-1.5 text-center leading-5">
                    피드나 탐색 탭에서 마음에 드는 단어를 탭하거나 직접
                    추가해보세요.
                  </Text>
                </View>
              ) : (
                filteredBookmarks.map((b) => {
                  const isSpeaking = speakingId === `vocab-${b.id}`;
                  return (
                    <View
                      key={b.id}
                      className="mb-3.5 rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden"
                    >
                      <View className="flex-row p-4">
                        {b.post_image_url ? (
                          <Image
                            source={{ uri: b.post_image_url }}
                            className="w-20 h-20 rounded-2xl bg-[#EFECE4] mr-3.5"
                            resizeMode="cover"
                          />
                        ) : (
                          <View className="w-20 h-20 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] items-center justify-center mr-3.5">
                            <Feather
                              name="book-open"
                              size={22}
                              color="#C25E00"
                            />
                          </View>
                        )}

                        <View className="flex-1">
                          <View className="flex-row items-center justify-between flex-wrap gap-1">
                            <Text className="text-[18px] font-black text-[#161514] flex-1 mr-2">
                              {b.saved_word}
                            </Text>
                            <View
                              className={`px-2.5 py-1 rounded-full ${
                                b.is_reviewed ? "bg-[#E6F4EF]" : "bg-[#FAF8F4]"
                              }`}
                            >
                              <Text
                                className={`text-xs font-bold ${
                                  b.is_reviewed
                                    ? "text-[#155E4B]"
                                    : "text-[#C25E00]"
                                }`}
                              >
                                Lv.{b.mastery_level} ·{" "}
                                {b.is_reviewed ? "완료" : "미복습"}
                              </Text>
                            </View>
                          </View>

                          <Text className="text-xs font-semibold text-[#8C877E] mt-0.5">
                            {(b.post_language_code || "es").toUpperCase()} ·{" "}
                            {b.post_city_name || "나의 단어장"}
                          </Text>

                          <Text className="text-[15px] text-[#2C2A27] font-medium mt-2 leading-6">
                            “{b.saved_sentence}”
                          </Text>
                        </View>
                      </View>

                      <View className="px-4 pb-4">
                        <View className="p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] mb-3">
                          <Text className="text-[14px] text-[#2C2A27] leading-5">
                            {b.contextual_meaning}
                          </Text>
                        </View>

                        <View className="flex-row items-center justify-between">
                          <Pressable
                            onPress={() =>
                              handlePlayAudio(
                                `vocab-${b.id}`,
                                `${b.saved_word}. ${b.saved_sentence}`,
                                b.post_language_code || "es",
                                b.post_audio_url
                              )
                            }
                            className={`min-h-[44px] px-4 rounded-xl border flex-row items-center justify-center ${
                              isSpeaking
                                ? "bg-[#161514] border-[#161514]"
                                : "bg-[#FAF8F4] border-[#E6E3DC]"
                            }`}
                          >
                            <Feather
                              name="volume-2"
                              size={14}
                              color={isSpeaking ? "#F5C26B" : "#161514"}
                            />
                            <Text
                              className={`text-xs font-bold ml-1.5 ${
                                isSpeaking ? "text-white" : "text-[#161514]"
                              }`}
                            >
                              {isSpeaking ? "재생 중..." : "원어민 발음 듣기"}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => deleteBookmarkMutation.mutate(b.id)}
                            disabled={deleteBookmarkMutation.isPending}
                            className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E6E3DC] flex-row items-center justify-center"
                          >
                            <Feather name="trash-2" size={14} color="#B91C1C" />
                            <Text className="text-xs font-bold text-[#B91C1C] ml-1.5">
                              삭제
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          ) : isLoading ? (
            <View className="py-16 items-center">
              <ActivityIndicator size="large" color="#C25E00" />
              <Text className="text-[15px] text-[#6E6A63] mt-3">
                스크랩한 일상 사진들로 맞춤 퀴즈를 생성하는 중...
              </Text>
            </View>
          ) : completedResult ? (
            /* Completion Screen + Co-op Life Mission Nudge */
            <View className="p-6 rounded-[24px] bg-white border border-[#E6E3DC] items-center shadow-sm">
              <View className="w-16 h-16 rounded-full bg-[#161514] items-center justify-center mb-4">
                <Feather name="award" size={28} color="#F5C26B" />
              </View>
              <Text className="text-[20px] font-black text-[#161514] text-center">
                오늘의 3분 스터디 완주 · {completedResult.streak_count}일 스트릭
              </Text>
              <Text className="text-[15px] text-[#6E6A63] text-center mt-1.5">
                정답 {correctCount}/{questions.length} · Cultural Points{" "}
                <Text className="font-extrabold text-[#C25E00]">
                  {completedResult.cultural_points}P (+25P 획득)
                </Text>
              </Text>

              <View className="w-full mt-6 p-5 rounded-2xl bg-[#161514]">
                <View className="flex-row items-center justify-between mb-1.5">
                  <Text className="text-[#F5C26B] text-xs font-bold uppercase tracking-wider">
                    {completedResult.coop_mission.title}
                  </Text>
                  <Text className="text-[#86EFAC] text-xs font-bold">
                    +{completedResult.coop_mission.reward_points}P 보너스
                  </Text>
                </View>

                <Text className="text-white text-[17px] font-bold mt-1 leading-6">
                  “{completedResult.coop_mission.prompt}”
                </Text>
                <Text className="text-[#C8C3B8] text-[15px] mt-2 leading-6">
                  오늘 복습한 핵심 표현{" "}
                  <Text className="text-[#F5C26B] font-extrabold">
                    [{completedResult.coop_mission.target_word}]
                  </Text>
                  을(를) 활용해 내 일상을 올리면, 단어를 공유한 원작자에게도
                  감사 알림이 전달됩니다.
                </Text>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/(tabs)/post",
                      params: {
                        missionWord: completedResult.coop_mission.target_word,
                      },
                    })
                  }
                  className="mt-4 min-h-[48px] bg-[#F5C26B] rounded-xl items-center justify-center flex-row"
                >
                  <Feather name="camera" size={16} color="#161514" />
                  <Text className="text-[#161514] font-extrabold text-[14px] ml-2">
                    {completedResult.coop_mission.cta_label}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={handleRestartQuiz}
                className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
              >
                <Feather name="refresh-cw" size={14} color="#161514" />
                <Text className="text-[13px] font-bold text-[#161514] ml-2">
                  스크랩 단어 다시 복습하기
                </Text>
              </Pressable>
            </View>
          ) : currentQuestion ? (
            /* Interactive Editorial Quiz Card */
            <View>
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-xs font-extrabold text-[#C25E00] uppercase tracking-wider">
                  문제 {currentIdx + 1} / {questions.length} ·{" "}
                  {currentQuestion.type_label}
                </Text>
                <View className="flex-row items-center">
                  <Feather name="map-pin" size={12} color="#6E6A63" />
                  <Text className="text-xs font-semibold text-[#6E6A63] ml-1">
                    {currentQuestion.city_name}
                  </Text>
                </View>
              </View>
              <View className="w-full h-2.5 bg-[#E6E3DC] rounded-full overflow-hidden mb-5">
                <View
                  style={{
                    width: `${((currentIdx + 1) / questions.length) * 100}%`,
                  }}
                  className="h-full bg-[#161514] rounded-full"
                />
              </View>

              <Animated.View
                style={animatedCardStyle}
                className="rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden shadow-sm"
              >
                {currentQuestion.image_url ? (
                  <View className="relative h-56 bg-[#161514]">
                    <Image
                      source={{ uri: currentQuestion.image_url }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                    <LinearGradient
                      colors={["transparent", "rgba(18,17,16,0.85)"]}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        paddingHorizontal: 16,
                        paddingTop: 40,
                        paddingBottom: 14,
                      }}
                    >
                      <Text className="text-white text-[15px] font-semibold leading-6">
                        {currentQuestion.type === "fill_blank"
                          ? currentQuestion.masked_sentence
                          : `“${currentQuestion.saved_sentence}”`}
                      </Text>
                    </LinearGradient>
                  </View>
                ) : null}

                <View className="p-5">
                  <Pressable
                    onPress={() =>
                      handlePlayAudio(
                        `quiz-${currentQuestion.id}`,
                        currentQuestion.type === "audio_select"
                          ? currentQuestion.saved_sentence
                          : `${currentQuestion.saved_word}. ${currentQuestion.saved_sentence}`,
                        currentQuestion.language_code,
                        currentQuestion.audio_url
                      )
                    }
                    className={`min-h-[48px] mb-4 px-4 rounded-2xl flex-row items-center justify-between ${
                      currentQuestion.type === "audio_select"
                        ? "bg-[#161514]"
                        : "bg-[#FAF8F4] border border-[#E6E3DC]"
                    }`}
                  >
                    <View className="flex-row items-center flex-1 mr-2">
                      <Feather
                        name="volume-2"
                        size={16}
                        color={
                          currentQuestion.type === "audio_select"
                            ? "#F5C26B"
                            : "#C25E00"
                        }
                      />
                      <Text
                        className={`text-[13px] font-bold ml-2 ${
                          currentQuestion.type === "audio_select"
                            ? "text-white"
                            : "text-[#161514]"
                        }`}
                      >
                        {speakingId === `quiz-${currentQuestion.id}`
                          ? "원어민 발음 재생 중..."
                          : currentQuestion.type === "audio_select"
                          ? "탭해서 원어민 보이스 노트 듣기"
                          : "예문 원어민 발음 들어보기"}
                      </Text>
                    </View>
                    <Text
                      className={`text-xs font-extrabold uppercase ${
                        currentQuestion.type === "audio_select"
                          ? "text-[#F5C26B]"
                          : "text-[#6E6A63]"
                      }`}
                    >
                      {currentQuestion.language_code}
                    </Text>
                  </Pressable>

                  <Text className="text-[17px] font-bold text-[#161514] mb-4 leading-6">
                    Q. {currentQuestion.prompt}
                  </Text>

                  {/* 4 Options */}
                  {currentQuestion.options.map((option, idx) => {
                    const isSelected = selectedOptionIdx === idx;
                    const isCorrectOption =
                      idx === currentQuestion.correct_index;

                    let bgStyle = "bg-[#FAF8F4] border-[#E6E3DC]";
                    let textStyle = "text-[#161514]";

                    if (isAnswerChecked) {
                      if (isCorrectOption) {
                        bgStyle = "bg-[#E6F4EF] border-[#155E4B]";
                        textStyle = "text-[#155E4B] font-bold";
                      } else if (isSelected && !isCorrectOption) {
                        bgStyle = "bg-[#FEF2F2] border-[#DC2626]";
                        textStyle = "text-[#991B1B] font-bold";
                      }
                    } else if (isSelected) {
                      bgStyle = "bg-[#EFECE4] border-[#161514]";
                    }

                    return (
                      <Pressable
                        key={`${idx}-${option}`}
                        onPress={() => handleSelectOption(idx)}
                        className={`min-h-[54px] mb-2.5 px-4 py-3 rounded-2xl border ${bgStyle} flex-row items-center`}
                      >
                        <View className="w-7 h-7 rounded-full bg-white border border-[#D6D2C8] items-center justify-center mr-3">
                          <Text className="text-xs font-extrabold text-[#161514]">
                            {idx + 1}
                          </Text>
                        </View>
                        <Text
                          className={`text-[15px] flex-1 leading-6 ${textStyle}`}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    );
                  })}

                  {/* Feedback & Cultural Hint Drawer */}
                  {isAnswerChecked && (
                    <View
                      className={`mt-3 p-4 rounded-2xl border ${
                        selectedOptionIdx === currentQuestion.correct_index
                          ? "bg-[#E6F4EF] border-[#BCE3D6]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Text className="text-[15px] font-extrabold text-[#161514] mb-1.5 leading-6">
                        {selectedOptionIdx === currentQuestion.correct_index
                          ? "정답입니다! 현지 맥락을 정확히 기억하고 계시네요."
                          : `정답은 "${currentQuestion.correct_answer}" 입니다.`}
                      </Text>
                      <Text className="text-[15px] text-[#2C2A27] leading-6">
                        {currentQuestion.cultural_hint}
                      </Text>

                      <Pressable
                        onPress={handleNextQuestion}
                        disabled={completeMutation.isPending}
                        className="mt-4 min-h-[48px] bg-[#161514] rounded-xl items-center justify-center flex-row"
                      >
                        <Text className="text-white text-[14px] font-bold mr-1.5">
                          {currentIdx + 1 < questions.length
                            ? "다음 문제로"
                            : "오늘의 복습 완료하고 스트릭 받기"}
                        </Text>
                        <Feather name="arrow-right" size={15} color="#F5C26B" />
                      </Pressable>
                    </View>
                  )}
                </View>
              </Animated.View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Add Custom Bookmark Modal */}
      <Modal
        visible={addWordModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddWordModalVisible(false)}
      >
        <View className="flex-1 bg-black/55 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-white w-full max-w-[540px] rounded-t-[28px] sm:rounded-[28px] p-6 border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-[17px] font-extrabold text-[#161514]">
                내 단어장에 표현 직접 추가
              </Text>
              <Pressable
                onPress={() => setAddWordModalVisible(false)}
                className="min-h-[44px] px-3 rounded-full bg-[#F6F4EF] items-center justify-center"
              >
                <Feather name="x" size={16} color="#161514" />
              </Pressable>
            </View>

            <Text className="text-[13px] font-bold text-[#161514] mb-1.5">
              저장할 단어 / 핵심 표현
            </Text>
            <TextInput
              value={newWord}
              onChangeText={setNewWord}
              placeholder="예: Lagom / 눈치 / Sobremesa"
              placeholderTextColor="#8C877E"
              className="min-h-[48px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[15px] font-bold text-[#161514] mb-3.5"
            />

            <Text className="text-[13px] font-bold text-[#161514] mb-1.5">
              기억하고 싶은 예문
            </Text>
            <TextInput
              value={newSentence}
              onChangeText={setNewSentence}
              placeholder="예: Inte för mycket, inte för lite — lagom är bäst."
              placeholderTextColor="#8C877E"
              multiline
              className="bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[15px] text-[#161514] min-h-[72px] mb-3.5"
            />

            <Text className="text-[13px] font-bold text-[#161514] mb-1.5">
              뜻 & 문화적 뉘앙스 메모
            </Text>
            <TextInput
              value={newMeaning}
              onChangeText={setNewMeaning}
              placeholder="예: 넘치지도 부족하지도 않은 딱 알맞은 균형 상태"
              placeholderTextColor="#8C877E"
              multiline
              className="bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[15px] text-[#161514] min-h-[72px] mb-5"
            />

            <Pressable
              onPress={handleCreateCustomBookmark}
              disabled={addBookmarkMutation.isPending}
              className="min-h-[50px] bg-[#161514] rounded-2xl items-center justify-center"
            >
              <Text className="text-white font-bold text-[15px]">
                {addBookmarkMutation.isPending
                  ? "저장 중..."
                  : "단어장에 저장하고 퀴즈에 반영하기"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
