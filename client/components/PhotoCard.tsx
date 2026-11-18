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
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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
  isBelowFold?: boolean;
  noBottomMargin?: boolean;
  matchBadge?: {
    score: number;
    reason: string;
    sourceLabel: string;
  };
}

export const PhotoCard: React.FC<PhotoCardProps> = ({
  post,
  onScrapWord,
  isBelowFold = false,
  noBottomMargin = false,
  matchBadge,
}) => {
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
      setTranslateError(
        "번역 서버에 연결할 수 없어요. 잠시 후 다시 시도해주세요."
      );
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
          "현지 일상에서 더욱 자연스럽게 쓰이는 다정한 표현이에요.",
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

  const captionWords = post.caption.split(/\s+/);

  return (
    <View
      className={`${noBottomMargin ? "mb-0" : "mb-7"} rounded-[24px] bg-white border border-[#E6E3DC] overflow-hidden shadow-sm ${
        isBelowFold ? "mwg-deferred-card" : ""
      }`}
    >
      {/* Author & Editorial Header */}
      <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#F1EFE9]">
        <View className="flex-row items-center flex-1 mr-3">
          <Image
            source={{ uri: post.avatar_url }}
            className="w-11 h-11 rounded-full bg-[#EFECE4] border border-[#E6E3DC]"
          />
          <View className="ml-3 flex-1">
            <View className="flex-row items-center flex-wrap">
              <Text className="font-bold text-[#161514] text-[15px] tracking-tight">
                @{post.username}
              </Text>
              <View className="ml-2 px-2 py-0.5 rounded-md bg-[#F6F4EF] border border-[#E6E3DC]">
                <Text className="text-xs font-bold text-[#6E6A63] uppercase tracking-wider">
                  {post.language_code}
                </Text>
              </View>
            </View>
            <View className="flex-row items-center mt-1 flex-wrap">
              <Feather name="map-pin" size={12} color="#8C877E" />
              <Text className="text-[13px] text-[#6E6A63] ml-1 font-medium">
                {post.city_name}
              </Text>
              <Text className="text-[13px] text-[#C8C3B8] mx-1.5">·</Text>
              <Feather name="zap" size={12} color="#C25E00" />
              <Text className="text-[13px] text-[#6E6A63] ml-1 font-semibold">
                {post.streak_count}일 연속
              </Text>
            </View>
          </View>
        </View>

        <View className="items-end">
          {post.is_golden_card ? (
            <View className="px-3 py-1.5 rounded-full bg-[#161514] flex-row items-center">
              <Feather name="award" size={13} color="#F5C26B" />
              <Text className="text-xs font-bold text-[#F5C26B] ml-1.5 tracking-wide">
                CULTURE PICK
              </Text>
            </View>
          ) : (
            <View className="px-3 py-1 rounded-full bg-[#F6F4EF] border border-[#E6E3DC]">
              <Text className="text-xs font-semibold text-[#6E6A63]">
                Snap {post.completeness_score}%
              </Text>
            </View>
          )}
          {post.smart_mix_source === "global_golden_20" && (
            <Text className="text-xs text-[#C25E00] font-semibold mt-1">
              글로벌 큐레이션 20%
            </Text>
          )}
        </View>
      </View>

      {/* Algorithm Match Reason Sub-bar */}
      {matchBadge && (
        <View className="px-5 py-2.5 bg-[#FAF8F4] border-b border-[#F1EFE9] flex-row items-center">
          <Feather name="sliders" size={12} color="#C25E00" />
          <Text className="text-xs font-semibold text-[#6E6A63] ml-2 flex-1">
            {matchBadge.reason}
          </Text>
        </View>
      )}

      {/* Editorial Photo Stage with Bottom Gradient Scrim */}
      <View className="relative w-full h-[340px] bg-[#161514]">
        <Image
          source={{ uri: post.image_url }}
          className="w-full h-full"
          resizeMode="cover"
        />

        {/* Algorithm Match Floating Pill */}
        {matchBadge && (
          <View className="absolute top-4 left-4 bg-[#161514]/85 px-3.5 py-1.5 rounded-full border border-[#F5C26B]/40 flex-row items-center">
            <Feather name="compass" size={12} color="#F5C26B" />
            <Text className="text-xs font-extrabold text-[#F5C26B] ml-1.5">
              알고리즘 매칭 {matchBadge.score}% · {matchBadge.sourceLabel}
            </Text>
          </View>
        )}

        {/* Privacy Verified Glass Pill */}
        <View className="absolute top-4 right-4 bg-black/55 px-3 py-1.5 rounded-full border border-white/15 flex-row items-center">
          <Feather name="shield" size={12} color="#86EFAC" />
          <Text className="text-xs text-white/95 font-semibold ml-1.5">
            EXIF 안심 보호
          </Text>
        </View>

        <LinearGradient
          colors={["transparent", "rgba(18,17,16,0.45)", "rgba(18,17,16,0.92)"]}
          locations={[0.35, 0.65, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            paddingHorizontal: 20,
            paddingTop: 56,
            paddingBottom: 18,
          }}
        >
          {/* Key Word + Quick Scrap Action */}
          <View className="flex-row items-end justify-between mb-3.5">
            <View className="flex-1 mr-3">
              <Text className="text-xs font-bold text-[#F5C26B] uppercase tracking-widest mb-1">
                TODAY&apos;S EXPRESSION
              </Text>
              <Text className="text-[24px] font-black text-white tracking-tight leading-7">
                {post.key_word}
              </Text>
            </View>

            <Pressable
              onPress={() => onScrapWord(post.key_word, post.caption, post)}
              className="min-h-[44px] px-4 rounded-full bg-white/95 flex-row items-center justify-center"
            >
              <Feather name="bookmark" size={15} color="#161514" />
              <Text className="text-xs font-extrabold text-[#161514] ml-1.5">
                단어 스크랩 · {post.bookmark_count}
              </Text>
            </Pressable>
          </View>

          {/* Voice Note Controls */}
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center">
              <Pressable
                onPress={() => handleToggleVoiceNote()}
                className="min-h-[44px] bg-white/15 px-4 rounded-full flex-row items-center border border-white/25 mr-2"
              >
                <Feather
                  name={isPlayingAudio ? "pause" : "play"}
                  size={14}
                  color="#FFFFFF"
                />
                <Text className="text-white text-xs font-bold ml-2 mr-2.5">
                  {isPlayingAudio
                    ? isSlowAudio
                      ? "0.6x 재생 중"
                      : "재생 중 (0:10)"
                    : "원어민 보이스 (0:10)"}
                </Text>
                <View className="flex-row items-center h-4">
                  {[7, 13, 9, 15, 10, 12, 6].map((barH, idx) => (
                    <Animated.View
                      key={idx}
                      style={[{ height: barH }, animatedWaveStyle]}
                      className={`w-[3px] mx-[1.5px] rounded-full ${
                        isPlayingAudio ? "bg-[#F5C26B]" : "bg-white/75"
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
                className={`min-h-[44px] px-3.5 rounded-full border flex-row items-center justify-center ${
                  isSlowAudio
                    ? "bg-[#F5C26B] border-[#F5C26B]"
                    : "bg-black/45 border-white/25"
                }`}
              >
                <Text
                  className={`text-xs font-extrabold ${
                    isSlowAudio ? "text-[#161514]" : "text-white"
                  }`}
                >
                  {isSlowAudio ? "0.6x 느리게 ON" : "0.6x 느리게"}
                </Text>
              </Pressable>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* Editorial Body Copy & Interactive Learning Surface */}
      <View className="p-5">
        {/* Tappable Sentence */}
        <View>
          <View className="flex-row items-center mb-2">
            <Feather name="mouse-pointer" size={12} color="#8C877E" />
            <Text className="text-xs font-medium text-[#8C877E] ml-1.5">
              문장의 원하는 단어를 탭하면 내 단어장으로 스크랩됩니다
            </Text>
          </View>
          <View className="flex-row flex-wrap items-baseline">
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
                className="max-w-full shrink mr-1.5 mb-1 px-0.5 py-0.5 border-b border-dashed border-[#D6D2C8] active:bg-[#EFECE4] rounded"
              >
                <Text className="text-[16px] font-medium text-[#161514] leading-7">
                  {word}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Cultural Tip Magazine Callout */}
        {post.cultural_tip ? (
          <View className="mt-4 pl-4 pr-4 py-3.5 rounded-r-2xl bg-[#FAF8F4] border-l-[3px] border-[#C25E00]">
            <View className="flex-row items-center mb-1">
              <Feather name="compass" size={13} color="#C25E00" />
              <Text className="text-xs font-extrabold text-[#C25E00] uppercase tracking-wider ml-1.5">
                현지 문화 속뜻 (Cultural Note)
              </Text>
            </View>
            <Text className="text-[15px] text-[#2C2A27] leading-6 mwg-pretty">
              {post.cultural_tip}
            </Text>
          </View>
        ) : null}

        {/* Minimal Culture Tags */}
        {post.culture_tags && post.culture_tags.length > 0 && (
          <View className="flex-row flex-wrap mt-4">
            {post.culture_tags.map((tag) => (
              <View
                key={tag}
                className="mr-2 mb-2 px-3 py-1 rounded-full bg-[#F6F4EF] border border-[#E6E3DC]"
              >
                <Text className="text-xs font-semibold text-[#6E6A63]">
                  {tag}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Contextual Translation Error */}
        {translateError && (
          <View className="mt-3 p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA]">
            <Text className="text-[13px] font-semibold text-[#991B1B]">
              {translateError}
            </Text>
          </View>
        )}

        {/* AI Contextual Translation (Nuance Bridge) Drawer */}
        {translation && (
          <View className="mt-4 p-4 rounded-2xl bg-[#F6F4EF] border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-2.5 flex-wrap gap-2">
              <View className="flex-row items-center">
                <Feather name="globe" size={14} color="#161514" />
                <Text className="text-xs font-extrabold text-[#161514] uppercase tracking-wider ml-1.5">
                  AI 뉘앙스 번역
                </Text>
              </View>
              <View className="px-2.5 py-1 rounded-full bg-[#E6F4EF] border border-[#BCE3D6] flex-row items-center">
                <Feather name="check-circle" size={12} color="#155E4B" />
                <Text className="text-xs font-bold text-[#155E4B] ml-1">
                  원어민 자연스러움 98%
                </Text>
              </View>
            </View>

            <Text className="text-[13px] text-[#6E6A63] mb-1.5 leading-5">
              직역: {translation.literal_translation}
            </Text>
            <Text className="text-[16px] font-bold text-[#161514] mb-3 leading-6 mwg-pretty">
              {translation.natural_translation}
            </Text>
            <View className="p-3.5 rounded-xl bg-white border border-[#E6E3DC] mb-3">
              <Text className="text-[15px] text-[#2C2A27] leading-6 mwg-pretty">
                {translation.nuance_bridge}
              </Text>
            </View>
            <Pressable
              onPress={() => onScrapWord(post.key_word, post.caption, post)}
              className="min-h-[44px] self-start px-4 rounded-xl bg-[#161514] flex-row items-center justify-center"
            >
              <Feather name="bookmark" size={14} color="#FFFFFF" />
              <Text className="text-white text-[13px] font-bold ml-2">
                의역 표현 단어장에 저장
              </Text>
            </Pressable>
          </View>
        )}

        {/* Unified Editorial Action Bar */}
        <View className="flex-row flex-wrap items-center justify-between mt-4 pt-3.5 border-t border-[#F1EFE9]">
          <View className="flex-row flex-wrap items-center">
            <Pressable
              onPress={handleContextualTranslate}
              className={`min-h-[44px] px-3.5 rounded-xl border mr-2 mb-2 flex-row items-center justify-center ${
                translation
                  ? "bg-[#161514] border-[#161514]"
                  : "bg-[#FAF8F4] border-[#E6E3DC]"
              }`}
            >
              {loadingTranslate ? (
                <ActivityIndicator size="small" color="#161514" />
              ) : (
                <>
                  <Feather
                    name="globe"
                    size={14}
                    color={translation ? "#FFFFFF" : "#161514"}
                  />
                  <Text
                    className={`text-[13px] font-bold ml-1.5 ${
                      translation ? "text-white" : "text-[#161514]"
                    }`}
                  >
                    {translation ? "번역 닫기" : "AI 뉘앙스 번역"}
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => setShowPolishForm((prev) => !prev)}
              className={`min-h-[44px] px-3.5 rounded-xl border mr-2 mb-2 flex-row items-center justify-center ${
                showPolishForm
                  ? "bg-[#155E4B] border-[#155E4B]"
                  : "bg-[#FAF8F4] border-[#E6E3DC]"
              }`}
            >
              <Feather
                name="edit-3"
                size={14}
                color={showPolishForm ? "#FFFFFF" : "#155E4B"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  showPolishForm ? "text-white" : "text-[#155E4B]"
                }`}
              >
                표현 다듬기
              </Text>
            </Pressable>

            <Pressable
              onPress={handleThanksStamp}
              className={`min-h-[44px] px-3.5 rounded-xl border mr-2 mb-2 flex-row items-center justify-center ${
                hasThanked
                  ? "bg-[#C25E00] border-[#C25E00]"
                  : "bg-[#FAF8F4] border-[#E6E3DC]"
              }`}
            >
              <Feather
                name="heart"
                size={14}
                color={hasThanked ? "#FFFFFF" : "#C25E00"}
              />
              <Text
                className={`text-[13px] font-bold ml-1.5 ${
                  hasThanked ? "text-white" : "text-[#161514]"
                }`}
              >
                고마워요 {thanksCount}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => setShowCommunityNotes((prev) => !prev)}
            className={`min-h-[44px] px-3.5 rounded-xl border mb-2 flex-row items-center justify-center ${
              showCommunityNotes
                ? "bg-[#161514] border-[#161514]"
                : "bg-white border-[#E6E3DC]"
            }`}
          >
            <Feather
              name="message-circle"
              size={14}
              color={showCommunityNotes ? "#FFFFFF" : "#6E6A63"}
            />
            <Text
              className={`text-[13px] font-bold ml-1.5 ${
                showCommunityNotes ? "text-white" : "text-[#6E6A63]"
              }`}
            >
              각주 {localPolishes.length}
            </Text>
          </Pressable>
        </View>

        {/* Gentle Polish / Community Note Input Form */}
        {showPolishForm && (
          <View className="mt-3 p-4 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC]">
            <Text className="text-[14px] font-bold text-[#161514] mb-3">
              다정한 표현 교정 및 문화 각주 (+15 Cultural Points)
            </Text>
            <View className="flex-row flex-wrap mb-3">
              {[
                { key: "polish", label: "표현 교정" },
                { key: "community_note", label: "문화 각주" },
                { key: "question_preset", label: "질문 프리셋" },
              ].map((tab) => (
                <Pressable
                  key={tab.key}
                  onPress={() => setPolishType(tab.key as any)}
                  className={`min-h-[44px] mr-2 mb-1.5 px-3.5 rounded-full items-center justify-center border ${
                    polishType === tab.key
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-white border-[#E6E3DC]"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      polishType === tab.key ? "text-white" : "text-[#6E6A63]"
                    }`}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {polishType === "question_preset" && (
              <View className="flex-row flex-wrap mb-2.5">
                {[
                  "어느 시간대에 가장 자주 쓰는 말인가요?",
                  "친한 친구 사이에도 이렇게 말하나요?",
                  "비슷한 뜻의 다른 지역 표현도 있나요?",
                ].map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setSuggestedExpr(preset)}
                    className="min-h-[44px] mr-2 mb-2 px-3 rounded-xl bg-white border border-[#E6E3DC] justify-center"
                  >
                    <Text className="text-[13px] font-medium text-[#161514]">
                      + {preset}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            <TextInput
              value={suggestedExpr}
              onChangeText={setSuggestedExpr}
              placeholder="더 자연스러운 원어민 표현이나 질문을 적어주세요"
              placeholderTextColor="#8C877E"
              className="min-h-[48px] bg-white px-4 py-3 rounded-xl border border-[#E6E3DC] text-[15px] text-[#161514] mb-2.5"
            />
            <TextInput
              value={nuanceText}
              onChangeText={setNuanceText}
              placeholder="뉘앙스 설명 또는 문화적 배경을 덧붙여주세요"
              placeholderTextColor="#8C877E"
              className="min-h-[48px] bg-white px-4 py-3 rounded-xl border border-[#E6E3DC] text-[15px] text-[#161514] mb-3"
            />
            <Pressable
              onPress={handleCreatePolish}
              disabled={submittingPolish}
              className="min-h-[48px] bg-[#155E4B] rounded-xl items-center justify-center flex-row"
            >
              <Feather name="check" size={16} color="#FFFFFF" />
              <Text className="text-white text-[14px] font-bold ml-2">
                {submittingPolish
                  ? "등록 중..."
                  : "다정한 각주 등록하고 포인트 받기"}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Community Notes & Polishes Drawer */}
        {showCommunityNotes && (
          <View className="mt-3 p-4 rounded-2xl bg-[#F6F4EF] border border-[#E6E3DC]">
            <Text className="text-[14px] font-bold text-[#161514] mb-3">
              커뮤니티 문화 각주 & 표현 다듬기
            </Text>
            {localPolishes.length === 0 ? (
              <Text className="text-[15px] text-[#6E6A63] leading-6">
                아직 등록된 각주가 없습니다. 첫 번째 다정한 각주를 남겨보세요.
              </Text>
            ) : (
              localPolishes.map((item) => (
                <View
                  key={item.id}
                  className="mb-3 p-4 rounded-xl bg-white border border-[#E6E3DC]"
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <Text className="text-xs font-bold text-[#155E4B] uppercase tracking-wide">
                      {item.type === "polish"
                        ? "Gentle Polish"
                        : item.type === "question_preset"
                        ? "Cultural Question"
                        : "Community Note"}{" "}
                      · @{item.author_username}
                    </Text>
                    <Pressable
                      onPress={() => handleUpvotePolish(item.id)}
                      className={`min-h-[44px] px-3 rounded-full border flex-row items-center justify-center ${
                        upvotedPolishIds.includes(item.id)
                          ? "bg-[#161514] border-[#161514]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Feather
                        name="thumbs-up"
                        size={13}
                        color={
                          upvotedPolishIds.includes(item.id)
                            ? "#F5C26B"
                            : "#6E6A63"
                        }
                      />
                      <Text
                        className={`text-xs font-bold ml-1.5 ${
                          upvotedPolishIds.includes(item.id)
                            ? "text-white"
                            : "text-[#6E6A63]"
                        }`}
                      >
                        {item.upvotes}
                      </Text>
                    </Pressable>
                  </View>

                  {item.type === "polish" ? (
                    <View className="mb-2.5 p-3 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC]">
                      <Text className="text-[14px] text-[#8C877E] line-through mb-1 leading-5">
                        Before: {post.caption}
                      </Text>
                      <Text className="text-[15px] font-bold text-[#155E4B] leading-6">
                        After: “{item.suggested_expression}”
                      </Text>
                    </View>
                  ) : (
                    <Text className="text-[15px] font-bold text-[#161514] mb-1.5 leading-6">
                      “{item.suggested_expression}”
                    </Text>
                  )}

                  <Text className="text-[15px] text-[#2C2A27] leading-6">
                    {item.nuance_explanation}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </View>
    </View>
  );
};
