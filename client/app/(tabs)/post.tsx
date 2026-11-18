import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  TextInput,
  ActivityIndicator,
  Modal,
  Platform,
  Switch,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import {
  CardVisibility,
  TagItem,
  analyzeImageTags,
  claimFreeProByActivity,
  fetchHierarchicalTags,
  fetchMvpProfile,
  publishEphemeralCard,
  upgradeToPaidPro,
  useActiveUserId,
} from "../../lib/lensiMvpApi";
import { compressAndUploadFeedImage } from "../../lib/supabase";

const CURATED_PHOTOS = [
  {
    id: "coffee",
    label: "홈카페 · 브루잉",
    url: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "오후 작업 전 핸드드립 내리며 잠시 숨 고르기 ☕",
  },
  {
    id: "running",
    label: "한강 러닝",
    url: "https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "퇴근 후 한강 5km 페이스 러닝 완주!",
  },
  {
    id: "desk",
    label: "데스크셋업 · 코딩",
    url: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "사이드프로젝트 배포 준비하며 데스크 조명 세팅 💻",
  },
  {
    id: "cat",
    label: "고양이 · 일상",
    url: "https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "햇살 드는 오후 창가에서 낮잠 자는 치즈냥이 🐾",
  },
  {
    id: "sky",
    label: "노을 · 여행",
    url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "바다 위로 번지는 분홍빛 노을 보며 산책 중 🌅",
  },
  {
    id: "book",
    label: "독서 · 기록",
    url: "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=1080&auto=format&fit=crop&q=80",
    sampleCaption: "비 오는 날 따뜻한 차 곁들여 에세이 읽기 📖",
  },
];

const TTL_OPTIONS = [
  { hours: 6, label: "6시간", proOnly: false },
  { hours: 12, label: "12시간", proOnly: false },
  { hours: 24, label: "24시간", proOnly: false },
  { hours: 48, label: "48시간", proOnly: true },
  { hours: 72, label: "72시간", proOnly: true },
  { hours: 168, label: "168시간 (7일)", proOnly: true },
];

const VISIBILITY_OPTIONS: {
  key: CardVisibility;
  label: string;
  desc: string;
  proOnly: boolean;
}[] = [
  {
    key: "public",
    label: "전체 공개",
    desc: "모든 큐레이션 피드 노출",
    proOnly: false,
  },
  {
    key: "private",
    label: "나만 보기",
    desc: "내 아카이브에만 비밀 기록",
    proOnly: false,
  },
  {
    key: "group",
    label: "내 태그 그룹만",
    desc: "동일 관심 그룹 유저만 열람",
    proOnly: true,
  },
  {
    key: "connections",
    label: "연결된 사람만",
    desc: "상호 매칭된 친구에게만 노출",
    proOnly: true,
  },
];

