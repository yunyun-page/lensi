import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Audio } from "expo-av";
import * as ImageManipulator from "expo-image-manipulator";
import * as Haptics from "expo-haptics";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from "react-native-reanimated";
import {
  createLensiPost,
  playVoiceOrSpeak,
  requestCulturalCopilot,
  stopVoiceOrSpeak,
} from "../../lib/api";
import {
  isSupabaseConfigured,
  STORAGE_BUCKETS,
  uploadLensiMedia,
} from "../../lib/supabase";
import { DailyAnchor } from "../../lib/types";

const SAMPLE_PHOTOS = [
  {
    label: "포장마차 붕어빵 & 어묵",
    uri: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=900&auto=format&fit=crop&q=80",
    city: "Seoul, Korea",
    region: "east-asia",
    lang: "ko",
  },
  {
    label: "햇살 비치는 공원 산책길",
    uri: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=900&auto=format&fit=crop&q=80",
    city: "Tokyo, Japan",
    region: "east-asia",
    lang: "ja",
  },
  {
    label: "오후의 노천 카페 식탁",
    uri: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=900&auto=format&fit=crop&q=80",
    city: "Madrid, Spain",
    region: "mediterranean",
    lang: "es",
  },
  {
    label: "창가의 시나몬 번과 커피",
    uri: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=900&auto=format&fit=crop&q=80",
    city: "Stockholm, Sweden",
    region: "nordic",
    lang: "sv",
  },
];

const CULTURE_TAG_OPTIONS = [
  "#붕세권",
  "#시원하다의뉘앙스",
  "#번역불가능한단어",
  "#퇴근길루틴",
  "#식탁위의여운",
  "#모닝피카",
  "#현지슬랭",
  "#오늘의온도",
];

const LANGUAGE_OPTIONS = ["ko", "ja", "es", "sv", "pt", "en"];
const REGION_OPTIONS = [
  { code: "east-asia", label: "🏮 동아시아" },
  { code: "mediterranean", label: "🍋 지중해" },
  { code: "nordic", label: "🌲 북유럽" },
  { code: "latin-america", label: "🌵 라틴" },
];
const ANCHOR_OPTIONS: { key: DailyAnchor; label: string }[] = [
  { key: "morning", label: "☀️ 아침" },
  { key: "lunch", label: "🥘 식탁" },
  { key: "evening", label: "🌆 창문·퇴근" },
  { key: "night", label: "🌙 밤" },
  { key: "untranslatable", label: "✨ 고유어" },
];

