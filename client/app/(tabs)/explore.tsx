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
import {
  createBookmarkScrap,
  fetchBookmarks,
  fetchPostsFeed,
  playVoiceOrSpeak,
} from "../../lib/api";
import { FeedPost } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

const CULTURAL_REGIONS = [
  {
    code: "east-asia",
    name: "동아시아 (East Asia)",
    cities: "Seoul · Tokyo · Taipei",
    emoji: "🏮",
    accent: "bg-rose-50 border-rose-200",
    badge: "계절 감각어 & 포장마차 문화",
  },
  {
    code: "mediterranean",
    name: "지중해 (Mediterranean)",
    cities: "Madrid · Rome · Athens",
    emoji: "🍋",
    accent: "bg-amber-50 border-amber-200",
    badge: "식탁 위의 긴 여운 & 소브레메사",
  },
  {
    code: "nordic",
    name: "북유럽 (Nordic)",
    cities: "Stockholm · Copenhagen · Oslo",
    emoji: "🌲",
    accent: "bg-emerald-50 border-emerald-200",
    badge: "피카(Fika) & 라곰(Lagom) 일상",
  },
  {
    code: "latin-america",
    name: "라틴아메리카 (Latin America)",
    cities: "Oaxaca · Rio · Buenos Aires",
    emoji: "🌵",
    accent: "bg-orange-50 border-orange-200",
    badge: "영혼을 안아주는 다정한 어휘",
  },
];

const LANGUAGE_FILTERS = [
  { code: "all", label: "🌍 전체 언어" },
  { code: "ko", label: "🇰🇷 KO" },
  { code: "ja", label: "🇯🇵 JA" },
  { code: "es", label: "🇪🇸 ES" },
  { code: "sv", label: "🇸🇪 SV" },
  { code: "pt", label: "🇧🇷 PT" },
];

const CURATED_UNTRANSLATABLE = [
  {
    word: "시원하다 (Siwon-hada)",
    langCode: "ko",
    lang: "KO · 한국어",
    city: "Seoul, Korea",
    postId: "22222222-2222-4222-8222-222222222201",
    sentence:
      "퇴근길 칼바람 맞으며 먹는 갓 구운 붕어빵과 뜨거운 어묵 국물 한 모금, 진짜 속이 시원하다!",
    nuance:
      "온도가 차가울 때뿐 아니라 뜨거운 국물로 속이 뻥 뚫리고 개운할 때도 쓰는 한국인의 영혼 형용사",
  },
  {
    word: "木漏れ日 (Komorebi)",
    langCode: "ja",
    lang: "JA · 일본어",
    city: "Tokyo, Japan",
    postId: "22222222-2222-4222-8222-222222222202",
    sentence:
      "朝の代々木公園を散歩中、木々の葉の間から揺れながら差し込む木漏れ日に心が洗われました。",
    nuance:
      "흔들리는 나뭇잎 사이로 반짝이며 스며드는 햇빛의 찰나만을 부르는 아름다운 일본 고유어",
  },
  {
    word: "Sobremesa (소브레메사)",
    langCode: "es",
    lang: "ES · 스페인어",
    city: "Madrid, Spain",
    postId: "22222222-2222-4222-8222-222222222203",
    sentence:
      "Dos horas después de terminar la paella y seguimos en la mesa con café y risas. ¡La sobremesa es sagrada!",
    nuance:
      "식사를 마친 뒤에도 자리를 뜨지 않고 커피와 담소를 나누며 교감하는 스페인 식탁 문화",
  },
  {
    word: "Apapachar (아파파차르)",
    langCode: "es",
    lang: "ES · 멕시코(나와틀어)",
    city: "Oaxaca, Mexico",
    postId: "22222222-2222-4222-8222-222222222205",
    sentence:
      "En una noche lluviosa en Oaxaca, un chocolate caliente de la abuela te apapacha el alma.",
    nuance:
      "단순한 포옹을 넘어 '영혼으로 다정하게 쓰다듬고 안아주다'라는 뜻을 품은 고대 나와틀어 유래 표현",
  },
];

