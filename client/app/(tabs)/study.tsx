import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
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
import { completeStudySession, fetchStudyQuiz } from "../../lib/api";
import { CompleteStudyResponse } from "../../lib/types";

export default function StudyPipelineScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(
    null
  );
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [completedResult, setCompletedResult] =
    useState<CompleteStudyResponse | null>(null);

  const cardShake = useSharedValue(0);
  const cardScale = useSharedValue(1);

  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: cardShake.value }, { scale: cardScale.value }],
  }));

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["studyQuiz"],
    queryFn: fetchStudyQuiz,
  });

  const completeMutation = useMutation({
    mutationFn: completeStudySession,
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setCompletedResult(res);
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
    },
  });

  const questions = data?.quiz || [];
  const currentQuestion = questions[currentIdx];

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

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Top Streak Counter & Collected Words Header */}
      <View className="pt-12 pb-3.5 px-4 bg-white border-b border-stone-200 flex-row items-center justify-between">
        <View>
          <Text className="text-xl font-black text-stone-900">
            🔥 나의 스터디 파이프라인
          </Text>
          <Text className="text-xs text-stone-500 mt-0.5">
            피드에서 스크랩한 실제 사진과 문장으로 3분 복습 루프를 완성하세요
          </Text>
        </View>

        <View className="flex-row items-center space-x-2">
          <View className="px-3 py-1.5 rounded-2xl bg-amber-100 border border-amber-300">
            <Text className="text-xs font-black text-amber-900">
              🔥 {completedResult?.streak_count ?? data?.streak_count ?? 7}일
            </Text>
          </View>
          <View className="ml-1.5 px-3 py-1.5 rounded-2xl bg-stone-900">
            <Text className="text-xs font-extrabold text-white">
              📌 수집 {data?.collected_words_count ?? 4}단어
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 38 }}
      >
        {isLoading ? (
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
                {currentQuestion.type === "audio_select" && (
                  <View className="mb-3 p-3 rounded-2xl bg-stone-900 flex-row items-center justify-between">
                    <Text className="text-amber-300 text-xs font-extrabold">
                      🔊 원어민 10초 보이스 노트 발음 힌트
                    </Text>
                    <Text className="text-white text-xs font-bold">
                      [{currentQuestion.language_code.toUpperCase()}] 재생됨 ♫
                    </Text>
                  </View>
                )}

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
    </View>
  );
}