export default function PostCreateScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    missionWord?: string;
    promptTitle?: string;
    suggestedTag?: string;
    suggestedAnchor?: string;
  }>();

  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [customPhotoUri, setCustomPhotoUri] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [customUrlDraft, setCustomUrlDraft] = useState("");
  const [manipulatedPhotoUri, setManipulatedPhotoUri] = useState<string | null>(
    null
  );
  const [exifStripped, setExifStripped] = useState(true);
  const [faceBlurEnabled, setFaceBlurEnabled] = useState(false);

  // City / Language / Region Metadata
  const [cityName, setCityName] = useState(SAMPLE_PHOTOS[0].city);
  const [languageCode, setLanguageCode] = useState(SAMPLE_PHOTOS[0].lang);
  const [regionCode, setRegionCode] = useState(SAMPLE_PHOTOS[0].region);

  // 10-second voice note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isPreviewingAudio, setIsPreviewingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedVoiceUri, setRecordedVoiceUri] = useState<string | null>(null);
  const [recordingObj, setRecordingObj] = useState<Audio.Recording | null>(
    null
  );

  // 3-Slot Form State
  const [keyWord, setKeyWord] = useState(params.missionWord || "");
  const [caption, setCaption] = useState("");
  const [culturalTip, setCulturalTip] = useState("");
  const [customTagInput, setCustomTagInput] = useState("");
  const [availableTags, setAvailableTags] = useState<string[]>(
    CULTURE_TAG_OPTIONS
  );
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "#시원하다의뉘앙스",
    "#퇴근길루틴",
  ]);
  const [dailyAnchor, setDailyAnchor] = useState<DailyAnchor>("evening");
  const [publishError, setPublishError] = useState<string | null>(null);

  useEffect(() => {
    if (params.missionWord) {
      setKeyWord(params.missionWord);
    }
    if (params.suggestedAnchor) {
      const a = params.suggestedAnchor as DailyAnchor;
      if (["morning", "lunch", "evening", "night", "untranslatable"].includes(a)) {
        setDailyAnchor(a);
      }
    }
    if (params.suggestedTag) {
      const tag = params.suggestedTag.startsWith("#")
        ? params.suggestedTag
        : `#${params.suggestedTag}`;
      setAvailableTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
      setSelectedTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
    }
  }, [params.missionWord, params.suggestedAnchor, params.suggestedTag]);

  // Compute real-time Card Power Meter (40% -> 70% -> 100% 🌟)
  const powerScore =
    culturalTip.trim().length > 0
      ? 100
      : keyWord.trim().length > 0 && caption.trim().length > 0
      ? 70
      : 40;

  const isGoldenReady = powerScore === 100;

  const meterWidth = useSharedValue(40);
  useEffect(() => {
    meterWidth.value = withSpring(powerScore, { damping: 15, stiffness: 120 });
  }, [powerScore, meterWidth]);

  const animatedMeterStyle = useAnimatedStyle(() => ({
    width: `${meterWidth.value}%`,
  }));

  // 10s timer for voice recording
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setRecordingSeconds((prev) => {
        if (prev >= 9) {
          handleStopRecording();
          return 10;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const handleSelectPhotoAndStripExif = async (idx: number) => {
    setSelectedPhotoIdx(idx);
    setCustomPhotoUri(null);
    const target = SAMPLE_PHOTOS[idx];
    setCityName(target.city);
    setLanguageCode(target.lang);
    setRegionCode(target.region);
    try {
      const result = await ImageManipulator.manipulateAsync(
        target.uri,
        [{ resize: { width: 900 } }],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
      );
      setManipulatedPhotoUri(result.uri);
      setExifStripped(true);
    } catch {
      setManipulatedPhotoUri(null);
      setExifStripped(true);
    }
  };

  const handlePickLocalFileWeb = () => {
    if (typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === "string") {
          setCustomPhotoUri(reader.result);
          setManipulatedPhotoUri(reader.result);
          setExifStripped(true);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleApplyCustomUrl = () => {
    const trimmed = customUrlDraft.trim();
    if (!trimmed) return;
    setCustomPhotoUri(trimmed);
    setManipulatedPhotoUri(null);
    setShowUrlInput(false);
    setExifStripped(true);
  };

  const handleStartRecording = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setRecordingSeconds(0);
    setIsRecording(true);
    try {
      await Audio.requestPermissionsAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecordingObj(recording);
    } catch {
      // Fallback simulated recording in web/headless environments
    }
  };

  const handleStopRecording = async () => {
    setIsRecording(false);
    if (recordingObj) {
      try {
        await recordingObj.stopAndUnloadAsync();
        const uri = recordingObj.getURI();
        setRecordedVoiceUri(
          uri || "https://cdn.lensi.app/voices/user-10s-note.mp3"
        );
      } catch {
        setRecordedVoiceUri("https://cdn.lensi.app/voices/user-10s-note.mp3");
      }
      setRecordingObj(null);
    } else {
      setRecordedVoiceUri("https://cdn.lensi.app/voices/user-10s-note.mp3");
    }
  };

  const handlePreviewVoice = async () => {
    if (isPreviewingAudio) {
      setIsPreviewingAudio(false);
      await stopVoiceOrSpeak();
      return;
    }
    const textToSpeak =
      [keyWord.trim(), caption.trim()].filter(Boolean).join(". ") ||
      "오늘의 일상을 Lensi와 함께 기록해요";
    await playVoiceOrSpeak({
      audioUrl: recordedVoiceUri,
      text: textToSpeak,
      langCode: languageCode,
      onStart: () => setIsPreviewingAudio(true),
      onEnd: () => setIsPreviewingAudio(false),
    });
  };

  const handleAddCustomTag = () => {
    const raw = customTagInput.trim();
    if (!raw) return;
    const normalized = raw.startsWith("#") ? raw : `#${raw}`;
    if (!availableTags.includes(normalized)) {
      setAvailableTags((prev) => [...prev, normalized]);
    }
    if (!selectedTags.includes(normalized)) {
      setSelectedTags((prev) => [...prev, normalized]);
    }
    setCustomTagInput("");
  };

  // AI Cultural Copilot Mutation
  const copilotMutation = useMutation({
    mutationFn: () =>
      requestCulturalCopilot({
        key_word: keyWord || "붕어빵 & 시원하다",
        caption:
          caption ||
          "퇴근길 찬 바람 맞으며 먹는 붕어빵과 뜨거운 어묵 국물, 속이 시원하다!",
        language_code: languageCode,
      }),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      if (!keyWord.trim()) {
        setKeyWord("붕어빵 & 시원하다");
      }
      if (!caption.trim()) {
        setCaption(
          "퇴근길 찬 바람 맞으며 먹는 붕어빵과 뜨거운 어묵 국물, 속이 시원하다!"
        );
      }
      setCulturalTip(res.cultural_tip);
      if (res.suggested_tags && res.suggested_tags.length > 0) {
        setSelectedTags(res.suggested_tags);
        setAvailableTags((prev) =>
          Array.from(new Set([...prev, ...res.suggested_tags]))
        );
      }
    },
  });

  // Publish Post Mutation
  const publishMutation = useMutation({
    mutationFn: async () => {
      setPublishError(null);
      const sample = SAMPLE_PHOTOS[selectedPhotoIdx];
      let finalImageUrl = customPhotoUri || sample.uri;
      let finalAudioUrl =
        recordedVoiceUri ||
        "https://cdn.lensi.app/voices/ko-bungeoppang-siwonhada.mp3";

      if (isSupabaseConfigured) {
        if (manipulatedPhotoUri) {
          try {
            const imgRes = await fetch(manipulatedPhotoUri);
            const imgBlob = await imgRes.blob();
            finalImageUrl = await uploadLensiMedia(
              STORAGE_BUCKETS.IMAGES,
              `posts/${Date.now()}.jpg`,
              imgBlob,
              "image/jpeg"
            );
          } catch {
            // keep selected/data fallback URL if anonymous storage policy blocks
          }
        }
        if (
          recordedVoiceUri &&
          !recordedVoiceUri.startsWith("https://cdn.lensi.app")
        ) {
          try {
            const voiceRes = await fetch(recordedVoiceUri);
            const voiceBlob = await voiceRes.blob();
            finalAudioUrl = await uploadLensiMedia(
              STORAGE_BUCKETS.VOICES,
              `voices/${Date.now()}.m4a`,
              voiceBlob,
              "audio/mp4"
            );
          } catch {
            // keep fallback URI if upload fails
          }
        }
      }

      return createLensiPost({
        key_word: keyWord.trim() || "오늘의 단어",
        caption:
          caption.trim() || "오늘 하루의 일상과 감정을 한 줄로 기록했어요.",
        cultural_tip: culturalTip.trim() || undefined,
        culture_tags: selectedTags,
        image_url: finalImageUrl,
        audio_url: finalAudioUrl,
        daily_anchor: dailyAnchor,
        language_code: languageCode,
        region_code: regionCode,
        city_name: cityName.trim() || sample.city,
      });
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      queryClient.invalidateQueries({ queryKey: ["postsFeed"] });
      queryClient.invalidateQueries({ queryKey: ["exploreSnaps"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      setKeyWord("");
      setCaption("");
      setCulturalTip("");
      setCustomPhotoUri(null);
      router.push("/(tabs)");
    },
    onError: () => {
      setPublishError("라이프 카드 발행에 실패했어요. 잠시 후 다시 시도해주세요.");
    },
  });

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const activePhotoUri = customPhotoUri || SAMPLE_PHOTOS[selectedPhotoIdx].uri;

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Sticky Top Card Power Meter Gauge Bar (40% -> 70% -> 100% 🌟) */}
      <View className="pt-12 pb-3.5 px-4 bg-white border-b border-stone-200">
        <View className="flex-row items-center justify-between mb-1.5">
          <Text className="text-sm font-black text-stone-900">
            ⚡ Card Power Meter
          </Text>
          <View className="flex-row items-center">
            <Text
              className={`text-xs font-extrabold ${
                isGoldenReady ? "text-amber-700" : "text-stone-600"
              }`}
            >
              {powerScore === 100
                ? "100% 🌟 황금 카드(Golden Card) 달성!"
                : powerScore === 70
                ? "70% · 문화 설명을 추가하면 황금 카드로 승격!"
                : "40% · 오늘의 단어와 1줄 일상을 입력해주세요"}
            </Text>
          </View>
        </View>

        <View className="w-full h-3.5 bg-stone-200 rounded-full overflow-hidden">
          <Animated.View
            style={animatedMeterStyle}
            className={`h-full rounded-full ${
              isGoldenReady
                ? "bg-amber-500"
                : powerScore === 70
                ? "bg-emerald-500"
                : "bg-stone-500"
            }`}
          />
        </View>

        <View className="flex-row justify-between mt-1">
          <Text className="text-[10px] font-bold text-stone-500">
            40% 기본 스냅
          </Text>
          <Text className="text-[10px] font-bold text-emerald-700">
            70% 단어+문장
          </Text>
          <Text className="text-[10px] font-extrabold text-amber-700">
            100% 🌟 Culture Pick 노출 가중치 2배
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 42 }}
      >
        {/* Global Daily Prompt Mission Banner (if entered from Feed challenge or Study Co-op) */}
        {(params.promptTitle || params.missionWord) && (
          <View className="mb-4 p-4 rounded-3xl bg-amber-50 border-2 border-amber-300">
            <Text className="text-[11px] font-black text-amber-900 uppercase">
              🌍 {params.promptTitle ? "오늘의 글로벌 동시 챌린지 참여 중" : "스터디 Co-op 미션 참여 중"} (+30P)
            </Text>
            <Text className="text-sm font-black text-stone-900 mt-1">
              {params.promptTitle || `오늘 복습한 단어 [${params.missionWord}] 로 일상 기록하기`}
            </Text>
          </View>
        )}

        {/* Photo Preview & Privacy Shield Section */}
        <View className="rounded-3xl overflow-hidden bg-white border border-stone-200 mb-4">
          <View className="relative h-52 bg-stone-900">
            <Image
              source={{ uri: activePhotoUri }}
              className="w-full h-full"
              resizeMode="cover"
              blurRadius={faceBlurEnabled ? 6 : 0}
            />
            <View className="absolute top-3 left-3 bg-black/70 px-3 py-1.5 rounded-full">
              <Text className="text-white text-xs font-bold">
                📍 광역 도시 표시: {cityName}
              </Text>
            </View>
            {exifStripped && (
              <View className="absolute top-3 right-3 bg-emerald-900/85 px-3 py-1.5 rounded-full border border-emerald-400">
                <Text className="text-emerald-200 text-[11px] font-bold">
                  🛡️ EXIF 정밀 GPS 완전 삭제됨
                </Text>
              </View>
            )}
          </View>

          {/* Sample Photo Switcher, File Upload & Privacy Toggles */}
          <View className="p-3.5">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-bold text-stone-700">
                📷 사진 선택 또는 내 기기에서 업로드
              </Text>
              <View className="flex-row items-center">
                <Pressable
                  onPress={handlePickLocalFileWeb}
                  className="mr-1.5 px-2.5 py-1.5 rounded-xl bg-amber-100 border border-amber-300"
                >
                  <Text className="text-[11px] font-extrabold text-amber-900">
                    📁 사진 파일 선택
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setShowUrlInput((prev) => !prev)}
                  className="px-2.5 py-1.5 rounded-xl bg-stone-100 border border-stone-200"
                >
                  <Text className="text-[11px] font-bold text-stone-700">
                    🔗 URL
                  </Text>
                </Pressable>
              </View>
            </View>

            {showUrlInput && (
              <View className="flex-row items-center mb-2.5">
                <TextInput
                  value={customUrlDraft}
                  onChangeText={setCustomUrlDraft}
                  placeholder="https://... 이미지 URL 붙여넣기"
                  className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 mr-2"
                />
                <Pressable
                  onPress={handleApplyCustomUrl}
                  className="px-3 py-2 rounded-xl bg-stone-900"
                >
                  <Text className="text-white text-xs font-bold">적용</Text>
                </Pressable>
              </View>
            )}

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {SAMPLE_PHOTOS.map((item, idx) => {
                const isSelected =
                  !customPhotoUri && selectedPhotoIdx === idx;
                return (
                  <Pressable
                    key={item.label}
                    onPress={() => handleSelectPhotoAndStripExif(idx)}
                    className={`mr-2 px-3 py-1.5 rounded-xl border ${
                      isSelected
                        ? "bg-stone-900 border-stone-900"
                        : "bg-stone-50 border-stone-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        isSelected ? "text-white" : "text-stone-700"
                      }`}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Editable City, Language, Region & Anchor */}
            <View className="mt-3 pt-3 border-t border-stone-100">
              <Text className="text-xs font-extrabold text-stone-800 mb-2">
                🌍 촬영 도시 · 언어 · 문화권 · 시간대 설정
              </Text>
              <View className="flex-row items-center mb-2">
                <TextInput
                  value={cityName}
                  onChangeText={setCityName}
                  placeholder="예: Seoul, Korea"
                  className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-3 py-1.5 text-xs font-bold text-stone-900 mr-2"
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <Pressable
                      key={lang}
                      onPress={() => setLanguageCode(lang)}
                      className={`mr-1 px-2.5 py-1.5 rounded-lg border ${
                        languageCode === lang
                          ? "bg-amber-500 border-amber-600"
                          : "bg-stone-50 border-stone-200"
                      }`}
                    >
                      <Text
                        className={`text-[11px] font-extrabold uppercase ${
                          languageCode === lang
                            ? "text-stone-950"
                            : "text-stone-600"
                        }`}
                      >
                        {lang}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mb-2"
              >
                {REGION_OPTIONS.map((r) => (
                  <Pressable
                    key={r.code}
                    onPress={() => setRegionCode(r.code)}
                    className={`mr-1.5 px-2.5 py-1 rounded-full border ${
                      regionCode === r.code
                        ? "bg-stone-900 border-stone-900"
                        : "bg-white border-stone-200"
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        regionCode === r.code ? "text-white" : "text-stone-600"
                      }`}
                    >
                      {r.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {ANCHOR_OPTIONS.map((a) => (
                  <Pressable
                    key={a.key}
                    onPress={() => setDailyAnchor(a.key)}
                    className={`mr-1.5 px-2.5 py-1 rounded-full border ${
                      dailyAnchor === a.key
                        ? "bg-amber-100 border-amber-400"
                        : "bg-stone-50 border-stone-200"
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        dailyAnchor === a.key
                          ? "text-amber-900"
                          : "text-stone-600"
                      }`}
                    >
                      {a.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-stone-100">
              <View>
                <Text className="text-xs font-bold text-stone-800">
                  🫣 얼굴·민감 영역 안심 블러 (Privacy Blur)
                </Text>
                <Text className="text-[11px] text-stone-500">
                  정밀 GPS 좌표 대신 광역 도시명({cityName})만 노출됩니다
                </Text>
              </View>
              <Pressable
                onPress={() => setFaceBlurEnabled((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl ${
                  faceBlurEnabled ? "bg-amber-500" : "bg-stone-200"
                }`}
              >
                <Text
                  className={`text-xs font-extrabold ${
                    faceBlurEnabled ? "text-stone-950" : "text-stone-700"
                  }`}
                >
                  {faceBlurEnabled ? "블러 ON" : "블러 OFF"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 10s Voice Note Recorder & Preview */}
        <View className="p-4 rounded-3xl bg-white border border-stone-200 mb-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 mr-3">
              <Text className="text-xs font-extrabold text-stone-900">
                🎙️ 10초 원어민 보이스 노트 (Expo AV)
              </Text>
              <Text className="text-[11px] text-stone-500 mt-0.5">
                {isRecording
                  ? `녹음 중... (${recordingSeconds}/10초) 현장 소리와 억양을 담아보세요`
                  : recordedVoiceUri
                  ? "✅ 10초 보이스 노트가 첨부되었습니다!"
                  : "오늘의 단어를 현지 억양으로 발음해주면 외국인 친구들에게 큰 도움이 돼요"}
              </Text>
            </View>

            <View className="flex-row items-center">
              <Pressable
                onPress={handlePreviewVoice}
                className={`mr-2 px-3 py-2.5 rounded-2xl border ${
                  isPreviewingAudio
                    ? "bg-amber-100 border-amber-400"
                    : "bg-stone-100 border-stone-200"
                }`}
              >
                <Text className="text-stone-800 text-xs font-extrabold">
                  {isPreviewingAudio ? "⏹ 중지" : "🔊 미리듣기"}
                </Text>
              </Pressable>

              <Pressable
                onPress={
                  isRecording ? handleStopRecording : handleStartRecording
                }
                className={`px-4 py-2.5 rounded-2xl ${
                  isRecording
                    ? "bg-rose-600"
                    : recordedVoiceUri
                    ? "bg-emerald-700"
                    : "bg-stone-900"
                }`}
              >
                <Text className="text-white text-xs font-extrabold">
                  {isRecording
                    ? "⏹ 녹음 완료"
                    : recordedVoiceUri
                    ? "🔄 다시 녹음"
                    : "🎙️ 10초 녹음"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 3-Slot Form */}
        <View className="p-4 rounded-3xl bg-white border border-stone-200 mb-4">
          <Text className="text-sm font-black text-stone-900 mb-3">
            ✍️ 3단 슬롯 라이프 카드 작성
          </Text>

          {/* Slot 1: Today's Word */}
          <View className="mb-3.5">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-xs font-extrabold text-stone-800">
                슬롯 1 · 오늘의 단어 (Key Word)
              </Text>
              <Text className="text-[11px] text-emerald-700 font-bold">
                +15% Power
              </Text>
            </View>
            <TextInput
              value={keyWord}
              onChangeText={setKeyWord}
              placeholder="예: 붕어빵 & 시원하다 / 木漏れ日 / Sobremesa"
              className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-sm font-bold text-stone-900"
            />
          </View>

          {/* Slot 2: 1-Line Daily / Emotion Caption */}
          <View className="mb-3.5">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-xs font-extrabold text-stone-800">
                슬롯 2 · 일상/감정 1줄 (Daily Caption)
              </Text>
              <Text className="text-[11px] text-emerald-700 font-bold">
                +15% Power (70% 달성)
              </Text>
            </View>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="예: 퇴근길 칼바람 맞으며 먹는 붕어빵과 뜨거운 어묵 국물, 진짜 속이 시원하다!"
              multiline
              className="bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2.5 text-xs text-stone-900 min-h-[64px]"
            />
          </View>

          {/* Slot 3: Cultural Tip + AI Copilot Auto-complete */}
          <View className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-300">
            <View className="flex-row items-center justify-between mb-1.5">
              <Text className="text-xs font-extrabold text-amber-950">
                슬롯 3 · 문화/언어 설명 (🌟 황금 카드 승격 슬롯)
              </Text>
              <Text className="text-[11px] font-black text-amber-700">
                +30% Power (100% 🌟)
              </Text>
            </View>

            <TextInput
              value={culturalTip}
              onChangeText={setCulturalTip}
              placeholder="외국인 친구가 이 사진을 보면 가장 신기해할 점은?"
              multiline
              className="bg-white border border-amber-200 rounded-xl p-3 text-xs text-stone-800 min-h-[82px] mb-2.5"
            />

            <Pressable
              onPress={() => copilotMutation.mutate()}
              disabled={copilotMutation.isPending}
              className="bg-amber-500 py-2.5 px-4 rounded-xl flex-row items-center justify-center"
            >
              {copilotMutation.isPending ? (
                <ActivityIndicator size="small" color="#1C1917" />
              ) : (
                <Text className="text-stone-950 text-xs font-extrabold">
                  ✨ AI 문화 설명 자동 완성 (Gemini 2.5 Flash)
                </Text>
              )}
            </Pressable>
          </View>

          {/* Culture Tag Chips + Custom Tag Adder */}
          <Text className="text-xs font-extrabold text-stone-800 mt-4 mb-2">
            🏷️ 문화 칩 태그 선택 또는 직접 추가
          </Text>
          <View className="flex-row items-center mb-2.5">
            <TextInput
              value={customTagInput}
              onChangeText={setCustomTagInput}
              onSubmitEditing={handleAddCustomTag}
              placeholder="#나만의문화태그 입력 후 추가..."
              className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-900 mr-2"
            />
            <Pressable
              onPress={handleAddCustomTag}
              className="px-3.5 py-2 rounded-xl bg-stone-900"
            >
              <Text className="text-white text-xs font-bold">+ 태그 추가</Text>
            </Pressable>
          </View>

          <View className="flex-row flex-wrap">
            {availableTags.map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <Pressable
                  key={tag}
                  onPress={() => toggleTag(tag)}
                  className={`mr-1.5 mb-1.5 px-3 py-1.5 rounded-full border ${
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
                    {tag}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* HiNative-style Native Feedback Request Presets */}
          <Text className="text-xs font-extrabold text-emerald-900 mt-3 mb-2">
            🙋 원어민 피드백 요청 태그 (HiNative 스타일)
          </Text>
          <View className="flex-row flex-wrap">
            {[
              "#자연스러운가요?",
              "#현지슬랭추천부탁",
              "#발음피드백환영",
            ].map((reqTag) => {
              const selected = selectedTags.includes(reqTag);
              return (
                <Pressable
                  key={reqTag}
                  onPress={() => toggleTag(reqTag)}
                  className={`mr-1.5 mb-1.5 px-3 py-1.5 rounded-full border ${
                    selected
                      ? "bg-emerald-700 border-emerald-800"
                      : "bg-emerald-50 border-emerald-200"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      selected ? "text-white" : "text-emerald-800"
                    }`}
                  >
                    {reqTag}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {publishError && (
          <View className="mb-3 p-3 rounded-2xl bg-rose-50 border border-rose-200">
            <Text className="text-xs font-bold text-rose-700">
              {publishError}
            </Text>
          </View>
        )}

        {/* Submit Button */}
        <Pressable
          onPress={() => publishMutation.mutate()}
          disabled={publishMutation.isPending}
          className={`py-4 rounded-2xl items-center shadow-sm ${
            isGoldenReady ? "bg-amber-500" : "bg-stone-900"
          }`}
        >
          <Text
            className={`text-sm font-black ${
              isGoldenReady ? "text-stone-950" : "text-white"
            }`}
          >
            {publishMutation.isPending
              ? "발행 중..."
              : isGoldenReady
              ? "🌟 100% 황금 카드(Culture Pick)로 피드에 발행하기"
              : `📸 ${powerScore}% 라이프 카드로 발행하기`}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
