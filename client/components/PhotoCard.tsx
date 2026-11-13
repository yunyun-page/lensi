import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  TextInput,
  ActivityIndicator,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
} from "react-native-reanimated";
import {
  ContextualTranslateResponse,
  FeedPost,
  GentlePolish,
} from "../lib/types";
import {
  playVoiceOrSpeak,
  requestContextualTranslate,
  sendThanksStamp,
  stopVoiceOrSpeak,
  submitGentlePolish,
  upvoteGentlePolish,
} from "../lib/api";

interface PhotoCardProps {
  post: FeedPost;
  onScrapWord: (word: string, sentence: string, post: FeedPost) => void;
}

export const PhotoCard: React.FC<PhotoCardProps> = ({ post, onScrapWord }) => {
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isSlowAudio, setIsSlowAudio] = useState(false);
  const [translation, setTranslation] =
    useState<ContextualTranslateResponse | null>(null);
  const [loadingTranslate, setLoadingTranslate] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  const [thanksCount, setThanksCount] = useState(post.thanks_stamp_count);
  const [hasThanked, setHasThanked] = useState(false);

  const [showCommunityNotes, setShowCommunityNotes] = useState(false);
  const [showPolishForm, setShowPolishForm] = useState(false);
  const [polishType, setPolishType] = useState<
    "polish" | "community_note" | "question_preset"
  >("polish");
  const [suggestedExpr, setSuggestedExpr] = useState("");
  const [nuanceText, setNuanceText] = useState("");
  const [localPolishes, setLocalPolishes] = useState<GentlePolish[]>(
    post.polishes || []
  );
  const [upvotedPolishIds, setUpvotedPolishIds] = useState<string[]>([]);
  const [submittingPolish, setSubmittingPolish] = useState(false);

  useEffect(() => {
    setThanksCount(post.thanks_stamp_count);
    setLocalPolishes(post.polishes || []);
    setTranslation(null);
    setHasThanked(false);
  }, [post.id, post.thanks_stamp_count, post.polishes]);

  // Waveform animation shared value
  const waveScale = useSharedValue(1);

  useEffect(() => {
    if (isPlayingAudio) {
      waveScale.value = withRepeat(
        withSequence(
          withTiming(1.45, { duration: 280 }),
          withTiming(0.65, { duration: 280 })
        ),
        -1,
        true
      );
    } else {
      waveScale.value = withTiming(1, { duration: 200 });
    }
  }, [isPlayingAudio, waveScale]);

  useEffect(() => {
    return () => {
      stopVoiceOrSpeak().catch(() => {});
    };
  }, []);

  const animatedWaveStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: waveScale.value }],
  }));

  const handleToggleVoiceNote = async (overrideSlow?: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    const slowMode = overrideSlow ?? isSlowAudio;
    if (isPlayingAudio && overrideSlow === undefined) {
      setIsPlayingAudio(false);
      await stopVoiceOrSpeak();
      return;
    }

    await playVoiceOrSpeak({
      audioUrl: post.audio_url,
      text: `${post.key_word}. ${post.caption}`,
      langCode: post.language_code,
      rate: slowMode ? 0.6 : 0.92,
      onStart: () => setIsPlayingAudio(true),
      onEnd: () => setIsPlayingAudio(false),
    });
  };

  const handleContextualTranslate = async () => {
    if (translation) {
      setTranslation(null);
      setTranslateError(null);
      return;
    }
    setTranslateError(null);
    setLoadingTranslate(true);
    try {
      const res = await requestContextualTranslate({
        post_id: post.id,
        key_word: post.key_word,
        caption: post.caption,
        source_language: post.language_code,
        target_language: "ko",
      });
      setTranslation(res);
    } catch {
      setTranslateError("번역 서버에 연결할 수 없어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setLoadingTranslate(false);
    }
  };

  const handleThanksStamp = async () => {
    if (hasThanked) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setHasThanked(true);
    setThanksCount((prev) => prev + 1);
    try {
      const res = await sendThanksStamp(post.id);
      setThanksCount(res.thanks_stamp_count);
    } catch {
      // keep optimistic count
    }
  };

  const handleCreatePolish = async () => {
    if (!suggestedExpr.trim()) return;
    setSubmittingPolish(true);
    try {
      const res = await submitGentlePolish(post.id, {
        type: polishType,
        suggested_expression: suggestedExpr.trim(),
        nuance_explanation:
          nuanceText.trim() ||
          "현지 일상에서 더욱 자연스럽게 쓰이는 다정한 표현이에요!",
      });
      setLocalPolishes((prev) => [res.polish, ...prev]);
      setSuggestedExpr("");
      setNuanceText("");
      setShowPolishForm(false);
      setShowCommunityNotes(true);
    } catch {
      // ignore polish submission error
    } finally {
      setSubmittingPolish(false);
    }
  };

  const handleUpvotePolish = async (polishId: string) => {
    if (upvotedPolishIds.includes(polishId)) return;
    Haptics.selectionAsync().catch(() => {});
    setUpvotedPolishIds((prev) => [...prev, polishId]);
    setLocalPolishes((prev) =>
      prev.map((p) =>
        p.id === polishId ? { ...p, upvotes: p.upvotes + 1 } : p
      )
    );
    try {
      const res = await upvoteGentlePolish(polishId);
      if (res.polish) {
        setLocalPolishes((prev) =>
          prev.map((p) =>
            p.id === polishId ? { ...p, upvotes: res.polish.upvotes } : p
          )
        );
      }
    } catch {
      // keep optimistic count
    }
  };

  // Tokenize caption into tappable words for instant scrap
  const captionWords = post.caption.split(/\s+/);

  return (
    <View
      className={`mb-6 rounded-3xl p-[2.5px] ${
        post.is_golden_card
          ? "bg-amber-400 shadow-lg"
          : "bg-stone-200 shadow-sm"
      }`}
    >
      <View className="bg-white rounded-[22px] overflow-hidden">
        {/* Top Author & Golden Card Header */}
        <View className="flex-row items-center justify-between px-4 py-3.5 border-b border-stone-100">
          <View className="flex-row items-center space-x-3">
            <Image
              source={{ uri: post.avatar_url }}
              className="w-10 h-10 rounded-full bg-stone-200"
            />
            <View className="ml-2.5">
              <View className="flex-row items-center">
                <Text className="font-bold text-stone-900 text-sm">
                  @{post.username}
                </Text>
                <View className="ml-2 px-2 py-0.5 rounded-full bg-stone-100">
                  <Text className="text-[11px] font-semibold text-stone-600 uppercase">
                    {post.language_code}
                  </Text>
                </View>
              </View>
              <Text className="text-xs text-stone-500 mt-0.5">
                📍 {post.city_name} · 🔥 {post.streak_count}일 연속 기록
              </Text>
            </View>
          </View>

          <View className="items-end">
            {post.is_golden_card ? (
              <View className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 flex-row items-center">
                <Text className="text-xs font-extrabold text-amber-800">
                  🌟 Culture Pick
                </Text>
              </View>
            ) : (
              <View className="px-2.5 py-1 rounded-full bg-stone-100">
                <Text className="text-[11px] font-medium text-stone-500">
                  Daily Snap · {post.completeness_score}%
                </Text>
              </View>
            )}
            {post.smart_mix_source === "global_golden_20" && (
              <Text className="text-[10px] text-amber-700 font-semibold mt-1">
                지구 반대편 베스트 20% 픽
              </Text>
            )}
          </View>
        </View>

        {/* Photo + 10s Voice Note Overlay */}
        <View className="relative w-full h-64 bg-stone-900">
          <Image
            source={{ uri: post.image_url }}
            className="w-full h-full"
            resizeMode="cover"
          />

          {/* 10s Voice Note Button with Animated Waveform & Slow Speed Toggle */}
          <View className="absolute bottom-3 left-3 flex-row items-center">
            <Pressable
              onPress={() => handleToggleVoiceNote()}
              className="bg-black/75 px-3.5 py-2 rounded-full flex-row items-center border border-white/20 mr-2"
            >
              <Text className="text-white text-xs font-bold mr-2">
                {isPlayingAudio
                  ? isSlowAudio
                    ? "⏸ 0.6x 느리게 재생 중"
                    : "⏸ 재생 중 (0:10)"
                  : "🎙️ 10초 보이스 노트"}
              </Text>
              <View className="flex-row items-center space-x-1 h-4">
                {[8, 14, 10, 16, 11, 13, 7].map((barH, idx) => (
                  <Animated.View
                    key={idx}
                    style={[{ height: barH }, animatedWaveStyle]}
                    className={`w-1 mx-0.5 rounded-full ${
                      isPlayingAudio ? "bg-amber-400" : "bg-white/75"
                    }`}
                  />
                ))}
              </View>
            </Pressable>

            <Pressable
              onPress={() => {
                const nextSlow = !isSlowAudio;
                setIsSlowAudio(nextSlow);
                handleToggleVoiceNote(nextSlow);
              }}
              className={`px-2.5 py-2 rounded-full border ${
                isSlowAudio
                  ? "bg-amber-400 border-amber-300"
                  : "bg-black/70 border-white/20"
              }`}
            >
              <Text
                className={`text-[11px] font-extrabold ${
                  isSlowAudio ? "text-stone-950" : "text-white"
                }`}
              >
                {isSlowAudio ? "🐢 0.6x ON" : "🐢 0.6x"}
              </Text>
            </Pressable>
          </View>

          {/* Privacy Verified Badge */}
          <View className="absolute top-3 right-3 bg-black/60 px-2.5 py-1 rounded-full">
            <Text className="text-[10px] text-emerald-300 font-semibold">
              🛡️ EXIF 안심 보호됨
            </Text>
          </View>
        </View>

        {/* 3-Slot Content Area */}
        <View className="p-4">
          {/* Slot 1: Today's Key Word (Tappable for instant scrap) */}
          <View className="flex-row items-center justify-between mb-2">
            <Pressable
              onPress={() => onScrapWord(post.key_word, post.caption, post)}
              className="bg-amber-50 border border-amber-200 px-3.5 py-1.5 rounded-2xl flex-row items-center"
            >
              <Text className="text-xs font-bold text-amber-700 mr-1.5">
                오늘의 단어
              </Text>
              <Text className="text-base font-extrabold text-stone-900">
                {post.key_word}
              </Text>
              <Text className="text-xs text-amber-600 ml-2 font-semibold">
                + 탭하여 스크랩 📌
              </Text>
            </Pressable>

            <Text className="text-xs text-stone-500 font-medium">
              스크랩 {post.bookmark_count}회
            </Text>
          </View>

          {/* Slot 2: 1-Line Daily Caption with tappable word tokens */}
          <View className="mt-2">
            <Text className="text-[11px] text-stone-400 mb-1">
              💡 문장 속 궁금한 단어를 탭하면 내 스터디로 즉시 스크랩됩니다
            </Text>
            <View className="flex-row flex-wrap">
              {captionWords.map((word, index) => (
                <Pressable
                  key={`${word}-${index}`}
                  onPress={() =>
                    onScrapWord(
                      word.replace(/[.,!?¡¿"']/g, ""),
                      post.caption,
                      post
                    )
                  }
                  className="mr-1.5 mb-1 px-1.5 py-0.5 rounded-lg bg-stone-50 active:bg-amber-100"
                >
                  <Text className="text-[15px] font-medium text-stone-800 leading-6">
                    {word}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Slot 3: Cultural Tip (Golden Card Highlight) */}
          {post.cultural_tip ? (
            <View className="mt-3 p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200">
              <View className="flex-row items-center mb-1">
                <Text className="text-xs font-extrabold text-amber-900">
                  🌏 현지인의 문화 속뜻 (Cultural Tip)
                </Text>
              </View>
              <Text className="text-xs text-stone-700 leading-5">
                {post.cultural_tip}
              </Text>
            </View>
          ) : null}

          {/* Culture Tags */}
          {post.culture_tags && post.culture_tags.length > 0 && (
            <View className="flex-row flex-wrap mt-3">
              {post.culture_tags.map((tag) => (
                <View
                  key={tag}
                  className="mr-1.5 mb-1.5 px-2.5 py-1 rounded-full bg-stone-100"
                >
                  <Text className="text-xs font-medium text-stone-600">
                    {tag}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* AI Contextual Translation (Nuance Bridge) Error */}
          {translateError && (
            <View className="mt-3 p-3 rounded-2xl bg-rose-50 border border-rose-200">
              <Text className="text-xs font-medium text-rose-700">
                {translateError}
              </Text>
            </View>
          )}

          {/* AI Contextual Translation (Nuance Bridge) Drawer */}
          {translation && (
            <View className="mt-3 p-3.5 rounded-2xl bg-sky-50 border border-sky-200">
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-xs font-bold text-sky-900">
                  ✨ AI 뉘앙스 번역 (Nuance Bridge)
                </Text>
                <View className="px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200">
                  <Text className="text-[10px] font-extrabold text-emerald-800">
                    🌿 원어민 자연스러움 98%
                  </Text>
                </View>
              </View>
              <Text className="text-xs text-stone-500 mb-1">
                • 직역: {translation.literal_translation}
              </Text>
              <Text className="text-sm font-bold text-stone-900 mb-2">
                • 현지 감성 의역: {translation.natural_translation}
              </Text>
              <View className="p-2.5 rounded-xl bg-white border border-sky-100 mb-2">
                <Text className="text-xs text-sky-950 leading-5">
                  {translation.nuance_bridge}
                </Text>
              </View>
              <Pressable
                onPress={() => onScrapWord(post.key_word, post.caption, post)}
                className="self-start px-3 py-1.5 rounded-xl bg-sky-700"
              >
                <Text className="text-white text-[11px] font-extrabold">
                  📌 의역 표현 내 단어장에 바로 저장
                </Text>
              </Pressable>
            </View>
          )}

          {/* Action Buttons Bar */}
          <View className="flex-row flex-wrap items-center justify-between mt-4 pt-3 border-t border-stone-100">
            <Pressable
              onPress={handleContextualTranslate}
              className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 mr-1.5 mb-1.5 flex-row items-center"
            >
              {loadingTranslate ? (
                <ActivityIndicator size="small" color="#0284C7" />
              ) : (
                <Text className="text-xs font-bold text-sky-800">
                  {translation ? "번역 닫기" : "🤖 AI 뉘앙스 번역 보기"}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => setShowPolishForm((prev) => !prev)}
              className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 mr-1.5 mb-1.5"
            >
              <Text className="text-xs font-bold text-emerald-800">
                🌿 다정하게 다듬어주기
              </Text>
            </Pressable>

            <Pressable
              onPress={handleThanksStamp}
              className={`px-3 py-2 rounded-xl border mr-1.5 mb-1.5 ${
                hasThanked
                  ? "bg-amber-500 border-amber-600"
                  : "bg-amber-50 border-amber-200"
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  hasThanked ? "text-white" : "text-amber-900"
                }`}
              >
                👏 고마워요 {thanksCount}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowCommunityNotes((prev) => !prev)}
              className="px-3 py-2 rounded-xl bg-stone-100 border border-stone-200 mb-1.5"
            >
              <Text className="text-xs font-bold text-stone-700">
                💬 문화 각주 ({localPolishes.length})
              </Text>
            </Pressable>
          </View>

          {/* Gentle Polish / Community Note Input Form */}
          {showPolishForm && (
            <View className="mt-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <Text className="text-xs font-bold text-emerald-950 mb-2">
                🌱 다정한 표현 다듬기 & 문화 각주 남기기 (+15 Cultural Points)
              </Text>
              <View className="flex-row mb-2.5">
                {[
                  { key: "polish", label: "다정한 교정" },
                  { key: "community_note", label: "문화 보충 각주" },
                  { key: "question_preset", label: "원클릭 질문 프리셋" },
                ].map((tab) => (
                  <Pressable
                    key={tab.key}
                    onPress={() => setPolishType(tab.key as any)}
                    className={`mr-2 px-2.5 py-1 rounded-full ${
                      polishType === tab.key
                        ? "bg-emerald-700"
                        : "bg-white border border-emerald-300"
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        polishType === tab.key
                          ? "text-white"
                          : "text-emerald-800"
                      }`}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {polishType === "question_preset" && (
                <View className="flex-row flex-wrap mb-2">
                  {[
                    "어느 시간대에 가장 자주 쓰는 말인가요?",
                    "친한 친구 사이에도 이렇게 말하나요?",
                    "비슷한 뜻의 다른 지역 표현도 있나요?",
                  ].map((preset) => (
                    <Pressable
                      key={preset}
                      onPress={() => setSuggestedExpr(preset)}
                      className="mr-1.5 mb-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200"
                    >
                      <Text className="text-[11px] text-emerald-900">
                        + {preset}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <TextInput
                value={suggestedExpr}
                onChangeText={setSuggestedExpr}
                placeholder="더 자연스러운 원어민 표현이나 궁금한 문화 질문을 적어주세요"
                className="bg-white px-3 py-2 rounded-xl border border-emerald-200 text-xs text-stone-900 mb-2"
              />
              <TextInput
                value={nuanceText}
                onChangeText={setNuanceText}
                placeholder="뉘앙스 설명 또는 문화적 배경을 덧붙여주세요"
                className="bg-white px-3 py-2 rounded-xl border border-emerald-200 text-xs text-stone-900 mb-2.5"
              />
              <Pressable
                onPress={handleCreatePolish}
                disabled={submittingPolish}
                className="bg-emerald-700 py-2.5 rounded-xl items-center"
              >
                <Text className="text-white text-xs font-bold">
                  {submittingPolish
                    ? "등록 중..."
                    : "✨ 다정한 각주 등록하고 Cultural Points 받기"}
                </Text>
              </Pressable>
            </View>
          )}

          {/* Community Notes & Polishes Drawer */}
          {showCommunityNotes && (
            <View className="mt-3 p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
              <Text className="text-xs font-bold text-stone-800 mb-2">
                📚 커뮤니티 문화 각주 & 다정한 표현 다듬기
              </Text>
              {localPolishes.length === 0 ? (
                <Text className="text-xs text-stone-500">
                  아직 등록된 각주가 없어요. 첫 번째 다정한 각주를 남겨보세요!
                </Text>
              ) : (
                localPolishes.map((item) => (
                  <View
                    key={item.id}
                    className="mb-2.5 p-2.5 rounded-xl bg-white border border-stone-200"
                  >
                    <View className="flex-row items-center justify-between mb-1">
                      <Text className="text-[11px] font-bold text-emerald-800">
                        {item.type === "polish"
                          ? "🌿 Gentle Polish"
                          : item.type === "question_preset"
                          ? "🙋 문화 질문"
                          : "📌 Community Note"}{" "}
                        · @{item.author_username}
                      </Text>
                      <Pressable
                        onPress={() => handleUpvotePolish(item.id)}
                        className={`px-2.5 py-1 rounded-full border ${
                          upvotedPolishIds.includes(item.id)
                            ? "bg-amber-100 border-amber-300"
                            : "bg-stone-50 border-stone-200"
                        }`}
                      >
                        <Text
                          className={`text-[11px] font-bold ${
                            upvotedPolishIds.includes(item.id)
                              ? "text-amber-800"
                              : "text-stone-600"
                          }`}
                        >
                          👍 {item.upvotes}
                        </Text>
                      </Pressable>
                    </View>
                    {item.type === "polish" ? (
                      <View className="mb-1.5 p-2 rounded-lg bg-stone-50 border border-stone-200">
                        <Text className="text-[11px] text-rose-500 line-through mb-1">
                          Before: {post.caption}
                        </Text>
                        <Text className="text-xs font-extrabold text-emerald-800">
                          After: “{item.suggested_expression}”
                        </Text>
                      </View>
                    ) : (
                      <Text className="text-xs font-bold text-stone-900 mb-1">
                        “{item.suggested_expression}”
                      </Text>
                    )}
                    <Text className="text-xs text-stone-600 leading-4">
                      {item.nuance_explanation}
                    </Text>
                  </View>
                ))
              )}
            </View>
          )}
        </View>
      </View>
    </View>
  );
};
