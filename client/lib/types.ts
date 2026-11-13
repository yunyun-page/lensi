export type DailyAnchor =
  | "morning"
  | "lunch"
  | "evening"
  | "night"
  | "untranslatable";

export type RegionCode =
  | "east-asia"
  | "latin-america"
  | "nordic"
  | "mediterranean"
  | "north-america"
  | "all";

export interface GentlePolish {
  id: string;
  post_id: string;
  author_id?: string | null;
  is_ai_generated: boolean;
  type: "polish" | "community_note" | "question_preset";
  suggested_expression: string;
  nuance_explanation: string;
  upvotes: number;
  created_at: string;
  author_username: string;
  author_avatar_url: string;
}

export interface FeedPost {
  id: string;
  user_id: string;
  image_url: string;
  audio_url?: string | null;
  key_word: string;
  caption: string;
  cultural_tip?: string | null;
  culture_tags: string[];
  is_golden_card: boolean;
  daily_anchor: DailyAnchor;
  language_code: string;
  region_code: string;
  city_name: string;
  completeness_score: number;
  bookmark_count: number;
  thanks_stamp_count: number;
  created_at: string;
  username: string;
  avatar_url: string;
  native_language: string;
  streak_count: number;
  smart_mix_source?: "targeted_80" | "global_golden_20";
  polishes: GentlePolish[];
}

export interface SmartMixMeta {
  mode: string;
  ratio: string;
  targeted_count: number;
  global_golden_count: number;
  total_count: number;
  golden_boost_applied: boolean;
}

export interface PostsFeedResponse {
  posts: FeedPost[];
  smart_mix_meta: SmartMixMeta;
}

export interface CulturalCopilotResponse {
  cultural_tip: string;
  suggested_tags: string[];
  model: string;
}

export interface ContextualTranslateResponse {
  key_word: string;
  literal_translation: string;
  natural_translation: string;
  nuance_bridge: string;
  slang_or_idiom_notes: string[];
  model: string;
}

export interface BookmarkItem {
  id: string;
  user_id: string;
  post_id: string;
  saved_word: string;
  saved_sentence: string;
  contextual_meaning: string;
  mastery_level: number;
  is_reviewed: boolean;
  created_at: string;
  post_image_url: string;
  post_audio_url: string;
  post_city_name: string;
  post_language_code: string;
  post_cultural_tip: string;
}

export interface QuizQuestion {
  id: string;
  bookmark_id: string;
  post_id: string;
  type: "meaning_match" | "fill_blank" | "audio_select";
  type_label: string;
  prompt: string;
  saved_word: string;
  saved_sentence: string;
  masked_sentence: string;
  image_url: string;
  audio_url: string;
  city_name: string;
  language_code: string;
  options: string[];
  correct_index: number;
  correct_answer: string;
  cultural_hint: string;
}

export interface StudyQuizResponse {
  user_id: string;
  streak_count: number;
  collected_words_count: number;
  quiz: QuizQuestion[];
}

export interface CoopMission {
  mission_id: string;
  title: string;
  target_word: string;
  prompt: string;
  description: string;
  suggested_anchor: DailyAnchor;
  reward_points: number;
  cta_label: string;
  buddy_unlocked: boolean;
}

export interface CompleteStudyResponse {
  streak_count: number;
  cultural_points: number;
  coop_mission: CoopMission;
}

export interface LifeBuddy {
  id: string;
  username: string;
  city: string;
  native_language: string;
  target_language: string;
  avatar_url: string;
  match_score: number;
  shared_tags: string[];
  recent_word: string;
  recent_post?: FeedPost | null;
  status_message: string;
  is_connected?: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  avatar_url: string;
  native_language: string;
  target_language: string;
  preferred_regions: string[];
  interest_tags: string[];
  streak_count: number;
  cultural_points: number;
  last_active_at: string;
}

export interface UpdateProfilePayload {
  user_id?: string;
  username: string;
  native_language: string;
  target_language: string;
  preferred_regions: string[];
  interest_tags: string[];
}

export interface BookmarksResponse {
  bookmarks: BookmarkItem[];
  count: number;
}

export interface ProfileResponse {
  user: UserProfile;
  impact_report: {
    learners_helped_count: number;
    golden_cards_count: number;
    total_bookmarks_received: number;
    total_thanks_received: number;
    headline: string;
  };
  my_posts: FeedPost[];
  buddy_matching_ready: boolean;
  life_buddies: LifeBuddy[];
  connected_buddy_ids?: string[];
}

export interface DailyPromptResponse {
  id: string;
  date: string;
  anchor: DailyAnchor;
  title: string;
  subtitle: string;
  prompt_question: string;
  reward_points: number;
  participants: number;
  suggested_tag: string;
  keywords_by_lang: Record<string, string>;
}

export interface BuddyMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  message: string;
  shared_word: string;
  created_at: string;
  sender_username: string;
  sender_avatar: string;
}

export interface ShadowingResult {
  recognizedText: string;
  accuracyScore: number;
  matchedWords: string[];
  feedback: string;
  usedSpeechRecognition: boolean;
}
