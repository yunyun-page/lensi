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
import { createBookmarkScrap, fetchPostsFeed } from "../../lib/api";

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

const UNTRANSLATABLE_COLLECTION = [
  {
    word: "시원하다 (Siwon-hada)",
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
  const [scrappedWordToast, setScrappedWordToast] = useState<string | null>(
    null
  );

  const { data, isLoading } = useQuery({
    queryKey: ["exploreSnaps", selectedRegion],
    queryFn: () =>
      fetchPostsFeed({
        region: selectedRegion,
        mode: "smart_mix",
      }),
  });

  const scrapMutation = useMutation({
    mutationFn: createBookmarkScrap,
    onSuccess: (_, variables) => {
      setScrappedWordToast(`"${variables.saved_word}" 단어가 스터디에 추가되었어요!`);
      queryClient.invalidateQueries({ queryKey: ["studyQuiz"] });
      setTimeout(() => setScrappedWordToast(null), 3000);
    },
  });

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
              Curated Collection
            </Text>
            <Text className="text-stone-400 text-[11px]">
              🌟 Golden Archive
            </Text>
          </View>
          <Text className="text-white text-base font-extrabold mb-1">
            ✨ 번역 불가능한 고유어 (Untranslatable Moments)
          </Text>
          <Text className="text-stone-300 text-xs mb-3">
            사전 한 줄로는 옮길 수 없는 그 나라만의 삶의 결을 담은 어휘 컬렉션
          </Text>

          {UNTRANSLATABLE_COLLECTION.map((item) => (
            <View
              key={item.word}
              className="mb-2.5 p-3.5 rounded-2xl bg-stone-800 border border-stone-700"
            >
              <View className="flex-row items-center justify-between mb-1">
                <Text className="text-amber-300 text-sm font-black">
                  {item.word}
                </Text>
                <Text className="text-stone-400 text-[11px]">
                  {item.lang} · 📍 {item.city}
                </Text>
              </View>
              <Text className="text-white text-xs leading-5 mb-2">
                {item.nuance}
              </Text>
              <View className="flex-row items-center justify-between pt-2 border-t border-stone-700">
                <Text
                  className="text-stone-400 text-[11px] flex-1 mr-2"
                  numberOfLines={1}
                >
                  “{item.sentence}”
                </Text>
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
          ))}
        </View>

        {/* Section 3: Real-time City Life Snaps */}
        <Text className="text-sm font-extrabold text-stone-900 mb-2.5">
          📸 도시별 실시간 라이프 스냅
        </Text>

        {isLoading ? (
          <ActivityIndicator size="small" color="#D97706" />
        ) : (
          <View className="flex-row flex-wrap justify-between">
            {data?.posts.map((snap) => (
              <View
                key={snap.id}
                className="w-[48.5%] mb-3 rounded-2xl overflow-hidden bg-white border border-stone-200"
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
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
