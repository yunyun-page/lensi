import { useSyncExternalStore } from "react";
import {
  supabase,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
} from "./supabase";

export type InteractionMode = "both" | "swipe" | "button";
export type CardVisibility = "public" | "group" | "connections" | "private";
export type FeedSortMode = "algorithm" | "recent";
export type EmojiKey = "heart" | "fire" | "sparkle" | "clap";

export interface LensiPreferences {
  interaction_mode: InteractionMode;
  default_visibility: CardVisibility;
  default_ttl_hours: number;
  daily_limit: number;
  feed_mode: FeedSortMode;
  auto_tag: boolean;
  ads: {
    feed_enabled: boolean;
    chat_enabled: boolean;
    push_enabled: boolean;
  };
}

export interface LensiProfile {
  id: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  streak_days: number;
  plan: "free" | "pro";
  pro_source: "none" | "paid" | "activity";
  plan_expires_at: string | null;
  activity_points: number;
  preferences: LensiPreferences;
  created_at: string;
}

export interface TagItem {
  id: number;
  parent_group: string;
  name: string;
}

export interface CurationCard {
  id: string;
  user_id: string;
  image_url: string;
  caption: string;
  visibility: CardVisibility;
  expires_at: string;
  hours_left: number;
  keep_in_archive: boolean;
  reactions_json: Record<EmojiKey, number>;
  created_at: string;
  author_nickname: string;
  author_avatar: string;
  author_plan: "free" | "pro";
  author_pro_source: "none" | "paid" | "activity";
  author_activity_points: number;
  author_streak_days: number;
  is_boosted_creator: boolean;
  match_score: number;
  tag_match_score: number;
  tags: TagItem[];
}

export interface SwipeResult {
  ok: boolean;
  points_added: number;
  activity_points: number;
  plan: "free" | "pro";
  pro_source: "none" | "paid" | "activity";
  auto_promoted_pro: boolean;
  matched: boolean;
  match_id: string | null;
  matched_nickname: string;
  matched_avatar: string;
}

export interface PublishCardResult {
  ok: boolean;
  card_id: string;
  ttl_hours: number;
  visibility: CardVisibility;
  points_added: number;
  activity_points: number;
  plan: "free" | "pro";
  pro_source: "none" | "paid" | "activity";
  auto_promoted_pro: boolean;
}

export interface MatchThread {
  id: string;
  partner_id: string;
  partner_nickname: string;
  partner_avatar: string;
  partner_plan: "free" | "pro";
  partner_activity_points: number;
  origin_card_id: string | null;
  origin_card_image: string | null;
  origin_card_caption: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface ArchiveCard {
  id: string;
  user_id: string;
  image_url: string;
  caption: string | null;
  visibility: CardVisibility;
  expires_at: string;
  keep_in_archive: boolean;
  reactions_json: Record<EmojiKey, number>;
  created_at: string;
  is_expired: boolean;
  hours_left: number;
  tags: TagItem[];
}

export interface TagScoreItem {
  tag_id: number;
  name: string;
  parent_group: string;
  score: number;
}

export const DEFAULT_USER_ID = "11111111-1111-4111-8111-111111111101";

let currentActiveUserId = DEFAULT_USER_ID;
const userListeners = new Set<() => void>();

export function getActiveUserId(): string {
  return currentActiveUserId;
}

export function setActiveUserId(nextId: string) {
  if (!nextId || nextId === currentActiveUserId) return;
  currentActiveUserId = nextId;
  userListeners.forEach((listener) => listener());
}

export function useActiveUserId(): string {
  return useSyncExternalStore(
    (cb) => {
      userListeners.add(cb);
      return () => {
        userListeners.delete(cb);
      };
    },
    () => currentActiveUserId,
    () => DEFAULT_USER_ID
  );
}

export const DEMO_USERS = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    nickname: "지훈 · 성수",
    badge: "Free (245 pt · Pro 임박)",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    nickname: "하윤 · 연남",
    badge: "Pro (활동 포인트 해금)",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    nickname: "민준 · 한남",
    badge: "Pro (유료 구독중)",
  },
];

