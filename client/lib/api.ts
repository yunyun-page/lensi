import { Audio } from "expo-av";
import {
  BookmarkItem,
  BookmarksResponse,
  BuddyMessage,
  CompleteStudyResponse,
  ContextualTranslateResponse,
  CulturalCopilotResponse,
  DailyPromptResponse,
  FeedPost,
  GentlePolish,
  PostsFeedResponse,
  ProfileResponse,
  ShadowingResult,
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

export async function fetchDailyPrompt(): Promise<DailyPromptResponse> {
  const res = await fetch(`${API_BASE_URL}/daily-prompt`);
  if (!res.ok) {
    throw new Error(`Failed to fetch daily prompt: ${res.status}`);
  }
  return res.json();
}

export async function updateBookmarkMastery(
  bookmarkId: string,
  rating: "hard" | "good" | "easy",
  userId?: string
): Promise<{
  status: string;
  rating: string;
  points_awarded: number;
  bookmark: BookmarkItem;
}> {
  const res = await fetch(`${API_BASE_URL}/bookmarks/${bookmarkId}/mastery`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating, ...(userId ? { user_id: userId } : {}) }),
  });
  if (!res.ok) {
    throw new Error(`Failed to update mastery: ${res.status}`);
  }
  return res.json();
}

export async function fetchBuddyMessages(
  buddyId: string,
  userId?: string
): Promise<{ messages: BuddyMessage[]; count: number }> {
  const qs = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
  const res = await fetch(`${API_BASE_URL}/buddies/${buddyId}/messages${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch buddy messages: ${res.status}`);
  }
  return res.json();
}

export async function sendBuddyMessage(
  buddyId: string,
  payload: { message: string; shared_word?: string; user_id?: string }
): Promise<{ status: string; points_awarded: number; message: BuddyMessage }> {
  const res = await fetch(`${API_BASE_URL}/buddies/${buddyId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Failed to send buddy message: ${res.status}`);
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
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<void> {
  const { audioUrl, text, langCode, rate = 0.92, onStart, onEnd } = options;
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
        { shouldPlay: true, rate }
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
      utterance.rate = rate;
      utterance.onend = () => onEnd?.();
      utterance.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utterance);
      const durationMs = Math.min(
        Math.max(Math.round((text.length * 105) / Math.max(rate, 0.5)), 2200),
        7500
      );
      setTimeout(() => onEnd?.(), durationMs);
      return;
    } catch {
      // Fallback timer
    }
  }

  setTimeout(() => onEnd?.(), 2600);
}

function buildShadowingScore(
  targetText: string,
  spokenText: string,
  usedSpeechRecognition: boolean
): ShadowingResult {
  const cleanTokens = (str: string) =>
    str
      .toLowerCase()
      .replace(/[.,!?¡¿"'()]/g, " ")
      .split(/\s+/)
      .filter(Boolean);

  const targetWords = cleanTokens(targetText);
  const spokenWords = cleanTokens(spokenText);
  const spokenSet = new Set(spokenWords);
  const matchedWords = targetWords.filter((w) => spokenSet.has(w));

  const accuracyScore =
    targetWords.length > 0
      ? Math.max(
          55,
          Math.min(
            99,
            Math.round((matchedWords.length / targetWords.length) * 100)
          )
        )
      : 88;

  const feedback =
    accuracyScore >= 90
      ? "원어민 억양과 핵심 어휘 강세가 아주 정확해요! 🌟"
      : accuracyScore >= 75
      ? "자연스러운 리듬이에요! 🐢 0.6x 느린 발음으로 한 번 더 다듬어보세요."
      : "핵심 단어의 첫 음절에 힘을 실어 다시 따라 읽어보세요.";

  return {
    recognizedText: spokenText,
    accuracyScore,
    matchedWords,
    feedback,
    usedSpeechRecognition,
  };
}

export async function evaluatePronunciationShadowing(options: {
  targetText: string;
  langCode: string;
}): Promise<ShadowingResult> {
  const { targetText, langCode } = options;
  const SpeechRec =
    typeof window !== "undefined"
      ? (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition
      : null;

  if (SpeechRec) {
    try {
      const recognized = await new Promise<string>((resolve, reject) => {
        const recognition = new SpeechRec();
        recognition.lang =
          LANG_BCP47_MAP[(langCode || "en").toLowerCase()] || "en-US";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            try {
              recognition.stop();
            } catch {
              // ignore
            }
            reject(new Error("timeout"));
          }
        }, 3200);

        recognition.onresult = (event: any) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const transcript = event?.results?.[0]?.[0]?.transcript || "";
          resolve(transcript);
        };
        recognition.onerror = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error("speech_error"));
        };
        recognition.start();
      });

      if (recognized.trim().length > 0) {
        return buildShadowingScore(targetText, recognized, true);
      }
    } catch {
      // Fall back gracefully when microphone permission is unavailable or headless
    }
  }

  // Graceful practice feedback fallback when mic/SpeechRecognition isn't active
  const tokens = targetText.split(/\s+/).filter(Boolean);
  const sampleSpoken =
    tokens.length > 2 ? tokens.slice(0, Math.max(2, tokens.length - 1)).join(" ") : targetText;
  const fallbackResult = buildShadowingScore(targetText, sampleSpoken, false);
  return {
    ...fallbackResult,
    accuracyScore: Math.max(84, fallbackResult.accuracyScore),
    feedback:
      "쉐도잉 발음 리듬 연습 완료! (마이크 권한이 없거나 헤드리스 환경에서는 발음 가이드 모드로 체크됩니다)",
  };
}
