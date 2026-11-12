import {
  CompleteStudyResponse,
  ContextualTranslateResponse,
  CulturalCopilotResponse,
  FeedPost,
  GentlePolish,
  PostsFeedResponse,
  ProfileResponse,
  StudyQuizResponse,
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