export const PARENT_TAG_GROUPS = [
  "전체",
  "운동·루틴",
  "카페·일상",
  "기록·취미",
  "반려·자연",
  "작업·성장",
] as const;

export const DEFAULT_PREFERENCES: LensiPreferences = {
  interaction_mode: "both",
  default_visibility: "public",
  default_ttl_hours: 24,
  daily_limit: 10,
  feed_mode: "algorithm",
  auto_tag: true,
  ads: {
    feed_enabled: true,
    chat_enabled: true,
    push_enabled: false,
  },
};

/**
 * PRD 4.5: Determines whether an ad should be displayed in a given slot.
 * Pro tier (both paid and activity-earned) is 100% exempt from ads.
 */
export function shouldShowAd(
  profile: LensiProfile | null | undefined,
  slot: "feed_enabled" | "chat_enabled" | "push_enabled"
): boolean {
  if (!profile) return slot !== "push_enabled";
  if (profile.plan === "pro") return false;
  return profile.preferences?.ads?.[slot] ?? slot !== "push_enabled";
}

function normalizePreferences(
  raw?: Partial<LensiPreferences> | null
): LensiPreferences {
  return {
    interaction_mode: raw?.interaction_mode || "both",
    default_visibility: raw?.default_visibility || "public",
    default_ttl_hours: raw?.default_ttl_hours ?? 24,
    daily_limit: raw?.daily_limit ?? 10,
    feed_mode: raw?.feed_mode || "algorithm",
    auto_tag: raw?.auto_tag ?? true,
    ads: {
      feed_enabled: raw?.ads?.feed_enabled ?? true,
      chat_enabled: raw?.ads?.chat_enabled ?? true,
      push_enabled: raw?.ads?.push_enabled ?? false,
    },
  };
}

export async function fetchMvpProfile(
  userId: string = DEFAULT_USER_ID
): Promise<LensiProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error || !data) {
    throw error ?? new Error("프로필을 불러오지 못했습니다.");
  }

  return {
    ...data,
    preferences: normalizePreferences(data.preferences),
  } as LensiProfile;
}

export async function updateMvpProfile(
  userId: string,
  patch: Partial<
    Pick<
      LensiProfile,
      | "nickname"
      | "bio"
      | "plan"
      | "pro_source"
      | "plan_expires_at"
      | "activity_points"
      | "preferences"
    >
  >
): Promise<LensiProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw error ?? new Error("설정 업데이트에 실패했습니다.");
  }

  return {
    ...data,
    preferences: normalizePreferences(data.preferences),
  } as LensiProfile;
}

export async function claimFreeProByActivity(
  userId: string = DEFAULT_USER_ID
): Promise<LensiProfile> {
  const current = await fetchMvpProfile(userId);
  const nextPoints = current.activity_points >= 300 ? current.activity_points - 300 : 15;
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  return updateMvpProfile(userId, {
    plan: "pro",
    pro_source: "activity",
    plan_expires_at: expiresAt,
    activity_points: nextPoints,
  });
}

export async function upgradeToPaidPro(
  userId: string = DEFAULT_USER_ID
): Promise<LensiProfile> {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  return updateMvpProfile(userId, {
    plan: "pro",
    pro_source: "paid",
    plan_expires_at: expiresAt,
  });
}

export async function switchToFreePlan(
  userId: string = DEFAULT_USER_ID
): Promise<LensiProfile> {
  const current = await fetchMvpProfile(userId);
  const adjustedPrefs: LensiPreferences = {
    ...current.preferences,
    daily_limit: Math.min(current.preferences.daily_limit, 10),
    default_ttl_hours: Math.min(current.preferences.default_ttl_hours, 24),
    default_visibility:
      current.preferences.default_visibility === "private" ? "private" : "public",
  };
  return updateMvpProfile(userId, {
    plan: "free",
    pro_source: "none",
    plan_expires_at: null,
    activity_points: Math.max(current.activity_points, 245),
    preferences: adjustedPrefs,
  });
}

