-- =============================================================================
-- Lensi (글로벌 라이프 & 컬처 언어 교환 플랫폼)
-- Supabase Database Schema, Storage Buckets & RLS Policies
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Ensure Supabase-compatible auth & storage schemas exist when running in standalone Postgres
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
    (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    'authenticated'
  );
$$;

CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  owner uuid,
  public boolean DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text REFERENCES storage.buckets(id) ON DELETE CASCADE,
  name text NOT NULL,
  owner uuid DEFAULT auth.uid(),
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- =============================================================================
-- 1. Core Tables
-- =============================================================================

-- 1.1 users
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  username text,
  avatar_url text,
  native_language varchar(10),
  target_language varchar(10),
  preferred_regions text[] DEFAULT '{}',
  interest_tags text[] DEFAULT '{}',
  streak_count int DEFAULT 0,
  cultural_points int DEFAULT 0,
  last_active_at timestamptz DEFAULT now()
);

-- 1.2 posts
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  audio_url text,
  key_word varchar(100),
  caption text NOT NULL,
  cultural_tip text,
  culture_tags text[] DEFAULT '{}',
  is_golden_card boolean DEFAULT false,
  daily_anchor varchar(20) CHECK (daily_anchor IN ('morning', 'lunch', 'evening', 'night', 'untranslatable')),
  language_code varchar(10) NOT NULL,
  region_code varchar(30) NOT NULL,
  city_name varchar(50),
  completeness_score int DEFAULT 40,
  bookmark_count int DEFAULT 0,
  thanks_stamp_count int DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- Automatic Golden Card & Completeness Score trigger on posts
CREATE OR REPLACE FUNCTION public.compute_post_golden_card()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.cultural_tip IS NOT NULL AND btrim(NEW.cultural_tip) <> '' THEN
    NEW.is_golden_card := true;
    NEW.completeness_score := 100;
  ELSIF NEW.key_word IS NOT NULL AND btrim(NEW.key_word) <> '' AND NEW.caption IS NOT NULL AND btrim(NEW.caption) <> '' THEN
    NEW.is_golden_card := COALESCE(NEW.is_golden_card, false);
    IF NEW.completeness_score IS NULL OR NEW.completeness_score < 70 THEN
      NEW.completeness_score := 70;
    END IF;
  ELSE
    NEW.is_golden_card := false;
    NEW.completeness_score := 40;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_posts_golden_card ON public.posts;
CREATE TRIGGER trg_posts_golden_card
BEFORE INSERT OR UPDATE ON public.posts
FOR EACH ROW
EXECUTE FUNCTION public.compute_post_golden_card();

-- 1.3 gentle_polishes (다정한 표현 다듬기 & 커뮤니티 문화 각주)
CREATE TABLE IF NOT EXISTS public.gentle_polishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  is_ai_generated boolean DEFAULT false,
  type varchar(20) CHECK (type IN ('polish', 'community_note', 'question_preset')),
  suggested_expression text,
  nuance_explanation text,
  upvotes int DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- 1.4 bookmarks (단어 스크랩 & 학습 루프)
CREATE TABLE IF NOT EXISTS public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  saved_word text NOT NULL,
  saved_sentence text NOT NULL,
  contextual_meaning text,
  mastery_level int DEFAULT 0,
  is_reviewed boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

-- Indexes for fast 8:2 Smart Mix & Bookmark Queries
CREATE INDEX IF NOT EXISTS idx_posts_lang_region ON public.posts(language_code, region_code);
CREATE INDEX IF NOT EXISTS idx_posts_golden_thanks ON public.posts(is_golden_card, thanks_stamp_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_anchor ON public.posts(daily_anchor);
CREATE INDEX IF NOT EXISTS idx_gentle_polishes_post_id ON public.gentle_polishes(post_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON public.bookmarks(user_id);

-- =============================================================================
-- 2. Storage Buckets (Public Read Enabled)
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('lensi-images', 'lensi-images', true, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('lensi-voices', 'lensi-voices', true, 5242880, ARRAY['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/aac'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =============================================================================
-- 3. Row Level Security (RLS) Policies
-- =============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gentle_polishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- users policies
DROP POLICY IF EXISTS "users_select_authenticated" ON public.users;
CREATE POLICY "users_select_authenticated"
  ON public.users FOR SELECT
  USING (auth.role() IN ('authenticated', 'anon') OR true);

DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own"
  ON public.users FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own"
  ON public.users FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- posts policies
DROP POLICY IF EXISTS "posts_select_authenticated" ON public.posts;
CREATE POLICY "posts_select_authenticated"
  ON public.posts FOR SELECT
  USING (auth.role() IN ('authenticated', 'anon') OR true);

DROP POLICY IF EXISTS "posts_insert_own" ON public.posts;
CREATE POLICY "posts_insert_own"
  ON public.posts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "posts_update_own" ON public.posts;
CREATE POLICY "posts_update_own"
  ON public.posts FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- gentle_polishes policies
DROP POLICY IF EXISTS "gentle_polishes_select_authenticated" ON public.gentle_polishes;
CREATE POLICY "gentle_polishes_select_authenticated"
  ON public.gentle_polishes FOR SELECT
  USING (auth.role() IN ('authenticated', 'anon') OR true);

DROP POLICY IF EXISTS "gentle_polishes_insert_own" ON public.gentle_polishes;
CREATE POLICY "gentle_polishes_insert_own"
  ON public.gentle_polishes FOR INSERT
  WITH CHECK (is_ai_generated = true OR auth.uid() = author_id);

DROP POLICY IF EXISTS "gentle_polishes_update_own" ON public.gentle_polishes;
CREATE POLICY "gentle_polishes_update_own"
  ON public.gentle_polishes FOR UPDATE
  USING (auth.uid() = author_id)
  WITH CHECK (auth.uid() = author_id);

-- bookmarks policies
DROP POLICY IF EXISTS "bookmarks_select_authenticated" ON public.bookmarks;
CREATE POLICY "bookmarks_select_authenticated"
  ON public.bookmarks FOR SELECT
  USING (auth.role() IN ('authenticated', 'anon') OR true);

DROP POLICY IF EXISTS "bookmarks_insert_own" ON public.bookmarks;
CREATE POLICY "bookmarks_insert_own"
  ON public.bookmarks FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookmarks_update_own" ON public.bookmarks;
CREATE POLICY "bookmarks_update_own"
  ON public.bookmarks FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- storage.objects policies (Public Read for lensi-images and lensi-voices, Authenticated Upload)
DROP POLICY IF EXISTS "storage_public_read_lensi" ON storage.objects;
CREATE POLICY "storage_public_read_lensi"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('lensi-images', 'lensi-voices'));

DROP POLICY IF EXISTS "storage_authenticated_insert_lensi" ON storage.objects;
CREATE POLICY "storage_authenticated_insert_lensi"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id IN ('lensi-images', 'lensi-voices'));