export default function ExploreScreen() {
  const queryClient = useQueryClient();
  const [selectedRegion, setSelectedRegion] = useState<string>("all");
  const [selectedLang, setSelectedLang] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const [detailPost, setDetailPost] = useState<FeedPost | null>(null);
  const [scrappedWordToast, setScrappedWordToast] = useState<string | null>(
    null
  );

  const { data, isLoading } = useQuery({
    queryKey: ["exploreSnaps", selectedRegion, selectedLang],
    queryFn: () =>
      fetchPostsFeed({
        region: selectedRegion,
        language: selectedLang,
        mode: "smart_mix",
      }),
  });

  const { data: bookmarksData } = useQuery({
    queryKey: ["bookmarks"],
    queryFn: () => fetchBookmarks(),
  });

  const scrapMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: (_, variables) => {
      setScrappedWordToast(
        `"${variables.saved_word}" 단어가 내 스터디 단어장에 추가되었어요!`
      );
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      queryClient.invalidateQueries({ queryKey: ["userProfile"] });
      queryClient.invalidateQueries({ queryKey: ["postsFeed"] });
      setTimeout(() => setScrappedWordToast(null), 3200);
    },
  });

  const allPosts = data?.posts || [];
  const allBookmarks = bookmarksData?.bookmarks || [];

  const PASSPORT_CITIES = [
    { key: "Seoul", label: "Seoul", flag: "🇰🇷", stampTitle: "붕세권" },
    { key: "Tokyo", label: "Tokyo", flag: "🇯🇵", stampTitle: "木漏れ日" },
    { key: "Madrid", label: "Madrid", flag: "🇪🇸", stampTitle: "Sobremesa" },
    { key: "Stockholm", label: "Stockholm", flag: "🇸🇪", stampTitle: "Fika" },
    { key: "Oaxaca", label: "Oaxaca", flag: "🇲🇽", stampTitle: "Apapachar" },
    { key: "Rio", label: "Rio", flag: "🇧🇷", stampTitle: "Saudade" },
  ];

  const passportStamps = useMemo(() => {
    return PASSPORT_CITIES.map((c) => {
      const bmCount = allBookmarks.filter((b) =>
        (b.post_city_name || "").toLowerCase().includes(c.key.toLowerCase())
      ).length;
      const postMatch = allPosts.find((p) =>
        p.city_name.toLowerCase().includes(c.key.toLowerCase())
      );
      const isCollected = bmCount > 0 || c.key === "Seoul";
      return {
        ...c,
        bmCount,
        isCollected,
        samplePost: postMatch || null,
      };
    });
  }, [allBookmarks, allPosts]);

  const unlockedPassportCount = passportStamps.filter(
    (s) => s.isCollected
  ).length;

  const filteredSnaps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allPosts;
    return allPosts.filter(
      (snap) =>
        snap.key_word.toLowerCase().includes(q) ||
        snap.caption.toLowerCase().includes(q) ||
        snap.city_name.toLowerCase().includes(q) ||
        (snap.cultural_tip || "").toLowerCase().includes(q) ||
        snap.culture_tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [allPosts, searchQuery]);

  // Dynamically merge curated collection + golden/untranslatable DB posts
  const untranslatableArchive = useMemo(() => {
    const seenPostIds = new Set<string>();
    const combined = CURATED_UNTRANSLATABLE.map((item) => {
      seenPostIds.add(item.postId);
      const matchedPost = allPosts.find((p) => p.id === item.postId) || null;
      return { ...item, post: matchedPost };
    });

    for (const post of allPosts) {
      if (
        (post.daily_anchor === "untranslatable" || post.is_golden_card) &&
        !seenPostIds.has(post.id)
      ) {
        seenPostIds.add(post.id);
        combined.push({
          word: post.key_word,
          langCode: post.language_code,
          lang: post.language_code.toUpperCase(),
          city: post.city_name,
          postId: post.id,
          sentence: post.caption,
          nuance: post.cultural_tip || post.caption,
          post,
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return combined.filter((item) => {
      if (selectedLang !== "all" && item.langCode !== selectedLang) {
        return false;
      }
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        item.nuance.toLowerCase().includes(q) ||
        item.sentence.toLowerCase().includes(q)
      );
    });
  }, [allPosts, selectedLang, searchQuery]);

  const handlePlayWordAudio = (
    wordKey: string,
    text: string,
    langCode: string,
    audioUrl?: string | null
  ) => {
    playVoiceOrSpeak({
      audioUrl,
      text,
      langCode,
      onStart: () => setSpeakingWord(wordKey),
      onEnd: () => setSpeakingWord(null),
    });
  };

  return (
    <View className="flex-1 bg-[#FAF7F2]">
      {/* Header */}
      <View className="pt-12 pb-3 px-4 bg-white border-b border-stone-200">
        <Text className="text-xl font-black text-stone-900">
          🌍 지구본 & 문화권 탐색
        </Text>
        <Text className="text-xs text-stone-500 mt-0.5">
          대륙별 실시간 라이프 스냅과 번역 불가능한 고유어를 수집해보세요
        </Text>

        {/* Search & Language Filter Bar */}
        <View className="mt-3 flex-row items-center bg-stone-50 border border-stone-200 rounded-2xl px-3.5 py-2">
          <Text className="text-xs mr-2">🔍</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="도시(Madrid, Tokyo), 고유어, 문화 키워드 검색..."
            className="flex-1 text-xs text-stone-900"
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery("")} className="pl-2">
              <Text className="text-xs font-bold text-stone-400">✕</Text>
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-2.5"
        >
          {LANGUAGE_FILTERS.map((lf) => {
            const active = selectedLang === lf.code;
            return (
              <Pressable
                key={lf.code}
                onPress={() => setSelectedLang(lf.code)}
                className={`mr-2 px-3 py-1.5 rounded-full border ${
                  active
                    ? "bg-stone-900 border-stone-900"
                    : "bg-white border-stone-200"
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    active ? "text-white" : "text-stone-700"
                  }`}
                >
                  {lf.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {scrappedWordToast && (
        <View className="mx-4 mt-3 px-4 py-2.5 rounded-2xl bg-emerald-800">
          <Text className="text-white text-xs font-bold">
            ✨ {scrappedWordToast}
          </Text>
        </View>
      )}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
      >
        {/* Cultural Passport Stamp Book (Slowly-inspired) */}
        <View className="mb-4 p-4 rounded-3xl bg-white border-2 border-amber-300">
          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-sm font-black text-stone-900">
              🛂 나의 세계 문화 여권 (Cultural Passport)
            </Text>
            <View className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300">
              <Text className="text-[11px] font-black text-amber-900">
                {unlockedPassportCount} / {passportStamps.length} 스탬프 해금
              </Text>
            </View>
          </View>
          <Text className="text-[11px] text-stone-500 mb-3">
            각 도시의 표현을 단어장에 수집할수록 스탬프가 찍혀요! 스탬프를 탭해
            해당 도시 스냅을 바로 필터링하세요.
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {passportStamps.map((stamp) => {
              const active =
                searchQuery.trim().toLowerCase() === stamp.key.toLowerCase();
              return (
                <Pressable
                  key={stamp.key}
                  onPress={() => setSearchQuery(active ? "" : stamp.key)}
                  className={`mr-2.5 w-24 p-2.5 rounded-2xl items-center border-2 ${
                    active
                      ? "bg-stone-900 border-amber-400"
                      : stamp.isCollected
                      ? "bg-amber-50 border-amber-300"
                      : "bg-stone-50 border-stone-200 opacity-65"
                  }`}
                >
                  <Text className="text-2xl mb-1">{stamp.flag}</Text>
                  <Text
                    className={`text-xs font-black ${
                      active ? "text-amber-300" : "text-stone-900"
                    }`}
                  >
                    {stamp.label}
                  </Text>
                  <Text
                    className={`text-[10px] font-bold mt-0.5 ${
                      active
                        ? "text-stone-300"
                        : stamp.isCollected
                        ? "text-emerald-700"
                        : "text-stone-400"
                    }`}
                    numberOfLines={1}
                  >
                    {stamp.isCollected ? `✓ ${stamp.stampTitle}` : "🔒 미수집"}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Section 1: Continent / Cultural Region Grid */}
        <View className="flex-row items-center justify-between mb-2.5">
          <Text className="text-sm font-extrabold text-stone-900">
            🗺️ 대륙·문화권 그리드
          </Text>
          {selectedRegion !== "all" && (
            <Pressable onPress={() => setSelectedRegion("all")}>
              <Text className="text-xs font-bold text-amber-700">
                전체 문화권 보기
              </Text>
            </Pressable>
          )}
        </View>

        <View className="flex-row flex-wrap justify-between">
          {CULTURAL_REGIONS.map((region) => {
            const active = selectedRegion === region.code;
            return (
              <Pressable
                key={region.code}
                onPress={() =>
                  setSelectedRegion(active ? "all" : region.code)
                }
                className={`w-[48.5%] p-3.5 rounded-2xl border mb-3 ${
                  active
                    ? "bg-stone-900 border-stone-900"
                    : `${region.accent}`
                }`}
              >
                <Text className="text-2xl mb-1">{region.emoji}</Text>
                <Text
                  className={`text-xs font-extrabold ${
                    active ? "text-white" : "text-stone-900"
                  }`}
                >
                  {region.name}
                </Text>
                <Text
                  className={`text-[11px] mt-0.5 ${
                    active ? "text-stone-300" : "text-stone-500"
                  }`}
                >
                  {region.cities}
                </Text>
                <View
                  className={`mt-2 px-2 py-1 rounded-lg ${
                    active ? "bg-amber-400" : "bg-white/80"
                  }`}
                >
                  <Text className="text-[10px] font-bold text-stone-900">
                    {region.badge}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Section 2: Untranslatable Moments Collection */}
        <View className="mt-3 mb-4 p-4 rounded-3xl bg-stone-900">
          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-amber-300 text-xs font-extrabold uppercase">
              Curated & Live Golden Archive
            </Text>
            <Text className="text-stone-400 text-[11px]">
              🌟 {untranslatableArchive.length}개 표현
            </Text>
          </View>
          <Text className="text-white text-base font-extrabold mb-1">
            ✨ 번역 불가능한 고유어 (Untranslatable Moments)
          </Text>
          <Text className="text-stone-300 text-xs mb-3">
            원어민 발음을 바로 듣고 단어장에 수집하거나 상세 문화 카드를 열어보세요
          </Text>

          {untranslatableArchive.map((item) => {
            const isSpeaking = speakingWord === item.postId + item.word;
            return (
              <View
                key={`${item.postId}-${item.word}`}
                className="mb-2.5 p-3.5 rounded-2xl bg-stone-800 border border-stone-700"
              >
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-amber-300 text-sm font-black flex-1 mr-2">
                    {item.word}
                  </Text>
                  <Text className="text-stone-400 text-[11px]">
                    {item.lang} · 📍 {item.city}
                  </Text>
                </View>
                <Text className="text-white text-xs leading-5 mb-2">
                  {item.nuance}
                </Text>
                <Text
                  className="text-stone-400 text-[11px] mb-2.5"
                  numberOfLines={2}
                >
                  “{item.sentence}”
                </Text>
                <View className="flex-row flex-wrap items-center justify-between pt-2 border-t border-stone-700">
                  <View className="flex-row items-center">
                    <Pressable
                      onPress={() =>
                        handlePlayWordAudio(
                          item.postId + item.word,
                          item.sentence,
                          item.langCode,
                          item.post?.audio_url
                        )
                      }
                      className={`mr-2 px-2.5 py-1.5 rounded-xl border ${
                        isSpeaking
                          ? "bg-amber-400 border-amber-300"
                          : "bg-stone-700 border-stone-600"
                      }`}
                    >
                      <Text
                        className={`text-[11px] font-bold ${
                          isSpeaking ? "text-stone-950" : "text-white"
                        }`}
                      >
                        {isSpeaking ? "🔊 재생 중..." : "🔊 발음 듣기"}
                      </Text>
                    </Pressable>

                    {item.post && (
                      <Pressable
                        onPress={() => setDetailPost(item.post)}
                        className="mr-2 px-2.5 py-1.5 rounded-xl bg-stone-700 border border-stone-600"
                      >
                        <Text className="text-stone-200 text-[11px] font-bold">
                          📖 카드 보기
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  <Pressable
                    onPress={() =>
                      scrapMutation.mutate({
                        post_id: item.postId,
                        saved_word: item.word,
                        saved_sentence: item.sentence,
                        contextual_meaning: item.nuance,
                      })
                    }
                    className="bg-amber-400 px-3 py-1.5 rounded-xl"
                  >
                    <Text className="text-stone-950 text-[11px] font-extrabold">
                      + 단어장 수집
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>

        {/* Section 3: Real-time City Life Snaps */}
        <View className="flex-row items-center justify-between mb-2.5">
          <Text className="text-sm font-extrabold text-stone-900">
            📸 도시별 실시간 라이프 스냅 ({filteredSnaps.length})
          </Text>
          <Text className="text-[11px] text-stone-500">
            카드를 탭해 상세 학습하기
          </Text>
        </View>

        {isLoading ? (
          <ActivityIndicator size="small" color="#D97706" />
        ) : filteredSnaps.length === 0 ? (
          <View className="p-6 rounded-2xl bg-white border border-stone-200 items-center">
            <Text className="text-xs font-bold text-stone-600">
              검색 조건에 맞는 스냅이 없어요.
            </Text>
          </View>
        ) : (
          <View className="flex-row flex-wrap justify-between">
            {filteredSnaps.map((snap) => (
              <Pressable
                key={snap.id}
                onPress={() => setDetailPost(snap)}
                className="w-[48.5%] mb-3 rounded-2xl overflow-hidden bg-white border border-stone-200 active:opacity-80"
              >
                <Image
                  source={{ uri: snap.image_url }}
                  className="w-full h-32 bg-stone-200"
                  resizeMode="cover"
                />
                <View className="p-2.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[11px] font-bold text-amber-800">
                      📍 {snap.city_name}
                    </Text>
                    {snap.is_golden_card && (
                      <Text className="text-[10px]">🌟</Text>
                    )}
                  </View>
                  <Text
                    className="text-xs font-extrabold text-stone-900 mt-1"
                    numberOfLines={1}
                  >
                    {snap.key_word}
                  </Text>
                  <Text
                    className="text-[11px] text-stone-500 mt-0.5"
                    numberOfLines={2}
                  >
                    {snap.caption}
                  </Text>
                  <Text className="text-[10px] font-bold text-amber-700 mt-1.5">
                    탭하여 발음 · 번역 보기 →
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Interactive Snap Detail Modal */}
      <Modal
        visible={detailPost !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailPost(null)}
      >
        <View className="flex-1 bg-black/60 justify-end">
          <View className="bg-[#FAF7F2] rounded-t-3xl max-h-[90%]">
            <View className="flex-row items-center justify-between px-5 py-4 bg-white rounded-t-3xl border-b border-stone-200">
              <Text className="text-sm font-black text-stone-900">
                🌍 라이프 스냅 상세 보기 · {detailPost?.city_name}
              </Text>
              <Pressable
                onPress={() => setDetailPost(null)}
                className="px-3 py-1 rounded-full bg-stone-100"
              >
                <Text className="text-xs font-bold text-stone-700">닫기 ✕</Text>
              </Pressable>
            </View>
            <ScrollView className="p-4">
              {detailPost && (
                <PhotoCard
                  post={detailPost}
                  onScrapWord={(word, sentence, post) => {
                    scrapMutation.mutate({
                      post_id: post.id,
                      saved_word: word,
                      saved_sentence: sentence,
                      contextual_meaning:
                        post.cultural_tip ||
                        `${post.city_name} 탐색에서 수집한 표현`,
                    });
                  }}
                />
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
