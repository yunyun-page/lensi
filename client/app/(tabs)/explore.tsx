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
import { Feather } from "@expo/vector-icons";
import {
  createBookmarkScrap,
  fetchBookmarks,
  fetchPostsFeed,
  playVoiceOrSpeak,
} from "../../lib/api";
import { FeedPost } from "../../lib/types";
import { PhotoCard } from "../../components/PhotoCard";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

const CULTURAL_REGIONS: {
  code: string;
  name: string;
  cities: string;
  badge: string;
  icon: FeatherIconName;
}[] = [
  {
    code: "east-asia",
    name: "동아시아",
    cities: "Seoul · Tokyo · Taipei",
    badge: "계절 감각어 & 거리 문화",
    icon: "sun",
  },
  {
    code: "mediterranean",
    name: "지중해",
    cities: "Madrid · Rome · Athens",
    badge: "식탁의 여운 & 소브레메사",
    icon: "coffee",
  },
  {
    code: "nordic",
    name: "북유럽",
    cities: "Stockholm · Oslo · Helsinki",
    badge: "피카(Fika) & 라곰 일상",
    icon: "wind",
  },
  {
    code: "latin-america",
    name: "라틴아메리카",
    cities: "Oaxaca · Rio · Buenos Aires",
    badge: "영혼을 안아주는 다정 어휘",
    icon: "heart",
  },
];