export async function fetchHierarchicalTags(): Promise<TagItem[]> {
  const { data, error } = await supabase
    .from("tags")
    .select("id, parent_group, name")
    .order("id", { ascending: true });

  if (error || !data) {
    throw error ?? new Error("태그 목록을 불러오지 못했습니다.");
  }
  return data as TagItem[];
}

export async function fetchDailyCurationCards(
  userId: string = DEFAULT_USER_ID,
  groupFilter: string = "전체"
): Promise<CurationCard[]> {
  const { data, error } = await supabase.rpc("get_daily_curation", {
    p_user_id: userId,
    p_group_filter: groupFilter === "전체" ? null : groupFilter,
  });

  if (error) {
    throw error;
  }

  return Array.isArray(data) ? (data as CurationCard[]) : [];
}

export async function recordCardSwipeAction(
  userId: string,
  cardId: string,
  action: "like" | "pass",
  comment?: string
): Promise<SwipeResult> {
  const { data, error } = await supabase.rpc("record_swipe", {
    p_user_id: userId,
    p_card_id: cardId,
    p_action: action,
    p_comment: comment || null,
  });

  if (error || !data) {
    throw error ?? new Error("반응 기록에 실패했습니다.");
  }

  return data as SwipeResult;
}

export async function reactToCardEmoji(
  cardId: string,
  emoji: EmojiKey
): Promise<Record<EmojiKey, number>> {
  const { data, error } = await supabase.rpc("react_to_card", {
    p_card_id: cardId,
    p_emoji: emoji,
  });
  if (error || !data) {
    throw error ?? new Error("이모지 리액션 저장에 실패했습니다.");
  }
  return data as Record<EmojiKey, number>;
}

export async function reportAndBlockCard(
  reporterId: string,
  cardId: string,
  blockedUserId: string,
  reason: string
): Promise<void> {
  const { error } = await supabase.from("card_reports").insert({
    reporter_id: reporterId,
    card_id: cardId,
    blocked_user_id: blockedUserId,
    reason,
  });
  if (error) {
    throw error;
  }
}

export async function analyzeImageTags(
  imageUrl: string,
  caption: string
): Promise<{ is_safe: boolean; suggested_tags: string[] }> {
  if (isSupabaseConfigured) {
    try {
      const signal =
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(3000)
          : undefined;
      const res = await fetch(`${SUPABASE_URL}/functions/v1/analyze-image`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ image_url: imageUrl, caption }),
        ...(signal ? { signal } : {}),
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.suggested_tags) && json.suggested_tags.length > 0) {
          return {
            is_safe: json.is_safe !== false,
            suggested_tags: json.suggested_tags.slice(0, 3),
          };
        }
      }
    } catch {
      // Edge function unreachable/not deployed -> fall back to PostgreSQL RPC
    }
  }

  const { data, error } = await supabase.rpc("analyze_image_tags", {
    p_image_url: imageUrl,
    p_caption: caption,
  });

  if (error || !data) {
    return { is_safe: true, suggested_tags: ["카페투어", "사진"] };
  }

  return data as { is_safe: boolean; suggested_tags: string[] };
}

export async function publishEphemeralCard(params: {
  userId: string;
  imageUrl: string;
  caption: string;
  tagNames: string[];
  visibility: CardVisibility;
  ttlHours: number;
  keepInArchive: boolean;
}): Promise<PublishCardResult> {
  const { data, error } = await supabase.rpc("publish_card", {
    p_user_id: params.userId,
    p_image_url: params.imageUrl,
    p_caption: params.caption,
    p_tag_names: params.tagNames,
    p_visibility: params.visibility,
    p_ttl_hours: params.ttlHours,
    p_keep_in_archive: params.keepInArchive,
  });

  if (error || !data) {
    throw error ?? new Error("카드 발행에 실패했습니다.");
  }

  return data as PublishCardResult;
}

export async function resetDemoSwipes(
  userId: string = DEFAULT_USER_ID
): Promise<void> {
  const { error } = await supabase.from("swipes").delete().eq("user_id", userId);
  if (error) {
    throw error;
  }
}

