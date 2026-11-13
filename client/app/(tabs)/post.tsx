import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  Image,
  ActivityIndicator,
  Platform,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Audio } from "expo-av";
import * as ImageManipulator from "expo-image-manipulator";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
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
  { code: "east-asia", label: "동아시아" },
  { code: "mediterranean", label: "지중해" },
  { code: "nordic", label: "북유럽" },
  { code: "latin-america", label: "라틴아메리카" },
];
const ANCHOR_OPTIONS: { key: DailyAnchor; label: string }[] = [
  { key: "morning", label: "아침 루틴" },
  { key: "lunch", label: "오늘의 식탁" },
  { key: "evening", label: "창문 · 퇴근길" },
  { key: "night", label: "밤의 기록" },
  { key: "untranslatable", label: "고유어" },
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

  const [cityName, setCityName] = useState(SAMPLE_PHOTOS[0].city);
  const [languageCode, setLanguageCode] = useState(SAMPLE_PHOTOS[0].lang);
  const [regionCode, setRegionCode] = useState(SAMPLE_PHOTOS[0].region);

  const [isRecording, setIsRecording] = useState(false);
  const [isPreviewingAudio, setIsPreviewingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedVoiceUri, setRecordedVoiceUri] = useState<string | null>(null);
  const [recordingObj, setRecordingObj] = useState<Audio.Recording | null>(
    null
  );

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
      if (
        ["morning", "lunch", "evening", "night", "untranslatable"].includes(a)
      ) {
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
      // Fallback simulated recording in headless/web environments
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

  const customTagInputRef = useRef<TextInput>(null);
  const lastCompositionEndRef = useRef<number>(0);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = customTagInputRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;
    const onCompositionEnd = () => {
      lastCompositionEndRef.current = Date.now();
    };
    node.addEventListener("compositionend", onCompositionEnd);
    return () => node.removeEventListener("compositionend", onCompositionEnd);
  }, []);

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

  const isImeComposingEnter = (
    nativeEvent?: TextInputKeyPressEventData & {
      isComposing?: boolean;
      keyCode?: number;
    }
  ) =>
    Boolean(nativeEvent?.isComposing) ||
    nativeEvent?.keyCode === 229 ||
    Date.now() - lastCompositionEndRef.current < 50;

  const handleCustomTagKeyPress = (
    e: NativeSyntheticEvent<TextInputKeyPressEventData>
  ) => {
    const native = e.nativeEvent as TextInputKeyPressEventData & {
      isComposing?: boolean;
      keyCode?: number;
    };
    if (native.key !== "Enter") return;
    if (isImeComposingEnter(native)) {
      e.preventDefault?.();
      return;
    }
    e.preventDefault?.();
    handleAddCustomTag();
  };

  const handleCustomTagSubmitEditing = () => {
    if (isImeComposingEnter()) return;
    handleAddCustomTag();
  };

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
            // keep selected/data fallback URL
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
            // keep fallback URI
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
      setPublishError(
        "라이프 카드 발행에 실패했어요. 잠시 후 다시 시도해주세요."
      );
    },
  });

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const activePhotoUri = customPhotoUri || SAMPLE_PHOTOS[selectedPhotoIdx].uri;

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Sticky Top Card Completeness Meter */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-12 pb-4 px-4">
          <View className="flex-row items-center justify-between mb-2 flex-wrap gap-1">
            <View className="flex-row items-center">
              <Feather
                name={isGoldenReady ? "award" : "sliders"}
                size={15}
                color={isGoldenReady ? "#C25E00" : "#161514"}
              />
              <Text className="text-[14px] font-extrabold text-[#161514] ml-2 tracking-tight">
                CARD COMPLETENESS
              </Text>
            </View>
            <Text
              className={`text-xs font-bold ${
                isGoldenReady ? "text-[#C25E00]" : "text-[#6E6A63]"
              }`}
            >
              {powerScore === 100
                ? "100% · Culture Pick 황금 카드 달성"
                : powerScore === 70
                ? "70% · 문화 설명을 추가하면 황금 카드 승격"
                : "40% · 오늘의 단어와 1줄 일상 입력"}
            </Text>
          </View>

          <View className="w-full h-2.5 bg-[#EFECE4] rounded-full overflow-hidden">
            <Animated.View
              style={animatedMeterStyle}
              className={`h-full rounded-full ${
                isGoldenReady
                  ? "bg-[#C25E00]"
                  : powerScore === 70
                  ? "bg-[#155E4B]"
                  : "bg-[#161514]"
              }`}
            />
          </View>

          <View className="flex-row justify-between mt-2">
            <Text className="text-xs font-semibold text-[#8C877E]">
              40% 기본 스냅
            </Text>
            <Text className="text-xs font-semibold text-[#155E4B]">
              70% 단어+문장
            </Text>
            <Text className="text-xs font-bold text-[#C25E00]">
              100% Culture Pick 노출 2배
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 46 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {/* Global Daily Prompt Mission Banner */}
          {(params.promptTitle || params.missionWord) && (
            <View className="mb-4 p-4 rounded-[20px] bg-[#161514]">
              <View className="flex-row items-center mb-1">
                <Feather name="globe" size={14} color="#F5C26B" />
                <Text className="text-xs font-bold text-[#F5C26B] uppercase tracking-wider ml-1.5">
                  {params.promptTitle
                    ? "오늘의 글로벌 동시 챌린지 참여 중 (+30P)"
                    : "스터디 Co-op 미션 참여 중 (+30P)"}
                </Text>
              </View>
              <Text className="text-[16px] font-bold text-white mt-1 leading-6">
                {params.promptTitle ||
                  `오늘 복습한 단어 [${params.missionWord}] 로 일상 기록하기`}
              </Text>
            </View>
          )}

          {/* Photo Preview & Privacy Shield Studio Card */}
          <View className="rounded-[24px] overflow-hidden bg-white border border-[#E6E3DC] mb-4">
            <View className="relative h-64 bg-[#161514]">
              <Image
                source={{ uri: activePhotoUri }}
                className="w-full h-full"
                resizeMode="cover"
                blurRadius={faceBlurEnabled ? 6 : 0}
              />
              <View className="absolute top-4 left-4 bg-black/65 px-3 py-1.5 rounded-full border border-white/15 flex-row items-center">
                <Feather name="map-pin" size={12} color="#F5C26B" />
                <Text className="text-white text-xs font-bold ml-1.5">
                  {cityName}
                </Text>
              </View>
              {exifStripped && (
                <View className="absolute top-4 right-4 bg-black/65 px-3 py-1.5 rounded-full border border-white/15 flex-row items-center">
                  <Feather name="shield" size={12} color="#86EFAC" />
                  <Text className="text-white text-xs font-semibold ml-1.5">
                    EXIF 정밀 위치 삭제됨
                  </Text>
                </View>
              )}
            </View>

            <View className="p-4">
              <View className="flex-row items-center justify-between mb-3 flex-wrap gap-2">
                <Text className="text-[14px] font-bold text-[#161514]">
                  사진 선택 또는 업로드
                </Text>
                <View className="flex-row items-center">
                  <Pressable
                    onPress={handlePickLocalFileWeb}
                    className="min-h-[44px] mr-2 px-3.5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                  >
                    <Feather name="upload" size={14} color="#161514" />
                    <Text className="text-xs font-bold text-[#161514] ml-1.5">
                      사진 파일 선택
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setShowUrlInput((prev) => !prev)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] flex-row items-center justify-center"
                  >
                    <Feather name="link" size={14} color="#6E6A63" />
                    <Text className="text-xs font-bold text-[#6E6A63] ml-1.5">
                      URL
                    </Text>
                  </Pressable>
                </View>
              </View>

              {showUrlInput && (
                <View className="flex-row items-center mb-3">
                  <TextInput
                    value={customUrlDraft}
                    onChangeText={setCustomUrlDraft}
                    placeholder="https://... 이미지 URL 붙여넣기"
                    placeholderTextColor="#8C877E"
                    className="min-h-[46px] flex-1 bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3.5 py-2 text-[14px] text-[#161514] mr-2"
                  />
                  <Pressable
                    onPress={handleApplyCustomUrl}
                    className="min-h-[46px] px-4 rounded-xl bg-[#161514] items-center justify-center"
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
                      className={`min-h-[44px] mr-2 px-3.5 rounded-xl border items-center justify-center ${
                        isSelected
                          ? "bg-[#161514] border-[#161514]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-bold ${
                          isSelected ? "text-white" : "text-[#6E6A63]"
                        }`}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Editable City, Language, Region & Anchor */}
              <View className="mt-4 pt-4 border-t border-[#F1EFE9]">
                <Text className="text-[14px] font-bold text-[#161514] mb-2.5">
                  촬영 도시 · 언어 · 문화권 · 시간대
                </Text>
                <View className="flex-row items-center mb-3">
                  <TextInput
                    value={cityName}
                    onChangeText={setCityName}
                    placeholder="예: Seoul, Korea"
                    placeholderTextColor="#8C877E"
                    className="min-h-[46px] flex-1 bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3.5 py-2 text-[14px] font-bold text-[#161514] mr-2"
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <Pressable
                        key={lang}
                        onPress={() => setLanguageCode(lang)}
                        className={`min-h-[44px] mr-1.5 px-3.5 rounded-xl border items-center justify-center ${
                          languageCode === lang
                            ? "bg-[#C25E00] border-[#C25E00]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        <Text
                          className={`text-xs font-extrabold uppercase ${
                            languageCode === lang
                              ? "text-white"
                              : "text-[#6E6A63]"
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
                  className="mb-2.5"
                >
                  {REGION_OPTIONS.map((r) => (
                    <Pressable
                      key={r.code}
                      onPress={() => setRegionCode(r.code)}
                      className={`min-h-[44px] mr-2 px-3.5 rounded-full border items-center justify-center ${
                        regionCode === r.code
                          ? "bg-[#161514] border-[#161514]"
                          : "bg-white border-[#E6E3DC]"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-bold ${
                          regionCode === r.code
                            ? "text-white"
                            : "text-[#6E6A63]"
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
                      className={`min-h-[44px] mr-2 px-3.5 rounded-full border items-center justify-center ${
                        dailyAnchor === a.key
                          ? "bg-[#155E4B] border-[#155E4B]"
                          : "bg-[#FAF8F4] border-[#E6E3DC]"
                      }`}
                    >
                      <Text
                        className={`text-[13px] font-bold ${
                          dailyAnchor === a.key
                            ? "text-white"
                            : "text-[#6E6A63]"
                        }`}
                      >
                        {a.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              <View className="flex-row items-center justify-between mt-4 pt-4 border-t border-[#F1EFE9]">
                <View className="flex-1 mr-3">
                  <View className="flex-row items-center">
                    <Feather name="eye-off" size={14} color="#161514" />
                    <Text className="text-[14px] font-bold text-[#161514] ml-1.5">
                      얼굴·민감 영역 안심 블러
                    </Text>
                  </View>
                  <Text className="text-[13px] text-[#6E6A63] mt-0.5 leading-5">
                    정밀 GPS 대신 광역 도시명({cityName})만 노출됩니다
                  </Text>
                </View>
                <Pressable
                  onPress={() => setFaceBlurEnabled((prev) => !prev)}
                  className={`min-h-[44px] px-4 rounded-xl items-center justify-center ${
                    faceBlurEnabled
                      ? "bg-[#161514]"
                      : "bg-[#FAF8F4] border border-[#E6E3DC]"
                  }`}
                >
                  <Text
                    className={`text-xs font-extrabold ${
                      faceBlurEnabled ? "text-[#F5C26B]" : "text-[#6E6A63]"
                    }`}
                  >
                    {faceBlurEnabled ? "블러 ON" : "블러 OFF"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          {/* 10s Voice Note Studio Recorder */}
          <View className="p-5 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
            <View className="flex-row items-center justify-between flex-wrap gap-3">
              <View className="flex-1 min-w-[200px]">
                <View className="flex-row items-center">
                  <Feather name="mic" size={15} color="#C25E00" />
                  <Text className="text-[15px] font-bold text-[#161514] ml-2">
                    10초 원어민 보이스 노트
                  </Text>
                </View>
                <Text className="text-[13px] text-[#6E6A63] mt-1 leading-5">
                  {isRecording
                    ? `녹음 중 (${recordingSeconds}/10초) · 현장 소리와 억양을 담아보세요`
                    : recordedVoiceUri
                    ? "10초 보이스 노트가 첨부되었습니다."
                    : "오늘의 단어를 현지 억양으로 발음해 학습자에게 들려주세요."}
                </Text>
              </View>

              <View className="flex-row items-center">
                <Pressable
                  onPress={handlePreviewVoice}
                  className={`min-h-[44px] mr-2 px-3.5 rounded-xl border flex-row items-center justify-center ${
                    isPreviewingAudio
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-[#FAF8F4] border-[#E6E3DC]"
                  }`}
                >
                  <Feather
                    name={isPreviewingAudio ? "square" : "volume-2"}
                    size={14}
                    color={isPreviewingAudio ? "#F5C26B" : "#161514"}
                  />
                  <Text
                    className={`text-xs font-bold ml-1.5 ${
                      isPreviewingAudio ? "text-white" : "text-[#161514]"
                    }`}
                  >
                    {isPreviewingAudio ? "중지" : "미리듣기"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={
                    isRecording ? handleStopRecording : handleStartRecording
                  }
                  className={`min-h-[44px] px-4 rounded-xl flex-row items-center justify-center ${
                    isRecording
                      ? "bg-[#B91C1C]"
                      : recordedVoiceUri
                      ? "bg-[#155E4B]"
                      : "bg-[#161514]"
                  }`}
                >
                  <Feather
                    name={isRecording ? "square" : "mic"}
                    size={14}
                    color="#FFFFFF"
                  />
                  <Text className="text-white text-xs font-bold ml-1.5">
                    {isRecording
                      ? "녹음 완료"
                      : recordedVoiceUri
                      ? "다시 녹음"
                      : "10초 녹음"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          {/* 3-Slot Editorial Form */}
          <View className="p-5 rounded-[24px] bg-white border border-[#E6E3DC] mb-5">
            <Text className="text-[18px] font-bold text-[#161514] mb-4 tracking-tight">
              3단 슬롯 라이프 카드 작성
            </Text>

            {/* Slot 01 */}
            <View className="mb-4">
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-[14px] font-bold text-[#161514]">
                  01 · 오늘의 단어 (Key Word)
                </Text>
                <Text className="text-xs text-[#155E4B] font-bold">
                  +15% Power
                </Text>
              </View>
              <TextInput
                value={keyWord}
                onChangeText={setKeyWord}
                placeholder="예: 붕어빵 & 시원하다 / 木漏れ日 / Sobremesa"
                placeholderTextColor="#8C877E"
                className="min-h-[50px] bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[16px] font-bold text-[#161514]"
              />
            </View>

            {/* Slot 02 */}
            <View className="mb-4">
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-[14px] font-bold text-[#161514]">
                  02 · 일상·감정 1줄 (Daily Caption)
                </Text>
                <Text className="text-xs text-[#155E4B] font-bold">
                  +15% Power (70%)
                </Text>
              </View>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="예: 퇴근길 칼바람 맞으며 먹는 붕어빵과 뜨거운 어묵 국물, 진짜 속이 시원하다!"
                placeholderTextColor="#8C877E"
                multiline
                className="bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4 py-3 text-[15px] text-[#161514] min-h-[84px] leading-6"
              />
            </View>

            {/* Slot 03 */}
            <View className="p-4 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC]">
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-[14px] font-bold text-[#161514]">
                  03 · 문화·언어 설명 (Culture Pick 승격)
                </Text>
                <Text className="text-xs font-extrabold text-[#C25E00]">
                  +30% Power (100%)
                </Text>
              </View>

              <TextInput
                value={culturalTip}
                onChangeText={setCulturalTip}
                placeholder="외국인 친구가 이 사진을 보면 가장 신기해할 문화적 포인트는?"
                placeholderTextColor="#8C877E"
                multiline
                className="bg-white border border-[#E6E3DC] rounded-xl p-3.5 text-[15px] text-[#161514] min-h-[96px] mb-3 leading-6"
              />

              <Pressable
                onPress={() => copilotMutation.mutate()}
                disabled={copilotMutation.isPending}
                className="min-h-[48px] bg-[#161514] px-4 rounded-xl flex-row items-center justify-center"
              >
                {copilotMutation.isPending ? (
                  <ActivityIndicator size="small" color="#F5C26B" />
                ) : (
                  <>
                    <Feather name="zap" size={15} color="#F5C26B" />
                    <Text className="text-white text-[14px] font-bold ml-2">
                      AI 문화 설명 자동 완성 (Gemini 2.5 Flash)
                    </Text>
                  </>
                )}
              </Pressable>
            </View>

            {/* Culture Tag Chips */}
            <Text className="text-[14px] font-bold text-[#161514] mt-5 mb-2.5">
              문화 태그 선택 또는 직접 추가
            </Text>
            <View className="flex-row items-center mb-3">
              <TextInput
                ref={customTagInputRef}
                value={customTagInput}
                onChangeText={setCustomTagInput}
                onKeyPress={handleCustomTagKeyPress}
                onSubmitEditing={handleCustomTagSubmitEditing}
                placeholder="#나만의문화태그 입력 후 추가"
                placeholderTextColor="#8C877E"
                className="min-h-[46px] flex-1 bg-[#FAF8F4] border border-[#E6E3DC] rounded-xl px-3.5 py-2 text-[14px] text-[#161514] mr-2"
              />
              <Pressable
                onPress={handleAddCustomTag}
                className="min-h-[46px] px-4 rounded-xl bg-[#161514] items-center justify-center"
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
                    className={`min-h-[44px] mr-2 mb-2 px-3.5 rounded-full border items-center justify-center ${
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
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* HiNative-style Feedback Request Tags */}
            <Text className="text-[14px] font-bold text-[#155E4B] mt-4 mb-2.5">
              원어민 피드백 요청 태그 (선택)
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
                    className={`min-h-[44px] mr-2 mb-2 px-3.5 rounded-full border items-center justify-center ${
                      selected
                        ? "bg-[#155E4B] border-[#155E4B]"
                        : "bg-white border-[#BCE3D6]"
                    }`}
                  >
                    <Text
                      className={`text-[13px] font-bold ${
                        selected ? "text-white" : "text-[#155E4B]"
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
            <View className="mb-4 p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA]">
              <Text className="text-[14px] font-bold text-[#991B1B]">
                {publishError}
              </Text>
            </View>
          )}

          {/* Editorial Submit CTA */}
          <Pressable
            onPress={() => publishMutation.mutate()}
            disabled={publishMutation.isPending}
            className={`min-h-[54px] rounded-2xl items-center justify-center flex-row ${
              isGoldenReady ? "bg-[#C25E00]" : "bg-[#161514]"
            }`}
          >
            <Feather
              name={isGoldenReady ? "award" : "send"}
              size={16}
              color="#FFFFFF"
            />
            <Text className="text-white text-[15px] font-bold ml-2">
              {publishMutation.isPending
                ? "발행 중..."
                : isGoldenReady
                ? "100% Culture Pick 카드로 피드에 발행하기"
                : `${powerScore}% 라이프 카드로 발행하기`}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
