import { Audio } from "expo-av";
import {
  BookmarksResponse,
  CompleteStudyResponse,
  ContextualTranslateResponse,
  CulturalCopilotResponse,
  FeedPost,
  GentlePolish,
  PostsFeedResponse,
  ProfileResponse,
  StudyQuizResponse,
  UpdateProfilePayload,
  UserProfile,
} from "./types";

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || "http://localhost:8080/api/v1";

export async function fetchPostsFeed(params: {
  language?: string;
  region?: string;
  anchor?: string;
  mode?: string;
}): Promise<PostsFeedResponse> {
  const qs = new URLSearchParams();
  if (params.language && params.language !== "all") {
    qs.set("language", params.language);
  }
  if (params.region && params.region !== "all") {
    qs.set("region", params.region);
  }
  if (params.anchor && params.anchor !== "all") {
    qs.set("anchor", params.anchor);
  }
  qs.set("mode", params.mode || "smart_mix");

  const res = await fetch(`${API_BASE_URL}/posts?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch posts: ${res.status}`);
  }
  return res.json();
}

export async function createLensiPost(payload: {
  key_word: string;
  caption: string;
  cultural_tip?: string;
  culture_tags: string[];
  image_url: string;
  audio_url?: string;
  daily_anchor: string;
  language_code: string;
  region_code: string;
  city_name: string;
}): Promise<{
  post: FeedPost;
  is_golden_card: boolean;
  completeness_score: number;
  message: string;
}> {
  const res = await fetch(`${API_BASE_URL}/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to create post: ${res.status}`);
  }
  return res.json();
}

export async function requestCulturalCopilot(payload: {
  key_word: string;
  caption: string;
  language_code: string;
}): Promise<CulturalCopilotResponse> {
  const res = await fetch(`${API_BASE_URL}/ai/cultural-copilot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Copilot request failed: ${res.status}`);
  }
  return res.json();
}

export async function requestContextualTranslate(payload: {
  post_id: string;
  key_word: string;
  caption: string;
  source_language: string;
  target_language: string;
}): Promise<ContextualTranslateResponse> {
  const res = await fetch(`${API_BASE_URL}/ai/contextual-translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Contextual translation failed: ${res.status}`);
  }
  return res.json();
}

export async function submitGentlePolish(
  postId: string,
  payload: {
    type: "polish" | "community_note" | "question_preset";
    suggested_expression: string;
    nuance_explanation: string;
  }
): Promise<{
  polish: GentlePolish;
  author_cultural_points: number;
  points_awarded: number;
}> {
  const res = await fetch(`${API_BASE_URL}/posts/${postId}/polishes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to submit polish: ${res.status}`);
  }
  return res.json();
}

export async function sendThanksStamp(postId: string): Promise<{
  post_id: string;
  thanks_stamp_count: number;
}> {
  const res = await fetch(`${API_BASE_URL}/posts/${postId}/thanks`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(`Failed to send thanks stamp: ${res.status}`);
  }
  return res.json();
}

export async function createBookmarkScrap(payload: {
  post_id: string;
  saved_word: string;
  saved_sentence: string;
  contextual_meaning?: string;
}): Promise<{
  post_bookmark_count: number;
  message: string;
}> {
  const res = await fetch(`${API_BASE_URL}/bookmarks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to save bookmark: ${res.status}`);
  }
  return res.json();
}

export async function fetchStudyQuiz(): Promise<StudyQuizResponse> {
  const res = await fetch(`${API_BASE_URL}/study/quiz`);
  if (!res.ok) {
    throw new Error(`Failed to load study quiz: ${res.status}`);
  }
  return res.json();
}

export async function completeStudySession(payload: {
  reviewed_word: string;
  correct_count: number;
  total_count: number;
}): Promise<CompleteStudyResponse> {
  const res = await fetch(`${API_BASE_URL}/study/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to complete study: ${res.status}`);
  }
  return res.json();
}