export default function UploadCardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeUserId = useActiveUserId();

  const { data: profile } = useQuery({
    queryKey: ["mvpProfile", activeUserId],
    queryFn: () => fetchMvpProfile(activeUserId),
  });

  const { data: allTags = [] } = useQuery({
    queryKey: ["hierarchicalTags"],
    queryFn: fetchHierarchicalTags,
  });

  const isPro = profile?.plan === "pro";

  const [selectedImageUri, setSelectedImageUri] = useState<string>(
    CURATED_PHOTOS[0].url
  );
  const [uploadedPublicUrl, setUploadedPublicUrl] = useState<string>(
    CURATED_PHOTOS[0].url
  );
  const [caption, setCaption] = useState<string>(CURATED_PHOTOS[0].sampleCaption);
  const [selectedTags, setSelectedTags] = useState<string[]>(["홈카페", "카페투어"]);
  const [aiSuggestedTags, setAiSuggestedTags] = useState<string[]>([
    "홈카페",
    "카페투어",
  ]);
  const [isSafeImage, setIsSafeImage] = useState<boolean>(true);
  const [compressionStatus, setCompressionStatus] = useState<string>(
    "1080px · JPEG 0.7 클라이언트 다운사이징 대기"
  );
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);

  const [ttlHours, setTtlHours] = useState<number>(24);
  const [visibility, setVisibility] = useState<CardVisibility>("public");
  const [keepInArchive, setKeepInArchive] = useState<boolean>(true);
  const [paywallVisible, setPaywallVisible] = useState<boolean>(false);
  const [resultBanner, setResultBanner] = useState<string | null>(null);

  // Sync defaults from profile.preferences once loaded
  useEffect(() => {
    if (!profile) return;
    const prefTtl = profile.preferences.default_ttl_hours ?? 24;
    const prefVis = profile.preferences.default_visibility ?? "public";
    setTtlHours(profile.plan === "free" ? Math.min(prefTtl, 24) : prefTtl);
    setVisibility(
      profile.plan === "free" && prefVis !== "private" ? "public" : prefVis
    );
  }, [profile?.id, profile?.plan]);

  const tagsByGroup = useMemo(() => {
    const map = new Map<string, TagItem[]>();
    allTags.forEach((tag) => {
      const list = map.get(tag.parent_group) || [];
      list.push(tag);
      map.set(tag.parent_group, list);
    });
    return Array.from(map.entries());
  }, [allTags]);

  const runImagePrepAndAI = async (rawUri: string, nextCaption: string) => {
    setSelectedImageUri(rawUri);
    setIsAnalyzing(true);
    setCompressionStatus("1080px · JPEG 0.7 압축 및 Storage 업로드 중...");

    try {
      const prep = await compressAndUploadFeedImage(rawUri, activeUserId);
      setUploadedPublicUrl(prep.publicUrl);
      setCompressionStatus(
        prep.uploadedToBucket
          ? "1080px · JPEG 0.7 압축 -> feed-images 바이너리 업로드 완료"
          : prep.compressed
          ? "1080px · JPEG 0.7 기기 내 다운사이징 완료"
          : "이미지 URL 준비 완료 (업로드 시 1080px JPEG 규격 적용)"
      );

      if (profile?.preferences?.auto_tag !== false) {
        const ai = await analyzeImageTags(prep.publicUrl, nextCaption);
        setIsSafeImage(ai.is_safe);
        setAiSuggestedTags(ai.suggested_tags);
        if (ai.suggested_tags.length > 0) {
          setSelectedTags(ai.suggested_tags.slice(0, 3));
        }
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Native Web File Picker (binary file -> ImageManipulator -> Storage feed-images)
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenWebFilePicker = () => {
    if (Platform.OS !== "web") {
      runImagePrepAndAI(selectedImageUri, caption);
      return;
    }
    fileInputRef.current?.click();
  };

  const handleWebFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    runImagePrepAndAI(objectUrl, caption);
  };

  const toggleTag = (tagName: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedTags((prev) => {
      if (prev.includes(tagName)) {
        return prev.length > 1 ? prev.filter((t) => t !== tagName) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), tagName];
      }
      return [...prev, tagName];
    });
  };

  const publishMutation = useMutation({
    mutationFn: () =>
      publishEphemeralCard({
        userId: activeUserId,
        imageUrl: uploadedPublicUrl || selectedImageUri,
        caption,
        tagNames: selectedTags,
        visibility,
        ttlHours,
        keepInArchive,
      }),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      queryClient.invalidateQueries({ queryKey: ["mvpProfile", activeUserId] });
      queryClient.invalidateQueries({ queryKey: ["myArchive", activeUserId] });
      queryClient.invalidateQueries({ queryKey: ["dailyCuration"] });

      setResultBanner(
        res.auto_promoted_pro
          ? `카드 발행 완료(${res.ttl_hours}시간 후 자동 삭제) + 활동 포인트 300 pt 달성으로 Pro 무료 해금!`
          : `카드 발행 완료(${res.ttl_hours}시간 후 자동 삭제)! 활동 포인트 +${res.points_added} pt 적립 & 태그 선호 +3점 반영`
      );
    },
  });

  const handleSelectTtl = (hours: number, proOnly: boolean) => {
    if (proOnly && !isPro) {
      setPaywallVisible(true);
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setTtlHours(hours);
  };

  const handleSelectVisibility = (vis: CardVisibility, proOnly: boolean) => {
    if (proOnly && !isPro) {
      setPaywallVisible(true);
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setVisibility(vis);
  };

  return (
    <View className="flex-1 bg-[#F6F4EF]">
      {/* Hidden HTML file input for zero-dependency web local photo selection */}
      {Platform.OS === "web" && (
        <input
          ref={fileInputRef as any}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          style={{ display: "none" }}
          onChange={handleWebFileSelected as any}
        />
      )}

      {/* Header */}
      <View className="bg-white border-b border-[#E6E3DC]">
        <View className="w-full max-w-[680px] self-center pt-10 pb-3.5 px-4 flex-row items-center justify-between">
          <View>
            <Text className="text-[22px] font-black text-[#161514] tracking-tight">
              + 휘발성 일상 올리기
            </Text>
            <Text className="text-xs font-semibold text-[#6E6A63] mt-0.5">
              이미지 필수 · N시간 후 자동 삭제 · 업로드 시 +10 pt 적립
            </Text>
          </View>
          <View className="px-3 py-1.5 rounded-full bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center">
            <Feather name="zap" size={12} color="#C25E00" />
            <Text className="text-xs font-extrabold text-[#C25E00] ml-1">
              {profile?.activity_points ?? 245} pt
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View className="w-full max-w-[680px] self-center px-4 pt-5">
          {/* Publish Confirmation Banner */}
          {resultBanner && (
            <View className="mb-4 p-4 rounded-2xl bg-[#E6F4EF] border border-[#155E4B]">
              <Text className="text-[14px] font-extrabold text-[#155E4B]">
                {resultBanner}
              </Text>
              <View className="flex-row gap-2 mt-3">
                <Pressable
                  onPress={() => {
                    setResultBanner(null);
                    router.push("/(tabs)/profile");
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#155E4B] items-center justify-center"
                >
                  <Text className="text-white text-xs font-bold">
                    내 보관함에서 확인하기
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setResultBanner(null);
                    router.push("/(tabs)");
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-white border border-[#155E4B] items-center justify-center"
                >
                  <Text className="text-[#155E4B] text-xs font-bold">
                    오늘 큐레이션 보기
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Step 1: Image Required + Client 1080px JPEG 0.7 Downsizing */}
          <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
            <View className="flex-row items-center justify-between mb-3 flex-wrap gap-2">
              <View className="flex-row items-center">
                <Feather name="image" size={16} color="#C25E00" />
                <Text className="text-[16px] font-extrabold text-[#161514] ml-2">
                  1. 사진 선택 (필수 · 1080px JPEG 0.7 압축)
                </Text>
              </View>
              <Pressable
                onPress={handleOpenWebFilePicker}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#161514] flex-row items-center justify-center"
              >
                <Feather name="upload" size={13} color="#F5C26B" />
                <Text className="text-white text-xs font-bold ml-1.5">
                  내 기기 사진 선택
                </Text>
              </Pressable>
            </View>

            {/* Active Image Preview */}
            <View className="relative w-full h-[260px] rounded-2xl overflow-hidden bg-[#161514] mb-3">
              <Image
                source={{ uri: selectedImageUri }}
                className="w-full h-full"
                resizeMode="cover"
              />
              <View className="absolute top-3 left-3 px-3 py-1.5 rounded-full bg-black/70 flex-row items-center">
                <Feather
                  name={isSafeImage ? "shield" : "alert-triangle"}
                  size={12}
                  color={isSafeImage ? "#86EFAC" : "#FCA5A5"}
                />
                <Text className="text-xs font-bold text-white ml-1.5">
                  {isSafeImage ? "AI 안전 검사 통과" : "부적절 콘텐츠 감지"}
                </Text>
              </View>
              {isAnalyzing && (
                <View className="absolute inset-0 bg-black/45 items-center justify-center">
                  <ActivityIndicator size="large" color="#F5C26B" />
                  <Text className="text-white text-xs font-bold mt-2">
                    1080px 압축 & AI 태그 분석 중...
                  </Text>
                </View>
              )}
            </View>

            {/* Downsizing Telemetry Pill */}
            <View className="p-2.5 rounded-xl bg-[#FAF8F4] border border-[#E6E3DC] mb-3 flex-row items-center">
              <Feather name="check-circle" size={13} color="#155E4B" />
              <Text className="text-xs font-semibold text-[#155E4B] ml-2 flex-1">
                {compressionStatus}
              </Text>
            </View>

            {/* Curated Sample Photos Strip */}
            <Text className="text-xs font-bold text-[#6E6A63] mb-2">
              샘플 일상 사진으로 바로 테스트하기:
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {CURATED_PHOTOS.map((item) => {
                const selected = selectedImageUri === item.url;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      setCaption(item.sampleCaption);
                      runImagePrepAndAI(item.url, item.sampleCaption);
                    }}
                    className={`mr-2.5 w-24 rounded-xl overflow-hidden border-2 ${
                      selected ? "border-[#C25E00]" : "border-[#E6E3DC]"
                    }`}
                  >
                    <Image
                      source={{ uri: item.url }}
                      className="w-full h-16"
                      resizeMode="cover"
                    />
                    <View className="p-1.5 bg-white">
                      <Text
                        numberOfLines={1}
                        className="text-xs font-bold text-[#161514] text-center"
                      >
                        {item.label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Step 2: Caption + AI Tag Trigger */}
          <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-[16px] font-extrabold text-[#161514]">
                2. 오늘의 한 줄 메모
              </Text>
              <Pressable
                onPress={() => runImagePrepAndAI(selectedImageUri, caption)}
                className="min-h-[38px] px-3 rounded-xl bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center"
              >
                <Feather name="cpu" size={13} color="#C25E00" />
                <Text className="text-xs font-extrabold text-[#C25E00] ml-1.5">
                  AI 태그 재추천
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              multiline
              placeholder="지금 이 순간의 감정을 가볍게 남겨보세요..."
              placeholderTextColor="#8C877E"
              className="min-h-[76px] p-3.5 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] text-[15px] text-[#161514] leading-6"
            />
          </View>

          {/* Step 3: AI Recommended + Hierarchical Tags (1~3) */}
          <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC] mb-4">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-[16px] font-extrabold text-[#161514]">
                3. 계층형 태그 선택 (1~3개 · 태그당 +3점)
              </Text>
              <Text className="text-xs font-bold text-[#C25E00]">
                {selectedTags.length}/3 선택됨
              </Text>
            </View>
            <Text className="text-xs text-[#6E6A63] mb-3 mwg-pretty">
              AI 추천 태그: {aiSuggestedTags.map((t) => `#${t}`).join(", ")} (계층형 공식 태그 내에서만 선택)
            </Text>

            {tagsByGroup.map(([groupName, groupTags]) => (
              <View key={groupName} className="mb-3">
                <Text className="text-xs font-extrabold text-[#6E6A63] mb-1.5">
                  {groupName}
                </Text>
                <View className="flex-row flex-wrap">
                  {groupTags.map((tag) => {
                    const isSelected = selectedTags.includes(tag.name);
                    const isAiPick = aiSuggestedTags.includes(tag.name);
                    return (
                      <Pressable
                        key={tag.id}
                        onPress={() => toggleTag(tag.name)}
                        className={`min-h-[40px] mr-2 mb-2 px-3 rounded-full border flex-row items-center justify-center ${
                          isSelected
                            ? "bg-[#161514] border-[#161514]"
                            : isAiPick
                            ? "bg-[#FFF6EC] border-[#C25E00]"
                            : "bg-[#FAF8F4] border-[#E6E3DC]"
                        }`}
                      >
                        {isAiPick && (
                          <Feather
                            name="star"
                            size={11}
                            color={isSelected ? "#F5C26B" : "#C25E00"}
                          />
                        )}
                        <Text
                          className={`text-xs font-bold ${
                            isAiPick ? "ml-1" : ""
                          } ${isSelected ? "text-white" : "text-[#161514]"}`}
                        >
                          #{tag.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>

          {/* Step 4: Ephemeral TTL, Visibility & Keep in Archive */}
          <View className="p-4 rounded-[24px] bg-white border border-[#E6E3DC] mb-5">
            <Text className="text-[16px] font-extrabold text-[#161514] mb-2">
              4. 삭제 시간(N시간) · 공개 범위 · 보관함
            </Text>

            <Text className="text-xs font-bold text-[#6E6A63] mt-1 mb-2">
              타인 피드 자동 삭제 시간 (Free: 6~24시간 · Pro: 48시간 이상)
            </Text>
            <View className="flex-row flex-wrap mb-4">
              {TTL_OPTIONS.map((opt) => {
                const selected = ttlHours === opt.hours;
                const locked = opt.proOnly && !isPro;
                return (
                  <Pressable
                    key={opt.hours}
                    onPress={() => handleSelectTtl(opt.hours, opt.proOnly)}
                    className={`min-h-[44px] mr-2 mb-2 px-3.5 rounded-xl border flex-row items-center justify-center ${
                      selected
                        ? "bg-[#161514] border-[#161514]"
                        : locked
                        ? "bg-[#F6F4EF] border-[#E6E3DC] opacity-75"
                        : "bg-white border-[#E6E3DC]"
                    }`}
                  >
                    {locked && (
                      <Feather name="lock" size={12} color="#C25E00" />
                    )}
                    <Text
                      className={`text-xs font-bold ${locked ? "ml-1" : ""} ${
                        selected ? "text-white" : "text-[#161514]"
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text className="text-xs font-bold text-[#6E6A63] mb-2">
              공개 범위 (Free: 전체·나만 보기 · Pro: 태그 그룹·연결 친구)
            </Text>
            <View className="gap-2 mb-4">
              {VISIBILITY_OPTIONS.map((opt) => {
                const selected = visibility === opt.key;
                const locked = opt.proOnly && !isPro;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectVisibility(opt.key, opt.proOnly)}
                    className={`min-h-[50px] px-4 py-2.5 rounded-2xl border flex-row items-center justify-between ${
                      selected
                        ? "bg-[#161514] border-[#161514]"
                        : "bg-[#FAF8F4] border-[#E6E3DC]"
                    }`}
                  >
                    <View className="flex-1 mr-2">
                      <View className="flex-row items-center">
                        <Text
                          className={`text-[14px] font-bold ${
                            selected ? "text-white" : "text-[#161514]"
                          }`}
                        >
                          {opt.label}
                        </Text>
                        {locked && (
                          <View className="ml-2 px-2 py-0.5 rounded bg-[#FFF6EC] border border-[#F2D5B3] flex-row items-center">
                            <Feather name="lock" size={10} color="#C25E00" />
                            <Text className="text-xs font-bold text-[#C25E00] ml-1">
                              Pro / 300 pt 무료 해금
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text
                        className={`text-xs mt-0.5 ${
                          selected ? "text-[#C8C3B8]" : "text-[#6E6A63]"
                        }`}
                      >
                        {opt.desc}
                      </Text>
                    </View>
                    {selected && (
                      <Feather name="check-circle" size={18} color="#F5C26B" />
                    )}
                  </Pressable>
                );
              })}
            </View>

            <View className="pt-3 border-t border-[#F1EFE9] flex-row items-center justify-between">
              <View className="flex-1 mr-3">
                <Text className="text-[14px] font-bold text-[#161514]">
                  만료 후 내 보관함(아카이브) 유지
                </Text>
                <Text className="text-xs text-[#6E6A63] mt-0.5">
                  {ttlHours}시간 후 타인 피드에서는 삭제되지만 내 기록에는 남습니다.
                </Text>
              </View>
              <Switch
                value={keepInArchive}
                onValueChange={setKeepInArchive}
                trackColor={{ false: "#D1CDC3", true: "#155E4B" }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* Publish Submit CTA */}
          <Pressable
            onPress={() => publishMutation.mutate()}
            disabled={publishMutation.isPending || !isSafeImage}
            className={`min-h-[56px] rounded-2xl flex-row items-center justify-center shadow-sm ${
              !isSafeImage
                ? "bg-[#A39E93]"
                : publishMutation.isPending
                ? "bg-[#2C2A27]"
                : "bg-[#161514]"
            }`}
          >
            {publishMutation.isPending ? (
              <ActivityIndicator size="small" color="#F5C26B" />
            ) : (
              <Feather name="send" size={17} color="#F5C26B" />
            )}
            <Text className="text-white text-[16px] font-extrabold ml-2">
              {publishMutation.isPending
                ? "카드 발행 & 포인트 적립 중..."
                : `${ttlHours}시간 휘발성 카드 발행하기 (+10 pt)`}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Lensi Pro Paywall & Free Activity-Point Unlock Modal */}
      <Modal
        visible={paywallVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPaywallVisible(false)}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-5">
          <View className="w-full max-w-[460px] rounded-[28px] bg-white p-6 border border-[#E6E3DC]">
            <View className="flex-row items-center justify-between mb-2">
              <View className="px-3 py-1 rounded-full bg-[#161514]">
                <Text className="text-xs font-extrabold text-[#F5C26B]">
                  LENSI PRO UNLOCK
                </Text>
              </View>
              <Pressable
                onPress={() => setPaywallVisible(false)}
                className="min-h-[40px] px-2 items-center justify-center"
              >
                <Feather name="x" size={18} color="#6E6A63" />
              </Pressable>
            </View>

            <Text className="text-[20px] font-black text-[#161514] mt-1">
              48시간+ 삭제 & 세분화 공개 범위는 Pro 전용입니다
            </Text>
            <Text className="text-[14px] text-[#6E6A63] mt-2 leading-6 mwg-pretty">
              결제 없이도 활동 포인트 300 pt를 모으면 30일간 Lensi Pro가 무료로 해금되며 피드·채팅·알림 광고가 100% 면제됩니다.
            </Text>

            <View className="p-3.5 rounded-2xl bg-[#FAF8F4] border border-[#E6E3DC] mt-4">
              <Text className="text-xs font-bold text-[#C25E00]">
                현재 내 활동 포인트: {profile?.activity_points ?? 245} / 300 pt
              </Text>
              <Text className="text-xs text-[#6E6A63] mt-1">
                Pro 혜택: 무제한 큐레이션 · 48h~168h TTL · 태그그룹/연결친구 공개 · 영구 아카이브 · 모든 광고 100% 면제 · 상단 과노출 부스트
              </Text>
            </View>

            <View className="gap-2.5 mt-5">
              <Pressable
                onPress={async () => {
                  const updated = await claimFreeProByActivity(activeUserId);
                  queryClient.setQueryData(
                    ["mvpProfile", activeUserId],
                    updated
                  );
                  setPaywallVisible(false);
                }}
                className="min-h-[50px] rounded-2xl bg-[#155E4B] items-center justify-center flex-row px-4"
              >
                <Feather name="zap" size={16} color="#FFFFFF" />
                <Text className="text-white text-[14px] font-extrabold ml-2">
                  활동 포인트 300 pt 무료 Pro 즉시 해금 체험
                </Text>
              </Pressable>

              <Pressable
                onPress={async () => {
                  const updated = await upgradeToPaidPro(activeUserId);
                  queryClient.setQueryData(
                    ["mvpProfile", activeUserId],
                    updated
                  );
                  setPaywallVisible(false);
                }}
                className="min-h-[48px] rounded-2xl bg-[#161514] items-center justify-center"
              >
                <Text className="text-[#F5C26B] text-[14px] font-bold">
                  Lensi Pro 구독 활성화 (모든 광고 면제)
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