const LANGUAGE_FILTERS = [
  { code: "all", label: "전체 언어" },
  { code: "ko", label: "KO · 한국어" },
  { code: "ja", label: "JA · 일본어" },
  { code: "es", label: "ES · 스페인어" },
  { code: "sv", label: "SV · 스웨덴어" },
  { code: "pt", label: "PT · 포르투갈어" },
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
        `"${variables.saved_word}" 단어가 내 스터디 단어장에 추가되었어요.`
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
    { key: "Seoul", label: "Seoul", iso: "KR", stampTitle: "붕세권" },
    { key: "Tokyo", label: "Tokyo", iso: "JP", stampTitle: "木漏れ日" },
    { key: "Madrid", label: "Madrid", iso: "ES", stampTitle: "Sobremesa" },
    { key: "Stockholm", label: "Stockholm", iso: "SE", stampTitle: "Fika" },
    { key: "Oaxaca", label: "Oaxaca", iso: "MX", stampTitle: "Apapachar" },
    { key: "Rio", label: "Rio", iso: "BR", stampTitle: "Saudade" },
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
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Editorial Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-12 pb-3.5 px-4">
          <Text className="text-xs font-bold text-[#C25E00] uppercase tracking-widest mb-1">
            CULTURAL ATLAS
          </Text>
          <Text className="text-[22px] font-black text-[#161514] tracking-tight">
            문화권 & 고유어 탐색
          </Text>
          <Text className="text-[14px] text-[#6E6A63] mt-0.5">
            대륙별 실시간 라이프 스냅과 번역 불가능한 고유어를 수집하세요
          </Text>

          {/* Search Bar */}
          <View className="mt-3.5 min-h-[48px] flex-row items-center bg-[#FAF8F4] border border-[#E6E3DC] rounded-2xl px-4">
            <Feather name="search" size={16} color="#8C877E" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="도시(Madrid, Tokyo), 고유어, 문화 키워드 검색..."
              placeholderTextColor="#8C877E"
              className="flex-1 text-[15px] text-[#161514] ml-2.5 py-2"
            />
            {searchQuery.length > 0 && (
              <Pressable
                onPress={() => setSearchQuery("")}
                className="min-h-[44px] px-2 items-center justify-center"
              >
                <Feather name="x" size={16} color="#6E6A63" />
              </Pressable>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mt-3"
          >
            {LANGUAGE_FILTERS.map((lf) => {
              const active = selectedLang === lf.code;
              return (
                <Pressable
                  key={lf.code}
                  onPress={() => setSelectedLang(lf.code)}
                  className={`min-h-[44px] mr-2 px-4 rounded-full border items-center justify-center ${
                    active
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-white border-[#E6E3DC]"
                  }`}
                >
                  <Text
                    className={`text-[13px] font-bold ${
                      active ? "text-white" : "text-[#6E6A63]"
                    }`}
                  >
                    {lf.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {scrappedWordToast && (
        <View className="w-full max-w-[680px] self-center px-4 mt-3">
          <View className="px-4 py-3 rounded-2xl bg-[#155E4B] flex-row items-center">
            <Feather name="check-circle" size={16} color="#FFFFFF" />
            <Text className="text-white text-[13px] font-bold ml-2">
              {scrappedWordToast}
            </Text>
          </View>
        </View>
      )}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 42 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {/* Cultural Passport Stamp Book (Slowly Editorial Edition) */}
          <View className="mb-6 p-5 rounded-[24px] bg-[#161514]">
            <View className="flex-row items-center justify-between mb-1.5 flex-wrap gap-2">
              <View className="flex-row items-center">
                <Feather name="award" size={15} color="#F5C26B" />
                <Text className="text-xs font-bold text-[#F5C26B] uppercase tracking-widest ml-1.5">
                  CULTURAL PASSPORT
                </Text>
              </View>
              <View className="px-3 py-1 rounded-full bg-[#262422] border border-[#3B3834]">
                <Text className="text-xs font-bold text-[#F5C26B]">
                  {unlockedPassportCount} / {passportStamps.length} 스탬프 해금
                </Text>
              </View>
            </View>

            <Text className="text-white text-[18px] font-bold mt-1 tracking-tight">
              나의 세계 문화 여권
            </Text>
            <Text className="text-[#C8C3B8] text-[14px] mt-1 mb-4 leading-5">
              각 도시의 표현을 단어장에 수집하면 스탬프가 찍힙니다. 도시 카드를
              탭해 해당 도시 스냅만 필터링해보세요.
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {passportStamps.map((stamp) => {
                const active =
                  searchQuery.trim().toLowerCase() === stamp.key.toLowerCase();
                return (
                  <Pressable
                    key={stamp.key}
                    onPress={() => setSearchQuery(active ? "" : stamp.key)}
                    className={`mr-2.5 w-28 min-h-[104px] p-3.5 rounded-2xl justify-between border ${
                      active
                        ? "bg-[#F5C26B] border-[#F5C26B]"
                        : stamp.isCollected
                        ? "bg-[#242220] border-[#423D36]"
                        : "bg-[#1C1B19] border-[#2C2A27] opacity-60"
                    }`}
                  >
                    <View className="flex-row items-center justify-between">
                      <Text
                        className={`text-xs font-black tracking-widest ${
                          active ? "text-[#161514]" : "text-[#A39E93]"
                        }`}
                      >
                        {stamp.iso}
                      </Text>
                      <Feather
                        name={stamp.isCollected ? "check-circle" : "lock"}
                        size={14}
                        color={
                          active
                            ? "#161514"
                            : stamp.isCollected
                            ? "#86EFAC"
                            : "#6E6A63"
                        }
                      />
                    </View>

                    <View className="mt-2">
                      <Text
                        className={`text-[15px] font-bold ${
                          active ? "text-[#161514]" : "text-white"
                        }`}
                      >
                        {stamp.label}
                      </Text>
                      <Text
                        className={`text-xs font-semibold mt-0.5 ${
                          active
                            ? "text-[#161514]"
                            : stamp.isCollected
                            ? "text-[#F5C26B]"
                            : "text-[#8C877E]"
                        }`}
                        numberOfLines={1}
                      >
                        {stamp.isCollected ? stamp.stampTitle : "미수집"}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Continent / Cultural Region Grid */}
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-[17px] font-bold text-[#161514] tracking-tight">
              문화권별 큐레이션
            </Text>
            {selectedRegion !== "all" && (
              <Pressable
                onPress={() => setSelectedRegion("all")}
                className="min-h-[44px] px-3 justify-center"
              >
                <Text className="text-[13px] font-bold text-[#C25E00]">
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
                  className={`w-[48.5%] min-h-[124px] p-4 rounded-[20px] border mb-3 justify-between ${
                    active
                      ? "bg-[#161514] border-[#161514]"
                      : "bg-white border-[#E6E3DC]"
                  }`}
                >
                  <View className="flex-row items-center justify-between">
                    <View
                      className={`w-9 h-9 rounded-full items-center justify-center ${
                        active ? "bg-[#262422]" : "bg-[#FAF8F4]"
                      }`}
                    >
                      <Feather
                        name={region.icon}
                        size={16}
                        color={active ? "#F5C26B" : "#C25E00"}
                      />
                    </View>
                  </View>

                  <View className="mt-2.5">
                    <Text
                      className={`text-[15px] font-bold ${
                        active ? "text-white" : "text-[#161514]"
                      }`}
                    >
                      {region.name}
                    </Text>
                    <Text
                      className={`text-xs mt-0.5 ${
                        active ? "text-[#C8C3B8]" : "text-[#6E6A63]"
                      }`}
                      numberOfLines={1}
                    >
                      {region.cities}
                    </Text>
                    <Text
                      className={`text-xs font-semibold mt-2 ${
                        active ? "text-[#F5C26B]" : "text-[#8C877E]"
                      }`}
                      numberOfLines={1}
                    >
                      {region.badge}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Untranslatable Moments Collection */}
          <View className="mt-4 mb-6 p-5 rounded-[24px] bg-white border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-1.5 flex-wrap gap-2">
              <Text className="text-xs font-bold text-[#C25E00] uppercase tracking-widest">
                UNTRANSLATABLE ARCHIVE
              </Text>
              <Text className="text-xs font-bold text-[#6E6A63]">
                {untranslatableArchive.length}개 표현
              </Text>
            </View>
            <Text className="text-[18px] font-bold text-[#161514] mb-1">
              번역 불가능한 고유어 컬렉션
            </Text>
            <Text className="text-[14px] text-[#6E6A63] mb-4 leading-5">
              다른 언어로 직역할 수 없는 각 문화권의 고유한 감각어입니다.
            </Text>

            {untranslatableArchive.map((item) => {
              const isSpeaking = speakingWord === item.postId + item.word;
              return (
                <View
                  key={`${item.postId}-${item.word}`}
                  className="mb-3 p-4 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC]"
                >
                  <View className="flex-row items-center justify-between mb-1.5 flex-wrap gap-1">
                    <Text className="text-[#161514] text-[17px] font-black flex-1 mr-2">
                      {item.word}
                    </Text>
                    <Text className="text-[#6E6A63] text-xs font-semibold">
                      {item.lang} · {item.city}
                    </Text>
                  </View>
                  <Text className="text-[#2C2A27] text-[15px] leading-6 mb-2">
                    {item.nuance}
                  </Text>
                  <Text
                    className="text-[#6E6A63] text-[14px] leading-5 mb-3"
                    numberOfLines={2}
                  >
                    “{item.sentence}”
                  </Text>
                  <View className="flex-row flex-wrap items-center justify-between pt-3 border-t border-[#E6E3DC]">
                    <View className="flex-row items-center flex-wrap">
                      <Pressable
                        onPress={() =>
                          handlePlayWordAudio(
                            item.postId + item.word,
                            item.sentence,
                            item.langCode,
                            item.post?.audio_url
                          )
                        }
                        className={`min-h-[44px] mr-2 mb-1 px-3.5 rounded-xl border flex-row items-center justify-center ${
                          isSpeaking
                            ? "bg-[#161514] border-[#161514]"
                            : "bg-white border-[#E6E3DC]"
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
                          {isSpeaking ? "재생 중" : "발음 듣기"}
                        </Text>
                      </Pressable>

                      {item.post && (
                        <Pressable
                          onPress={() => setDetailPost(item.post)}
                          className="min-h-[44px] mr-2 mb-1 px-3.5 rounded-xl bg-white border border-[#E6E3DC] flex-row items-center justify-center"
                        >
                          <Feather name="book-open" size={14} color="#6E6A63" />
                          <Text className="text-[#161514] text-xs font-bold ml-1.5">
                            원본 카드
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
                      className="min-h-[44px] mb-1 bg-[#161514] px-4 rounded-xl flex-row items-center justify-center"
                    >
                      <Feather name="plus" size={14} color="#F5C26B" />
                      <Text className="text-white text-xs font-bold ml-1">
                        단어장 수집
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>

          {/* Real-time City Life Snaps */}
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-[17px] font-bold text-[#161514] tracking-tight">
              도시별 실시간 라이프 스냅 ({filteredSnaps.length})
            </Text>
            <Text className="text-xs font-medium text-[#6E6A63]">
              카드를 탭해 상세 학습
            </Text>
          </View>

          {isLoading ? (
            <ActivityIndicator size="small" color="#C25E00" />
          ) : filteredSnaps.length === 0 ? (
            <View className="p-8 rounded-[20px] bg-white border border-[#E6E3DC] items-center">
              <Text className="text-[15px] font-semibold text-[#6E6A63]">
                검색 조건에 맞는 스냅이 없습니다.
              </Text>
            </View>
          ) : (
            <View className="flex-row flex-wrap justify-between">
              {filteredSnaps.map((snap) => (
                <Pressable
                  key={snap.id}
                  onPress={() => setDetailPost(snap)}
                  className="w-[48.5%] mb-3.5 rounded-[20px] overflow-hidden bg-white border border-[#E6E3DC] active:opacity-85"
                >
                  <Image
                    source={{ uri: snap.image_url }}
                    className="w-full h-36 bg-[#EFECE4]"
                    resizeMode="cover"
                  />
                  <View className="p-3.5">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center flex-1 mr-1">
                        <Feather name="map-pin" size={12} color="#C25E00" />
                        <Text
                          className="text-xs font-bold text-[#C25E00] ml-1"
                          numberOfLines={1}
                        >
                          {snap.city_name}
                        </Text>
                      </View>
                      {snap.is_golden_card && (
                        <Feather name="award" size={13} color="#C25E00" />
                      )}
                    </View>
                    <Text
                      className="text-[16px] font-bold text-[#161514] mt-1.5"
                      numberOfLines={1}
                    >
                      {snap.key_word}
                    </Text>
                    <Text
                      className="text-[13px] text-[#6E6A63] mt-1 leading-5"
                      numberOfLines={2}
                    >
                      {snap.caption}
                    </Text>
                    <View className="flex-row items-center mt-2.5">
                      <Text className="text-xs font-bold text-[#161514]">
                        발음 · 번역 보기
                      </Text>
                      <Feather
                        name="arrow-right"
                        size={12}
                        color="#161514"
                        style={{ marginLeft: 4 }}
                      />
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Interactive Snap Detail Modal */}
      <Modal
        visible={detailPost !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailPost(null)}
      >
        <View className="flex-1 bg-black/60 justify-end sm:justify-center sm:items-center p-0 sm:p-4">
          <View className="bg-[#F6F4EF] w-full max-w-[680px] rounded-t-[28px] sm:rounded-[28px] max-h-[90%] overflow-hidden">
            <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-[#E6E3DC]">
              <View className="flex-row items-center flex-1 mr-2">
                <Feather name="map-pin" size={16} color="#C25E00" />
                <Text className="text-[15px] font-bold text-[#161514] ml-2">
                  라이프 스냅 · {detailPost?.city_name}
                </Text>
              </View>
              <Pressable
                onPress={() => setDetailPost(null)}
                className="min-h-[44px] px-3.5 rounded-full bg-[#F6F4EF] flex-row items-center justify-center"
              >
                <Feather name="x" size={16} color="#161514" />
                <Text className="text-xs font-bold text-[#161514] ml-1">
                  닫기
                </Text>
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