export async function fetchUserProfile(): Promise<ProfileResponse> {
  const res = await fetch(`${API_BASE_URL}/profile`);
  if (!res.ok) {
    throw new Error(`Failed to load profile: ${res.status}`);
  }
  return res.json();
}

export async function updateUserProfile(
  payload: UpdateProfilePayload
): Promise<{ status: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE_URL}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to update profile: ${res.status}`);
  }
  return res.json();
}

export async function fetchBookmarks(userId?: string): Promise<BookmarksResponse> {
  const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
  const res = await fetch(`${API_BASE_URL}/bookmarks${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to load bookmarks: ${res.status}`);
  }
  return res.json();
}

export async function deleteBookmark(
  bookmarkId: string,
  userId?: string
): Promise<{ status: string; id: string }> {
  const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
  const res = await fetch(`${API_BASE_URL}/bookmarks/${bookmarkId}${qs}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete bookmark: ${res.status}`);
  }
  return res.json();
}

export async function deleteLensiPost(
  postId: string,
  userId?: string
): Promise<{ status: string; id: string }> {
  const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
  const res = await fetch(`${API_BASE_URL}/posts/${postId}${qs}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete post: ${res.status}`);
  }
  return res.json();
}

export async function upvoteGentlePolish(
  polishId: string
): Promise<{ status: string; polish: GentlePolish }> {
  const res = await fetch(`${API_BASE_URL}/polishes/${polishId}/upvote`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(`Failed to upvote polish: ${res.status}`);
  }
  return res.json();
}

export async function toggleLifeBuddy(
  buddyId: string,
  userId?: string
): Promise<{ status: string; buddy_id: string; connected: boolean }> {
  const res = await fetch(`${API_BASE_URL}/buddies/${buddyId}/toggle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(userId ? { user_id: userId } : {}),
  });
  if (!res.ok) {
    throw new Error(`Failed to toggle life buddy: ${res.status}`);
  }
  return res.json();
}

const LANG_BCP47_MAP: Record<string, string> = {
  ko: "ko-KR",
  ja: "ja-JP",
  es: "es-ES",
  sv: "sv-SE",
  pt: "pt-BR",
  en: "en-US",
};

let activeAudioSound: Audio.Sound | null = null;

export async function stopVoiceOrSpeak(): Promise<void> {
  if (activeAudioSound) {
    try {
      await activeAudioSound.stopAsync();
      await activeAudioSound.unloadAsync();
    } catch {
      // ignore unload error
    }
    activeAudioSound = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech cancel error
    }
  }
}

export async function playVoiceOrSpeak(options: {
  audioUrl?: string | null;
  text: string;
  langCode: string;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<void> {
  const { audioUrl, text, langCode, onStart, onEnd } = options;
  await stopVoiceOrSpeak();
  onStart?.();

  const isPlayableAudioUrl =
    !!audioUrl &&
    !audioUrl.includes("cdn.lensi.app") &&
    (audioUrl.startsWith("http://") ||
      audioUrl.startsWith("https://") ||
      audioUrl.startsWith("blob:") ||
      audioUrl.startsWith("data:") ||
      audioUrl.startsWith("file:"));

  if (isPlayableAudioUrl && audioUrl) {
    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl },
        { shouldPlay: true }
      );
      activeAudioSound = sound;
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          activeAudioSound = null;
          onEnd?.();
        }
      });
      return;
    } catch {
      // Fallback to Speech Synthesis when audio file cannot be decoded
    }
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =
        LANG_BCP47_MAP[(langCode || "en").toLowerCase()] || "en-US";
      utterance.rate = 0.92;
      utterance.onend = () => onEnd?.();
      utterance.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utterance);
      // Safety fallback in case browser speechSynthesis doesn't fire onend (e.g. headless mode)
      setTimeout(() => onEnd?.(), Math.min(Math.max(text.length * 110, 2200), 6500));
      return;
    } catch {
      // Fallback timer
    }
  }

  setTimeout(() => onEnd?.(), 2600);
}