export async function fetchMyArchiveAndScores(
  userId: string = DEFAULT_USER_ID
): Promise<{ cards: ArchiveCard[]; tagScores: TagScoreItem[] }> {
  const [{ data: cardsData, error: cardsErr }, { data: scoresData, error: scoresErr }] =
    await Promise.all([
      supabase
        .from("cards")
        .select(
          "id, user_id, image_url, caption, visibility, expires_at, keep_in_archive, reactions_json, created_at, card_tags(tags(id, parent_group, name))"
        )
        .eq("user_id", userId)
        .eq("keep_in_archive", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("user_tag_scores")
        .select("tag_id, score, tags(name, parent_group)")
        .eq("user_id", userId)
        .order("score", { ascending: false }),
    ]);

  if (cardsErr) throw cardsErr;
  if (scoresErr) throw scoresErr;

  const nowMs = Date.now();
  const cards: ArchiveCard[] = (cardsData || []).map((row: any) => {
    const expMs = new Date(row.expires_at).getTime();
    const diffHours = Math.max(0, Math.floor((expMs - nowMs) / 3600000));
    const tags: TagItem[] = (row.card_tags || [])
      .map((ct: any) => ct.tags)
      .filter(Boolean);
    return {
      id: row.id,
      user_id: row.user_id,
      image_url: row.image_url,
      caption: row.caption,
      visibility: row.visibility,
      expires_at: row.expires_at,
      keep_in_archive: row.keep_in_archive,
      reactions_json: row.reactions_json || {
        heart: 0,
        fire: 0,
        sparkle: 0,
        clap: 0,
      },
      created_at: row.created_at,
      is_expired: expMs <= nowMs,
      hours_left: diffHours,
      tags,
    };
  });

  const tagScores: TagScoreItem[] = (scoresData || [])
    .filter((row: any) => row.tags)
    .map((row: any) => ({
      tag_id: row.tag_id,
      name: row.tags.name,
      parent_group: row.tags.parent_group,
      score: Number(row.score),
    }));

  return { cards, tagScores };
}

export async function fetchUserMatches(
  userId: string = DEFAULT_USER_ID
): Promise<MatchThread[]> {
  const { data, error } = await supabase
    .from("matches")
    .select("*")
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) throw error;
  if (!data || data.length === 0) return [];

  const partnerIds = Array.from(
    new Set(
      data.map((m: any) => (m.user_a === userId ? m.user_b : m.user_a))
    )
  );
  const originCardIds = data
    .map((m: any) => m.origin_card_id)
    .filter((id: any): id is string => Boolean(id));

  const [{ data: profilesData }, { data: cardsData }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nickname, avatar_url, plan, activity_points")
      .in("id", partnerIds),
    originCardIds.length > 0
      ? supabase
          .from("cards")
          .select("id, image_url, caption")
          .in("id", originCardIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const profileMap = new Map(
    (profilesData || []).map((p: any) => [p.id, p])
  );
  const cardMap = new Map((cardsData || []).map((c: any) => [c.id, c]));

  return data.map((m: any) => {
    const partnerId = m.user_a === userId ? m.user_b : m.user_a;
    const partner = profileMap.get(partnerId) as any;
    const originCard = m.origin_card_id
      ? (cardMap.get(m.origin_card_id) as any)
      : null;

    return {
      id: m.id,
      partner_id: partnerId,
      partner_nickname: partner?.nickname || "Lensi 연결 친구",
      partner_avatar: partner?.avatar_url || "",
      partner_plan: partner?.plan || "free",
      partner_activity_points: partner?.activity_points || 0,
      origin_card_id: m.origin_card_id,
      origin_card_image: originCard?.image_url || null,
      origin_card_caption: originCard?.caption || null,
      created_at: m.created_at,
    };
  });
}

export async function fetchMatchMessages(
  matchId: string
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("match_id", matchId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data || []) as ChatMessage[];
}

export async function sendMatchChatMessage(
  matchId: string,
  senderId: string,
  content: string
): Promise<ChatMessage> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error("메시지를 입력해 주세요.");
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      match_id: matchId,
      sender_id: senderId,
      content: trimmed,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw error ?? new Error("메시지 전송에 실패했습니다.");
  }
  return data as ChatMessage;
}
