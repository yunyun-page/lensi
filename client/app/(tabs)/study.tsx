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

  // SRS Flashcard & Pronunciation Shadowing state
  const [srsIdx, setSrsIdx] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [isShadowing, setIsShadowing] = useState(false);
  const [shadowResult, setShadowResult] = useState<ShadowingResult | null>(null);
  const [srsToast, setSrsToast] = useState<string | null>(null);

  // Quiz state
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(
    null
  );
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [completedResult, setCompletedResult] =
    useState<CompleteStudyResponse | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Vocab list state
  const [vocabSearch, setVocabSearch] = useState("");
  const [vocabFilter, setVocabFilter] = useState<"all" | "pending" | "mastered">(
    "all"
  );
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
        withSpring(1.03, { damping: 8 }),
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
          : "어려움 표시됨 · 다음 복습 순번에 다시 보여드릴게요!";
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
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Top Streak Counter & Collected Words Header */}
      <View className="pt-12 pb-3 px-4 bg-white border-b border-stone-200">
        <View className="flex-row items-center justify-between">
          <View className="flex-1 mr-2">
            <Text className="text-xl font-black text-stone-900">
              🔥 나의 스터디 파이프라인
            </Text>
            <Text className="text-xs text-stone-500 mt-0.5">
              피드에서 스크랩한 실제 사진과 문장으로 3분 복습 루프를 완성하세요
            </Text>
          </View>

          <View className="flex-row items-center">
            <View className="px-3 py-1.5 rounded-2xl bg-amber-100 border border-amber-300">
              <Text className="text-xs font-black text-amber-900">
                🔥 {completedResult?.streak_count ?? data?.streak_count ?? 7}일
              </Text>
            </View>
            <View className="ml-1.5 px-3 py-1.5 rounded-2xl bg-stone-900">
              <Text className="text-xs font-extrabold text-white">
                📌 {bookmarks.length || data?.collected_words_count || 0}단어
              </Text>
            </View>
          </View>
        </View>

        {/* Sub-Tab Switcher: 3분 복습 퀴즈 / SRS 플래시카드 & 쉐도잉 / 내 스크랩 단어장 */}
        <View className="flex-row bg-stone-100 p-1 rounded-2xl mt-3">
          <Pressable
            onPress={() => setSubTab("quiz")}
            className={`flex-1 py-2 rounded-xl items-center ${
              subTab === "quiz" ? "bg-white" : "bg-transparent"
            }`}
          >
            <Text
              className={`text-[11px] font-extrabold ${
                subTab === "quiz" ? "text-stone-900" : "text-stone-500"
              }`}
            >
              🎯 3분 퀴즈
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSubTab("srs")}
            className={`flex-1 py-2 rounded-xl items-center ${
              subTab === "srs" ? "bg-white" : "bg-transparent"
            }`}
          >
            <Text
              className={`text-[11px] font-extrabold ${
                subTab === "srs" ? "text-emerald-800" : "text-stone-500"
              }`}
            >
              🃏 플래시카드·쉐도잉
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSubTab("vocab")}
            className={`flex-1 py-2 rounded-xl items-center ${
              subTab === "vocab" ? "bg-white" : "bg-transparent"
            }`}
          >
            <Text
              className={`text-[11px] font-extrabold ${
                subTab === "vocab" ? "text-amber-800" : "text-stone-500"
              }`}
            >
              📚 단어장 ({bookmarks.length})
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 38 }}
      >
        {subTab === "srs" ? (
          /* SRS Flashcard & Pronunciation Shadowing Mode (Anki/ELSA-inspired) */
          <View>
            {srsToast && (
              <View className="mb-3 px-4 py-2.5 rounded-2xl bg-emerald-800">
                <Text className="text-white text-xs font-bold text-center">
                  ✨ {srsToast}
                </Text>
              </View>
            )}

            {!activeSrsCard ? (
              <View className="p-8 rounded-3xl bg-white border border-stone-200 items-center">
                <Text className="text-sm font-bold text-stone-700">
                  아직 플래시카드로 복습할 단어가 없어요
                </Text>
              </View>
            ) : (
              <View>
                <View className="flex-row items-center justify-between mb-2.5">
                  <Text className="text-xs font-extrabold text-emerald-900">
                    🃏 SRS 간격 반복 카드 {(srsIdx % bookmarks.length) + 1} /{" "}
                    {bookmarks.length}
                  </Text>
                  <View className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300">
                    <Text className="text-[11px] font-black text-amber-900">
                      현재 Lv.{activeSrsCard.mastery_level}{" "}
                      {activeSrsCard.is_reviewed ? "· 복습 완료" : "· 미복습"}
                    </Text>
                  </View>
                </View>

                {/* Flippable Flashcard */}
                <Pressable
                  onPress={() => setIsCardFlipped((prev) => !prev)}
                  className="rounded-3xl bg-white border-2 border-stone-900 overflow-hidden shadow-sm mb-3"
                >
                  {activeSrsCard.post_image_url ? (
                    <Image
                      source={{ uri: activeSrsCard.post_image_url }}
                      className="w-full h-44 bg-stone-200"
                      resizeMode="cover"
                    />
                  ) : null}

                  <View className="p-5 items-center">
                    <View className="px-2.5 py-0.5 rounded-full bg-stone-100 mb-2">
                      <Text className="text-[10px] font-bold text-stone-600 uppercase">
                        {isCardFlipped
                          ? "뒷면 · 뜻 & 문화적 맥락"
                          : `앞면 · ${(
                              activeSrsCard.post_language_code || "es"
                            ).toUpperCase()} · ${
                              activeSrsCard.post_city_name || "Lensi"
                            }`}
                      </Text>
                    </View>

                    <Text className="text-2xl font-black text-stone-900 text-center">
                      {activeSrsCard.saved_word}
                    </Text>

                    {!isCardFlipped ? (
                      <View className="mt-3 items-center">
                        <Text className="text-xs text-stone-700 text-center leading-5">
                          “{activeSrsCard.saved_sentence}”
                        </Text>
                        <Text className="text-[11px] font-bold text-amber-700 mt-4">
                          👆 카드를 탭해서 뜻과 문화 팁 확인하기
                        </Text>
                      </View>
                    ) : (
                      <View className="w-full mt-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                        <Text className="text-xs font-extrabold text-amber-950 mb-1">
                          💡 문맥적 의미
                        </Text>
                        <Text className="text-xs text-stone-800 leading-5">
                          {activeSrsCard.contextual_meaning}
                        </Text>
                        {activeSrsCard.post_cultural_tip ? (
                          <Text className="text-[11px] text-stone-600 mt-2 leading-4">
                            🌏 {activeSrsCard.post_cultural_tip}
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </View>
                </Pressable>

                {/* Audio Speed + Pronunciation Shadowing Controls */}
                <View className="p-4 rounded-3xl bg-white border border-stone-200 mb-3">
                  <Text className="text-xs font-black text-stone-900 mb-2.5">
                    🎙️ 원어민 음성 따라 말하기 (Shadowing Practice)
                  </Text>
                  <View className="flex-row flex-wrap items-center mb-2.5">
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
                      className={`mr-2 mb-2 px-3 py-2 rounded-xl border ${
                        speakingId === "srs-normal"
                          ? "bg-amber-400 border-amber-500"
                          : "bg-stone-100 border-stone-200"
                      }`}
                    >
                      <Text className="text-xs font-extrabold text-stone-900">
                        {speakingId === "srs-normal"
                          ? "🔊 재생 중..."
                          : "🔊 1.0x 원어민 발음"}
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
                      className={`mr-2 mb-2 px-3 py-2 rounded-xl border ${
                        speakingId === "srs-slow"
                          ? "bg-amber-400 border-amber-500"
                          : "bg-stone-100 border-stone-200"
                      }`}
                    >
                      <Text className="text-xs font-extrabold text-stone-900">
                        🐢 0.6x 느리게 듣기
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={handleRunShadowing}
                      disabled={isShadowing}
                      className={`mb-2 px-3.5 py-2 rounded-xl ${
                        isShadowing ? "bg-rose-600" : "bg-emerald-700"
                      }`}
                    >
                      <Text className="text-white text-xs font-extrabold">
                        {isShadowing
                          ? "🎧 음성 인식 중..."
                          : "🎙️ 따라 말하기 체크"}
                      </Text>
                    </Pressable>
                  </View>

                  {shadowResult && (
                    <View className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <View className="flex-row items-center justify-between mb-1">
                        <Text className="text-xs font-black text-emerald-950">
                          🎯 발음 쉐도잉 정확도
                        </Text>
                        <View className="px-2.5 py-0.5 rounded-full bg-emerald-700">
                          <Text className="text-white text-xs font-black">
                            {shadowResult.accuracyScore}%
                          </Text>
                        </View>
                      </View>
                      <Text className="text-[11px] text-stone-700 mb-1">
                        인식된 발화: “{shadowResult.recognizedText}”
                      </Text>
                      <Text className="text-xs font-bold text-emerald-900">
                        {shadowResult.feedback}
                      </Text>
                    </View>
                  )}
                </View>

                {/* SRS 3-Level Spaced Repetition Rating Buttons */}
                <View className="p-3.5 rounded-3xl bg-stone-900">
                  <Text className="text-amber-300 text-xs font-extrabold mb-2.5 text-center">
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
                      className="flex-1 mr-1.5 py-2.5 px-2 rounded-2xl bg-rose-950 border border-rose-500 items-center"
                    >
                      <Text className="text-rose-200 text-xs font-black">
                        😓 어려움
                      </Text>
                      <Text className="text-rose-300 text-[10px] mt-0.5">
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
                      className="flex-1 mx-1 py-2.5 px-2 rounded-2xl bg-emerald-700 items-center"
                    >
                      <Text className="text-white text-xs font-black">
                        🙂 보통
                      </Text>
                      <Text className="text-emerald-200 text-[10px] mt-0.5">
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
                      className="flex-1 ml-1.5 py-2.5 px-2 rounded-2xl bg-amber-400 items-center"
                    >
                      <Text className="text-stone-950 text-xs font-black">
                        ⚡ 완벽
                      </Text>
                      <Text className="text-stone-800 text-[10px] font-bold mt-0.5">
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
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-1 flex-row items-center bg-white border border-stone-200 rounded-2xl px-3.5 py-2 mr-2">
                <Text className="text-xs mr-2">🔍</Text>
                <TextInput
                  value={vocabSearch}
                  onChangeText={setVocabSearch}
                  placeholder="저장한 단어, 문장, 도시 검색..."
                  className="flex-1 text-xs text-stone-900"
                />
              </View>
              <Pressable
                onPress={() => setAddWordModalVisible(true)}
                className="px-3.5 py-2.5 rounded-2xl bg-amber-500"
              >
                <Text className="text-stone-950 text-xs font-black">
                  ➕ 직접 추가
                </Text>
              </Pressable>
            </View>

            {/* Filter Chips */}
            <View className="flex-row mb-3">
              {[
                { key: "all", label: `전체 (${bookmarks.length})` },
                {
                  key: "pending",
                  label: `🌱 복습 필요 (${
                    bookmarks.filter((b) => !b.is_reviewed).length
                  })`,
                },
                {
                  key: "mastered",
                  label: `✅ 복습 완료 (${
                    bookmarks.filter((b) => b.is_reviewed).length
                  })`,
                },
              ].map((chip) => (
                <Pressable
                  key={chip.key}
                  onPress={() => setVocabFilter(chip.key as any)}
                  className={`mr-2 px-3 py-1.5 rounded-full border ${
                    vocabFilter === chip.key
                      ? "bg-stone-900 border-stone-900"
                      : "bg-white border-stone-200"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      vocabFilter === chip.key ? "text-white" : "text-stone-600"
                    }`}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {loadingBookmarks ? (
              <ActivityIndicator size="small" color="#D97706" />
            ) : filteredBookmarks.length === 0 ? (
              <View className="p-8 rounded-3xl bg-white border border-stone-200 items-center">
                <Text className="text-sm font-bold text-stone-700">
                  조건에 맞는 스크랩 단어가 아직 없어요
                </Text>
                <Text className="text-xs text-stone-500 mt-1 text-center">
                  피드나 탐색 탭에서 마음에 드는 단어를 탭하거나 직접 추가해보세요!
                </Text>
              </View>
            ) : (
              filteredBookmarks.map((b) => {
                const isSpeaking = speakingId === `vocab-${b.id}`;
                return (
                  <View
                    key={b.id}
                    className="mb-3 rounded-3xl bg-white border border-stone-200 overflow-hidden"
                  >
                    <View className="flex-row p-3.5">
                      {b.post_image_url ? (
                        <Image
                          source={{ uri: b.post_image_url }}
                          className="w-20 h-20 rounded-2xl bg-stone-200 mr-3"
                          resizeMode="cover"
                        />
                      ) : (
                        <View className="w-20 h-20 rounded-2xl bg-amber-100 items-center justify-center mr-3">
                          <Text className="text-2xl">📝</Text>
                        </View>
                      )}

                      <View className="flex-1">
                        <View className="flex-row items-center justify-between">
                          <Text className="text-base font-black text-stone-900 flex-1 mr-2">
                            {b.saved_word}
                          </Text>
                          <View
                            className={`px-2 py-0.5 rounded-full ${
                              b.is_reviewed ? "bg-emerald-100" : "bg-amber-100"
                            }`}
                          >
                            <Text
                              className={`text-[10px] font-extrabold ${
                                b.is_reviewed
                                  ? "text-emerald-800"
                                  : "text-amber-900"
                              }`}
                            >
                              Lv.{b.mastery_level}{" "}
                              {b.is_reviewed ? "· 완료" : "· 미복습"}
                            </Text>
                          </View>
                        </View>

                        <Text className="text-[11px] text-stone-500 mt-0.5">
                          {(b.post_language_code || "es").toUpperCase()} ·{" "}
                          {b.post_city_name || "나의 단어장"}
                        </Text>

                        <Text className="text-xs text-stone-800 font-medium mt-1.5">
                          “{b.saved_sentence}”
                        </Text>
                      </View>
                    </View>

                    <View className="px-3.5 pb-3.5">
                      <View className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100 mb-2.5">
                        <Text className="text-xs text-stone-700 leading-4">
                          💡 {b.contextual_meaning}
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
                          className={`px-3 py-1.5 rounded-xl border ${
                            isSpeaking
                              ? "bg-amber-400 border-amber-500"
                              : "bg-stone-100 border-stone-200"
                          }`}
                        >
                          <Text className="text-xs font-extrabold text-stone-900">
                            {isSpeaking
                              ? "🔊 발음 재생 중..."
                              : "🔊 원어민 발음 듣기"}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => deleteBookmarkMutation.mutate(b.id)}
                          disabled={deleteBookmarkMutation.isPending}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200"
                        >
                          <Text className="text-xs font-bold text-rose-700">
                            🗑️ 삭제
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
            <ActivityIndicator size="large" color="#D97706" />
            <Text className="text-xs text-stone-500 mt-3">
              스크랩한 일상 사진들로 맞춤 퀴즈를 생성하는 중...
            </Text>
          </View>
        ) : completedResult ? (
          /* Completion Screen + Co-op Life Mission Nudge */
          <View className="p-6 rounded-3xl bg-white border-2 border-amber-400 items-center shadow-sm">
            <View className="w-16 h-16 rounded-full bg-amber-100 items-center justify-center mb-3">
              <Text className="text-3xl">🎉</Text>
            </View>
            <Text className="text-xl font-black text-stone-900 text-center">
              오늘의 3분 스터디 완주! 🔥 {completedResult.streak_count}일 스트릭 달성!
            </Text>
            <Text className="text-xs text-stone-600 text-center mt-1.5">
              정답 {correctCount}/{questions.length} · Cultural Points{" "}
              <Text className="font-extrabold text-amber-700">
                {completedResult.cultural_points}P (+25P 획득)
              </Text>
            </Text>

            {/* Co-op Life Mission Card */}
            <View className="w-full mt-5 p-4 rounded-2xl bg-stone-900">
              <View className="flex-row items-center justify-between mb-1">
                <Text className="text-amber-300 text-xs font-extrabold">
                  {completedResult.coop_mission.title}
                </Text>
                <Text className="text-emerald-300 text-[11px] font-bold">
                  +{completedResult.coop_mission.reward_points}P 보너스
                </Text>
              </View>

              <Text className="text-white text-base font-black mt-1">
                “{completedResult.coop_mission.prompt}”
              </Text>
              <Text className="text-stone-300 text-xs mt-1.5 leading-5">
                오늘 복습한 핵심 표현{" "}
                <Text className="text-amber-300 font-extrabold">
                  [{completedResult.coop_mission.target_word}]
                </Text>
                을(를) 활용해 내 일상을 한 장 찍어 올리면, 나에게 단어를 알려준
                원작자에게도 감사 알림이 전달됩니다!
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
                className="mt-4 bg-amber-400 py-3.5 rounded-xl items-center"
              >
                <Text className="text-stone-950 font-black text-xs">
                  {completedResult.coop_mission.cta_label}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleRestartQuiz}
              className="mt-4 px-4 py-2.5 rounded-xl bg-stone-100"
            >
              <Text className="text-xs font-bold text-stone-700">
                🔄 스크랩 단어 다시 복습하기
              </Text>
            </Pressable>
          </View>
        ) : currentQuestion ? (
          /* Interactive Duolingo-style Quiz Card */
          <View>
            {/* Progress Bar */}
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-extrabold text-amber-800">
                문제 {currentIdx + 1} / {questions.length} ·{" "}
                {currentQuestion.type_label}
              </Text>
              <Text className="text-xs font-bold text-stone-500">
                📍 {currentQuestion.city_name}
              </Text>
            </View>
            <View className="w-full h-2.5 bg-stone-200 rounded-full overflow-hidden mb-4">
              <View
                style={{
                  width: `${((currentIdx + 1) / questions.length) * 100}%`,
                }}
                className="h-full bg-amber-500 rounded-full"
              />
            </View>

            <Animated.View
              style={animatedCardStyle}
              className="rounded-3xl bg-white border border-stone-200 overflow-hidden shadow-sm"
            >
              {/* Actual Scraped Photo & Context */}
              {currentQuestion.image_url ? (
                <View className="relative h-44 bg-stone-900">
                  <Image
                    source={{ uri: currentQuestion.image_url }}
                    className="w-full h-full"
                    resizeMode="cover"
                  />
                  <View className="absolute bottom-2.5 left-3 right-3 bg-black/70 px-3 py-2 rounded-xl">
                    <Text className="text-white text-xs font-semibold">
                      {currentQuestion.type === "fill_blank"
                        ? currentQuestion.masked_sentence
                        : `“${currentQuestion.saved_sentence}”`}
                    </Text>
                  </View>
                </View>
              ) : null}

              <View className="p-4">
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
                  className={`mb-3 p-3 rounded-2xl flex-row items-center justify-between ${
                    currentQuestion.type === "audio_select"
                      ? "bg-stone-900"
                      : "bg-amber-50 border border-amber-200"
                  }`}
                >
                  <Text
                    className={`text-xs font-extrabold ${
                      currentQuestion.type === "audio_select"
                        ? "text-amber-300"
                        : "text-amber-900"
                    }`}
                  >
                    {speakingId === `quiz-${currentQuestion.id}`
                      ? "🔊 원어민 발음 재생 중..."
                      : currentQuestion.type === "audio_select"
                      ? "🔊 탭해서 원어민 보이스 노트 발음 듣기"
                      : "🔊 예문 원어민 발음 들어보기"}
                  </Text>
                  <Text
                    className={`text-xs font-bold ${
                      currentQuestion.type === "audio_select"
                        ? "text-white"
                        : "text-amber-800"
                    }`}
                  >
                    [{currentQuestion.language_code.toUpperCase()}] ▶
                  </Text>
                </Pressable>

                <Text className="text-base font-black text-stone-900 mb-3">
                  Q. {currentQuestion.prompt}
                </Text>

                {/* 4 Options */}
                {currentQuestion.options.map((option, idx) => {
                  const isSelected = selectedOptionIdx === idx;
                  const isCorrectOption = idx === currentQuestion.correct_index;

                  let bgStyle = "bg-stone-50 border-stone-200";
                  let textStyle = "text-stone-800";

                  if (isAnswerChecked) {
                    if (isCorrectOption) {
                      bgStyle = "bg-emerald-100 border-emerald-500";
                      textStyle = "text-emerald-950 font-extrabold";
                    } else if (isSelected && !isCorrectOption) {
                      bgStyle = "bg-rose-100 border-rose-400";
                      textStyle = "text-rose-900 font-bold";
                    }
                  } else if (isSelected) {
                    bgStyle = "bg-amber-100 border-amber-400";
                  }

                  return (
                    <Pressable
                      key={`${idx}-${option}`}
                      onPress={() => handleSelectOption(idx)}
                      className={`mb-2.5 p-3.5 rounded-2xl border ${bgStyle} flex-row items-center`}
                    >
                      <View className="w-6 h-6 rounded-full bg-white border border-stone-300 items-center justify-center mr-3">
                        <Text className="text-xs font-extrabold text-stone-700">
                          {idx + 1}
                        </Text>
                      </View>
                      <Text className={`text-xs flex-1 leading-5 ${textStyle}`}>
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}

                {/* Feedback & Cultural Hint Drawer */}
                {isAnswerChecked && (
                  <View
                    className={`mt-2 p-3.5 rounded-2xl border ${
                      selectedOptionIdx === currentQuestion.correct_index
                        ? "bg-emerald-50 border-emerald-200"
                        : "bg-amber-50 border-amber-200"
                    }`}
                  >
                    <Text className="text-xs font-black text-stone-900 mb-1">
                      {selectedOptionIdx === currentQuestion.correct_index
                        ? "✅ 정답이에요! 현지 맥락을 정확히 기억하고 계시네요!"
                        : `💡 정답은 "${currentQuestion.correct_answer}" 입니다!`}
                    </Text>
                    <Text className="text-xs text-stone-700 leading-5">
                      {currentQuestion.cultural_hint}
                    </Text>

                    <Pressable
                      onPress={handleNextQuestion}
                      disabled={completeMutation.isPending}
                      className="mt-3 bg-stone-900 py-3 rounded-xl items-center"
                    >
                      <Text className="text-white text-xs font-extrabold">
                        {currentIdx + 1 < questions.length
                          ? "다음 문제로 →"
                          : "🎉 오늘의 복습 완료하고 스트릭 +1 받기"}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </Animated.View>
          </View>
        ) : null}
      </ScrollView>

      {/* Add Custom Bookmark Modal */}
      <Modal
        visible={addWordModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddWordModalVisible(false)}
      >
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-3xl p-6">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-base font-black text-stone-900">
                ➕ 내 단어장에 표현 직접 추가
              </Text>
              <Pressable onPress={() => setAddWordModalVisible(false)}>
                <Text className="text-xs font-bold text-stone-400">닫기 ✕</Text>
              </Pressable>
            </View>

            <Text className="text-xs font-bold text-stone-700 mb-1">
              저장할 단어 / 핵심 표현
            </Text>
            <TextInput
              value={newWord}
              onChangeText={setNewWord}
              placeholder="예: Lagom / 눈치 / Sobremesa"
              className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-sm font-bold text-stone-900 mb-3"
            />

            <Text className="text-xs font-bold text-stone-700 mb-1">
              기억하고 싶은 예문
            </Text>
            <TextInput
              value={newSentence}
              onChangeText={setNewSentence}
              placeholder="예: Inte för mycket, inte för lite — lagom är bäst."
              multiline
              className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-xs text-stone-900 mb-3"
            />

            <Text className="text-xs font-bold text-stone-700 mb-1">
              뜻 & 문화적 뉘앙스 메모
            </Text>
            <TextInput
              value={newMeaning}
              onChangeText={setNewMeaning}
              placeholder="예: 넘치지도 부족하지도 않은 딱 알맞은 균형 상태"
              multiline
              className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-xs text-stone-900 mb-4"
            />

            <Pressable
              onPress={handleCreateCustomBookmark}
              disabled={addBookmarkMutation.isPending}
              className="bg-amber-500 py-3.5 rounded-2xl items-center"
            >
              <Text className="text-stone-950 font-black text-sm">
                {addBookmarkMutation.isPending
                  ? "저장 중..."
                  : "📌 단어장에 저장하고 퀴즈에 반영하기"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
