-- =============================================================================
-- Lensi MVP PRD Schema, Storage, RLS, Seed Data & RPCs
-- =============================================================================

-- 1. Profiles table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname TEXT NOT NULL DEFAULT 'Lensi User',
  avatar_url TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  streak_days INT NOT NULL DEFAULT 3,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  pro_source TEXT NOT NULL DEFAULT 'none' CHECK (pro_source IN ('none', 'paid', 'activity')),
  plan_expires_at TIMESTAMPTZ,
  activity_points INT NOT NULL DEFAULT 0,
  preferences JSONB NOT NULL DEFAULT '{
    "interaction_mode": "both",
    "default_visibility": "public",
    "default_ttl_hours": 24,
    "daily_limit": 10,
    "feed_mode": "algorithm",
    "auto_tag": true,
    "ads": {
      "feed_enabled": true,
      "chat_enabled": true,
      "push_enabled": false
    }
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trigger for auto profile creation on auth.users signup (Zero-Friction Onboarding)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created'
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END
$$;

-- 2. Hierarchical tags table
CREATE TABLE IF NOT EXISTS public.tags (
  id SERIAL PRIMARY KEY,
  parent_group TEXT NOT NULL,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO public.tags (parent_group, name) VALUES
  ('운동·루틴', '러닝'), ('운동·루틴', '헬스'), ('운동·루틴', '산책'), ('운동·루틴', '요가'),
  ('카페·일상', '홈카페'), ('카페·일상', '카페투어'), ('카페·일상', '자취요리'), ('카페·일상', '야식'),
  ('기록·취미', '독서'), ('기록·취미', '다이어리'), ('기록·취미', '전시회'), ('기록·취미', '사진'),
  ('반려·자연', '강아지'), ('반려·자연', '고양이'), ('반려·자연', '하늘'), ('반려·자연', '여행'),
  ('작업·성장', '코딩'), ('작업·성장', '공부'), ('작업·성장', '데스크셋업'), ('작업·성장', '사이드프로젝트')
ON CONFLICT (name) DO NOTHING;

-- 3. Ephemeral image cards
CREATE TABLE IF NOT EXISTS public.cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  caption TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'group', 'connections', 'private')),
  expires_at TIMESTAMPTZ NOT NULL,
  keep_in_archive BOOLEAN NOT NULL DEFAULT true,
  reactions_json JSONB NOT NULL DEFAULT '{"heart":0,"fire":0,"sparkle":0,"clap":0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cards_active ON public.cards (expires_at, visibility);

-- 4. Card-Tag mapping
CREATE TABLE IF NOT EXISTS public.card_tags (
  card_id UUID REFERENCES public.cards(id) ON DELETE CASCADE,
  tag_id INT REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, tag_id)
);

-- 5. Swipes & User tag affinity scores
CREATE TABLE IF NOT EXISTS public.swipes (
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  card_id UUID REFERENCES public.cards(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('like', 'pass')),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_id)
);

CREATE TABLE IF NOT EXISTS public.user_tag_scores (
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  tag_id INT REFERENCES public.tags(id) ON DELETE CASCADE,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tag_id)
);

-- 6. Matches & Realtime 1:1 messages
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  origin_card_id UUID REFERENCES public.cards(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_a, user_b)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Card reports & user blocks
CREATE TABLE IF NOT EXISTS public.card_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  card_id UUID REFERENCES public.cards(id) ON DELETE CASCADE,
  blocked_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Storage bucket: feed-images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('feed-images', 'feed-images', true, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'feed_images_public_select'
  ) THEN
    CREATE POLICY "feed_images_public_select"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'feed-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'feed_images_public_insert'
  ) THEN
    CREATE POLICY "feed_images_public_insert"
      ON storage.objects FOR INSERT
      WITH CHECK (bucket_id = 'feed-images' AND auth.role() IN ('authenticated', 'anon'));
  END IF;
END
$$;

-- 9. Enable RLS on all MVP tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.swipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_tag_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_client_select') THEN
    CREATE POLICY "profiles_client_select" ON public.profiles FOR SELECT USING (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_client_insert') THEN
    CREATE POLICY "profiles_client_insert" ON public.profiles FOR INSERT WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_client_update') THEN
    CREATE POLICY "profiles_client_update" ON public.profiles FOR UPDATE USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tags' AND policyname = 'tags_client_select') THEN
    CREATE POLICY "tags_client_select" ON public.tags FOR SELECT USING (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cards' AND policyname = 'cards_client_select') THEN
    CREATE POLICY "cards_client_select" ON public.cards FOR SELECT USING (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cards' AND policyname = 'cards_client_insert') THEN
    CREATE POLICY "cards_client_insert" ON public.cards FOR INSERT WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cards' AND policyname = 'cards_client_update') THEN
    CREATE POLICY "cards_client_update" ON public.cards FOR UPDATE USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cards' AND policyname = 'cards_client_delete') THEN
    CREATE POLICY "cards_client_delete" ON public.cards FOR DELETE USING (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'card_tags' AND policyname = 'card_tags_client_select') THEN
    CREATE POLICY "card_tags_client_select" ON public.card_tags FOR SELECT USING (auth.role() IN ('authenticated', 'anon'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'card_tags' AND policyname = 'card_tags_client_insert') THEN
    CREATE POLICY "card_tags_client_insert" ON public.card_tags FOR INSERT WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'swipes' AND policyname = 'swipes_client_all') THEN
    CREATE POLICY "swipes_client_all" ON public.swipes FOR ALL USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_tag_scores' AND policyname = 'user_tag_scores_client_all') THEN
    CREATE POLICY "user_tag_scores_client_all" ON public.user_tag_scores FOR ALL USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'matches' AND policyname = 'matches_client_all') THEN
    CREATE POLICY "matches_client_all" ON public.matches FOR ALL USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_client_all') THEN
    CREATE POLICY "messages_client_all" ON public.messages FOR ALL USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'card_reports' AND policyname = 'card_reports_client_all') THEN
    CREATE POLICY "card_reports_client_all" ON public.card_reports FOR ALL USING (auth.role() IN ('authenticated', 'anon')) WITH CHECK (auth.role() IN ('authenticated', 'anon'));
  END IF;
END
$$;

-- 10. Enable Realtime on matches and messages
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'matches'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.matches;
    END IF;
  END IF;
END
$$;

-- 11. Seed initial demo profiles, active & archive cards, tags, scores, and mutual match setup
INSERT INTO public.profiles (id, nickname, avatar_url, bio, streak_days, plan, pro_source, plan_expires_at, activity_points)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    '지훈 · 성수',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=240&auto=format&fit=crop&q=80',
    '새벽 러닝 후 핸드드립 내리는 일상 기록자',
    5,
    'free',
    'none',
    NULL,
    245
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    '하윤 · 연남',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=240&auto=format&fit=crop&q=80',
    '필름 카메라와 햇살 좋은 골목 카페를 좋아해요',
    12,
    'pro',
    'activity',
    now() + interval '24 days',
    380
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    '민준 · 한남',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=240&auto=format&fit=crop&q=80',
    '데스크셋업 & 주말 전시회 투어',
    9,
    'pro',
    'paid',
    now() + interval '28 days',
    290
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    '소희 · 망원',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=240&auto=format&fit=crop&q=80',
    '치즈태비 고양이랑 자취요리 일기',
    7,
    'free',
    'none',
    NULL,
    185
  ),
  (
    '11111111-1111-4111-8111-111111111105',
    '도윤 · 광안리',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=240&auto=format&fit=crop&q=80',
    '오션뷰 산책하고 퇴근 후 코딩하는 백엔드 개발자',
    8,
    'free',
    'none',
    NULL,
    210
  ),
  (
    '11111111-1111-4111-8111-111111111106',
    '서연 · 제주',
    'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=240&auto=format&fit=crop&q=80',
    '제주의 노을 하늘과 독서 모임 기록',
    6,
    'pro',
    'activity',
    now() + interval '19 days',
    340
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cards (id, user_id, image_url, caption, visibility, expires_at, keep_in_archive, reactions_json, created_at)
VALUES
  (
    '77777777-7777-4777-8777-777777777701',
    '11111111-1111-4111-8111-111111111101',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=1080&auto=format&fit=crop&q=80',
    '성수 작업실 출근 전 직접 내린 에티오피아 예가체프 한 잔 ☕',
    'public',
    now() + interval '16 hours',
    true,
    '{"heart":14,"fire":5,"sparkle":9,"clap":4}'::jsonb,
    now() - interval '2 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777702',
    '11111111-1111-4111-8111-111111111101',
    'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=1080&auto=format&fit=crop&q=80',
    '어제 밤 한강 5km 페이스주 완료! 24시간 지나서 타인 피드에선 사라졌지만 내 보관함엔 남은 기록.',
    'public',
    now() - interval '6 hours',
    true,
    '{"heart":21,"fire":12,"sparkle":4,"clap":8}'::jsonb,
    now() - interval '30 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777703',
    '11111111-1111-4111-8111-111111111102',
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=1080&auto=format&fit=crop&q=80',
    '연남동 창가 자리에서 필터 커피랑 필름 사진 정리하는 오후',
    'public',
    now() + interval '19 hours',
    true,
    '{"heart":18,"fire":3,"sparkle":12,"clap":5}'::jsonb,
    now() - interval '45 minutes'
  ),
  (
    '77777777-7777-4777-8777-777777777704',
    '11111111-1111-4111-8111-111111111103',
    'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=1080&auto=format&fit=crop&q=80',
    '주말 사이드프로젝트 빌드 돌리면서 책상 조명 톤 바꿨어요',
    'public',
    now() + interval '41 hours',
    true,
    '{"heart":11,"fire":16,"sparkle":7,"clap":9}'::jsonb,
    now() - interval '1 hour'
  ),
  (
    '77777777-7777-4777-8777-777777777705',
    '11111111-1111-4111-8111-111111111106',
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1080&auto=format&fit=crop&q=80',
    '제주 협재 앞바다 분홍빛 노을 보면서 산책 중 🌅',
    'public',
    now() + interval '14 hours',
    true,
    '{"heart":27,"fire":6,"sparkle":19,"clap":7}'::jsonb,
    now() - interval '2 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777706',
    '11111111-1111-4111-8111-111111111105',
    'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=1080&auto=format&fit=crop&q=80',
    '퇴근 후 광안리 해변 러닝 6km! 바닷바람 덕분에 페이스 잘 나왔어요',
    'public',
    now() + interval '11 hours',
    true,
    '{"heart":9,"fire":14,"sparkle":3,"clap":11}'::jsonb,
    now() - interval '3 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777707',
    '11111111-1111-4111-8111-111111111104',
    'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=1080&auto=format&fit=crop&q=80',
    '퇴근하고 돌아오니 현관에서 반겨주는 우리 집 치즈냥이 🐾',
    'public',
    now() + interval '21 hours',
    true,
    '{"heart":33,"fire":4,"sparkle":15,"clap":6}'::jsonb,
    now() - interval '90 minutes'
  ),
  (
    '77777777-7777-4777-8777-777777777708',
    '11111111-1111-4111-8111-111111111102',
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=1080&auto=format&fit=crop&q=80',
    '서촌 작은 갤러리 전시회 관람 후 오늘의 감정 한 줄 다이어리 기록',
    'public',
    now() + interval '32 hours',
    true,
    '{"heart":16,"fire":5,"sparkle":14,"clap":8}'::jsonb,
    now() - interval '4 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777709',
    '11111111-1111-4111-8111-111111111103',
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=1080&auto=format&fit=crop&q=80',
    '오늘은 외식 대신 아보카도 연어 포케 자취요리 도전!',
    'public',
    now() + interval '8 hours',
    true,
    '{"heart":12,"fire":8,"sparkle":5,"clap":10}'::jsonb,
    now() - interval '5 hours'
  ),
  (
    '77777777-7777-4777-8777-777777777710',
    '11111111-1111-4111-8111-111111111106',
    'https://images.unsplash.com/photo-1512820790803-83ca734da794?w=1080&auto=format&fit=crop&q=80',
    '비 오는 날 창가에서 따끈한 차 마시며 에세이 완독 📖',
    'public',
    now() + interval '26 hours',
    true,
    '{"heart":19,"fire":2,"sparkle":11,"clap":9}'::jsonb,
    now() - interval '6 hours'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.card_tags (card_id, tag_id)
SELECT v.card_id::uuid, t.id
FROM (VALUES
  ('77777777-7777-4777-8777-777777777701', '홈카페'),
  ('77777777-7777-4777-8777-777777777701', '카페투어'),
  ('77777777-7777-4777-8777-777777777702', '러닝'),
  ('77777777-7777-4777-8777-777777777702', '산책'),
  ('77777777-7777-4777-8777-777777777703', '카페투어'),
  ('77777777-7777-4777-8777-777777777703', '사진'),
  ('77777777-7777-4777-8777-777777777704', '데스크셋업'),
  ('77777777-7777-4777-8777-777777777704', '사이드프로젝트'),
  ('77777777-7777-4777-8777-777777777704', '코딩'),
  ('77777777-7777-4777-8777-777777777705', '하늘'),
  ('77777777-7777-4777-8777-777777777705', '여행'),
  ('77777777-7777-4777-8777-777777777705', '산책'),
  ('77777777-7777-4777-8777-777777777706', '러닝'),
  ('77777777-7777-4777-8777-777777777706', '헬스'),
  ('77777777-7777-4777-8777-777777777707', '고양이'),
  ('77777777-7777-4777-8777-777777777707', '사진'),
  ('77777777-7777-4777-8777-777777777708', '전시회'),
  ('77777777-7777-4777-8777-777777777708', '다이어리'),
  ('77777777-7777-4777-8777-777777777709', '자취요리'),
  ('77777777-7777-4777-8777-777777777709', '홈카페'),
  ('77777777-7777-4777-8777-777777777710', '독서'),
  ('77777777-7777-4777-8777-777777777710', '다이어리')
) AS v(card_id, tag_name)
JOIN public.tags t ON t.name = v.tag_name
ON CONFLICT DO NOTHING;

INSERT INTO public.user_tag_scores (user_id, tag_id, score)
SELECT '11111111-1111-4111-8111-111111111101'::uuid, id,
  CASE name
    WHEN '홈카페' THEN 8.0
    WHEN '카페투어' THEN 6.5
    WHEN '러닝' THEN 7.0
    WHEN '데스크셋업' THEN 5.0
    WHEN '사진' THEN 4.5
    ELSE 1.5
  END
FROM public.tags
WHERE name IN ('홈카페', '카페투어', '러닝', '데스크셋업', '사진', '하늘', '전시회')
ON CONFLICT (user_id, tag_id) DO NOTHING;

INSERT INTO public.swipes (user_id, card_id, action, comment)
VALUES
  ('11111111-1111-4111-8111-111111111102', '77777777-7777-4777-8777-777777777701', 'like', '성수 브루잉 너무 맛있어 보여요!'),
  ('11111111-1111-4111-8111-111111111103', '77777777-7777-4777-8777-777777777701', 'like', '원두 정보 궁금해요 ☕')
ON CONFLICT (user_id, card_id) DO NOTHING;

INSERT INTO public.matches (id, user_a, user_b, origin_card_id)
VALUES
  ('88888888-8888-4888-8888-888888888801', '11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111104', '77777777-7777-4777-8777-777777777707')
ON CONFLICT (user_a, user_b) DO NOTHING;

INSERT INTO public.messages (id, match_id, sender_id, content, created_at)
VALUES
  ('99999999-9999-4999-8999-999999999901', '88888888-8888-4888-8888-888888888801', '11111111-1111-4111-8111-111111111104', '안녕하세요! 한강 러닝 기록 보고 반가워서 공감 눌렀어요 🏃‍♂️', now() - interval '40 minutes'),
  ('99999999-9999-4999-8999-999999999902', '88888888-8888-4888-8888-888888888801', '11111111-1111-4111-8111-111111111101', '망원동 치즈냥이 사진이 너무 귀여워요! 자주 기록 올려주세요 🐱', now() - interval '25 minutes')
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- RPC 1: get_daily_curation
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_daily_curation(
  p_user_id UUID,
  p_group_filter TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT := 'free';
  v_prefs JSONB := '{}'::jsonb;
  v_daily_limit INT := 10;
  v_feed_mode TEXT := 'algorithm';
  v_result JSONB := '[]'::jsonb;
BEGIN
  SELECT plan, preferences
  INTO v_plan, v_prefs
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    v_plan := 'free';
    v_prefs := '{}'::jsonb;
  END IF;

  v_daily_limit := COALESCE((v_prefs->>'daily_limit')::int, 10);
  IF v_plan = 'free' AND v_daily_limit > 10 THEN
    v_daily_limit := 10;
  END IF;
  IF v_daily_limit <= 0 THEN
    v_daily_limit := 10;
  END IF;

  v_feed_mode := COALESCE(v_prefs->>'feed_mode', 'algorithm');

  WITH candidate_cards AS (
    SELECT
      c.id,
      c.user_id,
      c.image_url,
      c.caption,
      c.visibility,
      c.expires_at,
      c.keep_in_archive,
      c.reactions_json,
      c.created_at,
      GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (c.expires_at - now())) / 3600)::int) AS hours_left,
      pr.nickname AS author_nickname,
      pr.avatar_url AS author_avatar,
      pr.plan AS author_plan,
      pr.pro_source AS author_pro_source,
      pr.activity_points AS author_activity_points,
      pr.streak_days AS author_streak_days,
      COALESCE((
        SELECT SUM(uts.score)
        FROM public.card_tags ct
        JOIN public.user_tag_scores uts
          ON uts.tag_id = ct.tag_id AND uts.user_id = p_user_id
        WHERE ct.card_id = c.id
      ), 0) AS tag_match_score,
      (
        (pr.activity_points * 0.08) +
        (CASE WHEN pr.plan = 'pro' THEN 15.0 ELSE 0.0 END)
      ) AS creator_boost,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', tg.id,
            'name', tg.name,
            'parent_group', tg.parent_group
          ) ORDER BY tg.id
        )
        FROM public.card_tags ct
        JOIN public.tags tg ON tg.id = ct.tag_id
        WHERE ct.card_id = c.id
      ), '[]'::jsonb) AS tags_json
    FROM public.cards c
    JOIN public.profiles pr ON pr.id = c.user_id
    WHERE c.expires_at > now()
      AND c.user_id <> p_user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.swipes s
        WHERE s.user_id = p_user_id AND s.card_id = c.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.card_reports cr
        WHERE cr.reporter_id = p_user_id
          AND (cr.card_id = c.id OR cr.blocked_user_id = c.user_id)
      )
      AND (
        c.visibility = 'public'
        OR (
          c.visibility = 'connections' AND EXISTS (
            SELECT 1 FROM public.matches m
            WHERE (m.user_a = p_user_id AND m.user_b = c.user_id)
               OR (m.user_b = p_user_id AND m.user_a = c.user_id)
          )
        )
        OR (
          c.visibility = 'group' AND EXISTS (
            SELECT 1
            FROM public.card_tags ct1
            JOIN public.tags t1 ON t1.id = ct1.tag_id
            JOIN public.user_tag_scores uts1 ON uts1.user_id = p_user_id
            JOIN public.tags t2 ON t2.id = uts1.tag_id
            WHERE ct1.card_id = c.id AND t1.parent_group = t2.parent_group
          )
        )
      )
      AND (
        p_group_filter IS NULL
        OR btrim(p_group_filter) = ''
        OR p_group_filter = '전체'
        OR EXISTS (
          SELECT 1
          FROM public.card_tags ctf
          JOIN public.tags tgf ON tgf.id = ctf.tag_id
          WHERE ctf.card_id = c.id AND tgf.parent_group = p_group_filter
        )
      )
  ),
  ranked AS (
    SELECT
      cc.*,
      LEAST(99, GREATEST(78, ROUND(78 + (cc.tag_match_score * 1.4) + LEAST(12, cc.creator_boost * 0.25))::int)) AS match_percent
    FROM (
      SELECT
        candidate_cards.*,
        (candidate_cards.tag_match_score * 0.7 + candidate_cards.creator_boost * 0.3) AS feed_order_score
      FROM candidate_cards
    ) cc
    ORDER BY
      CASE WHEN v_feed_mode = 'algorithm' THEN cc.feed_order_score ELSE 0 END DESC,
      cc.created_at DESC
    LIMIT v_daily_limit
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'user_id', r.user_id,
      'image_url', r.image_url,
      'caption', COALESCE(r.caption, ''),
      'visibility', r.visibility,
      'expires_at', r.expires_at,
      'hours_left', r.hours_left,
      'keep_in_archive', r.keep_in_archive,
      'reactions_json', r.reactions_json,
      'created_at', r.created_at,
      'author_nickname', r.author_nickname,
      'author_avatar', r.author_avatar,
      'author_plan', r.author_plan,
      'author_pro_source', r.author_pro_source,
      'author_activity_points', r.author_activity_points,
      'author_streak_days', r.author_streak_days,
      'is_boosted_creator', (r.author_plan = 'pro' OR r.author_activity_points >= 250),
      'match_score', r.match_percent,
      'tag_match_score', ROUND(r.tag_match_score::numeric, 1),
      'tags', r.tags_json
    )
  ), '[]'::jsonb)
  INTO v_result
  FROM ranked r;

  RETURN v_result;
END;
$$;

-- =============================================================================
-- RPC 2: record_swipe
-- =============================================================================
CREATE OR REPLACE FUNCTION public.record_swipe(
  p_user_id UUID,
  p_card_id UUID,
  p_action TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_comment TEXT := NULLIF(btrim(COALESCE(p_comment, '')), '');
  v_delta DOUBLE PRECISION := CASE WHEN p_action = 'like' THEN 1.0 ELSE -0.5 END;
  v_points_added INT := CASE WHEN NULLIF(btrim(COALESCE(p_comment, '')), '') IS NOT NULL THEN 8 ELSE 5 END;
  v_points INT;
  v_plan TEXT;
  v_pro_source TEXT;
  v_auto_promoted BOOLEAN := false;
  v_author_id UUID;
  v_matched BOOLEAN := false;
  v_match_id UUID;
  v_user_low UUID;
  v_user_high UUID;
  v_author_nickname TEXT := '';
  v_author_avatar TEXT := '';
BEGIN
  IF p_action NOT IN ('like', 'pass') THEN
    RAISE EXCEPTION 'Invalid swipe action: %', p_action;
  END IF;

  INSERT INTO public.swipes (user_id, card_id, action, comment)
  VALUES (p_user_id, p_card_id, p_action, v_clean_comment)
  ON CONFLICT (user_id, card_id)
  DO UPDATE SET action = EXCLUDED.action, comment = EXCLUDED.comment, created_at = now();

  INSERT INTO public.user_tag_scores (user_id, tag_id, score, updated_at)
  SELECT p_user_id, ct.tag_id, v_delta, now()
  FROM public.card_tags ct
  WHERE ct.card_id = p_card_id
  ON CONFLICT (user_id, tag_id)
  DO UPDATE SET
    score = public.user_tag_scores.score + v_delta,
    updated_at = now();

  UPDATE public.profiles
  SET activity_points = activity_points + v_points_added
  WHERE id = p_user_id
  RETURNING activity_points, plan, pro_source
  INTO v_points, v_plan, v_pro_source;

  IF v_plan = 'free' AND v_points >= 300 THEN
    UPDATE public.profiles
    SET
      activity_points = activity_points - 300,
      plan = 'pro',
      pro_source = 'activity',
      plan_expires_at = now() + interval '30 days'
    WHERE id = p_user_id
    RETURNING activity_points, plan, pro_source
    INTO v_points, v_plan, v_pro_source;
    v_auto_promoted := true;
  END IF;

  SELECT user_id INTO v_author_id FROM public.cards WHERE id = p_card_id;

  IF p_action = 'like' AND v_author_id IS NOT NULL AND v_author_id <> p_user_id THEN
    IF EXISTS (
      SELECT 1
      FROM public.swipes s
      JOIN public.cards c ON c.id = s.card_id
      WHERE s.user_id = v_author_id
        AND c.user_id = p_user_id
        AND s.action = 'like'
    ) THEN
      v_user_low := LEAST(p_user_id, v_author_id);
      v_user_high := GREATEST(p_user_id, v_author_id);

      INSERT INTO public.matches (user_a, user_b, origin_card_id)
      VALUES (v_user_low, v_user_high, p_card_id)
      ON CONFLICT (user_a, user_b) DO NOTHING;

      SELECT id INTO v_match_id
      FROM public.matches
      WHERE user_a = v_user_low AND user_b = v_user_high;

      SELECT nickname, avatar_url
      INTO v_author_nickname, v_author_avatar
      FROM public.profiles
      WHERE id = v_author_id;

      v_matched := true;

      IF v_clean_comment IS NOT NULL AND v_match_id IS NOT NULL THEN
        INSERT INTO public.messages (match_id, sender_id, content)
        VALUES (v_match_id, p_user_id, v_clean_comment);
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'points_added', v_points_added,
    'activity_points', COALESCE(v_points, 0),
    'plan', COALESCE(v_plan, 'free'),
    'pro_source', COALESCE(v_pro_source, 'none'),
    'auto_promoted_pro', v_auto_promoted,
    'matched', v_matched,
    'match_id', v_match_id,
    'matched_nickname', v_author_nickname,
    'matched_avatar', v_author_avatar
  );
END;
$$;

-- =============================================================================
-- RPC 3: publish_card
-- =============================================================================
CREATE OR REPLACE FUNCTION public.publish_card(
  p_user_id UUID,
  p_image_url TEXT,
  p_caption TEXT,
  p_tag_names TEXT[],
  p_visibility TEXT DEFAULT 'public',
  p_ttl_hours INT DEFAULT 24,
  p_keep_in_archive BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT := 'free';
  v_effective_ttl INT := LEAST(GREATEST(p_ttl_hours, 1), 168);
  v_effective_vis TEXT := COALESCE(NULLIF(p_visibility, ''), 'public');
  v_card_id UUID;
  v_today_uploads INT := 0;
  v_points_added INT := 0;
  v_points INT;
  v_pro_source TEXT;
  v_auto_promoted BOOLEAN := false;
  v_tag TEXT;
  v_tag_id INT;
BEGIN
  IF btrim(COALESCE(p_image_url, '')) = '' THEN
    RAISE EXCEPTION 'image_url is required';
  END IF;

  SELECT plan INTO v_plan FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    v_plan := 'free';
  END IF;

  IF v_plan = 'free' THEN
    IF v_effective_ttl > 24 THEN
      v_effective_ttl := 24;
    END IF;
    IF v_effective_vis NOT IN ('public', 'private') THEN
      v_effective_vis := 'public';
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_today_uploads
  FROM public.cards
  WHERE user_id = p_user_id AND created_at >= date_trunc('day', now());

  INSERT INTO public.cards (user_id, image_url, caption, visibility, expires_at, keep_in_archive)
  VALUES (
    p_user_id,
    p_image_url,
    NULLIF(btrim(COALESCE(p_caption, '')), ''),
    v_effective_vis,
    now() + make_interval(hours => v_effective_ttl),
    p_keep_in_archive
  )
  RETURNING id INTO v_card_id;

  IF p_tag_names IS NOT NULL THEN
    FOREACH v_tag IN ARRAY p_tag_names LOOP
      SELECT id INTO v_tag_id FROM public.tags WHERE name = v_tag;
      IF v_tag_id IS NOT NULL THEN
        INSERT INTO public.card_tags (card_id, tag_id)
        VALUES (v_card_id, v_tag_id)
        ON CONFLICT DO NOTHING;

        INSERT INTO public.user_tag_scores (user_id, tag_id, score, updated_at)
        VALUES (p_user_id, v_tag_id, 3.0, now())
        ON CONFLICT (user_id, tag_id)
        DO UPDATE SET
          score = public.user_tag_scores.score + 3.0,
          updated_at = now();
      END IF;
    END LOOP;
  END IF;

  IF v_today_uploads < 2 THEN
    v_points_added := 10;
    UPDATE public.profiles
    SET activity_points = activity_points + 10
    WHERE id = p_user_id
    RETURNING activity_points, plan, pro_source
    INTO v_points, v_plan, v_pro_source;

    IF v_plan = 'free' AND v_points >= 300 THEN
      UPDATE public.profiles
      SET
        activity_points = activity_points - 300,
        plan = 'pro',
        pro_source = 'activity',
        plan_expires_at = now() + interval '30 days'
      WHERE id = p_user_id
      RETURNING activity_points, plan, pro_source
      INTO v_points, v_plan, v_pro_source;
      v_auto_promoted := true;
    END IF;
  ELSE
    SELECT activity_points, plan, pro_source
    INTO v_points, v_plan, v_pro_source
    FROM public.profiles
    WHERE id = p_user_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'card_id', v_card_id,
    'ttl_hours', v_effective_ttl,
    'visibility', v_effective_vis,
    'points_added', v_points_added,
    'activity_points', COALESCE(v_points, 0),
    'plan', COALESCE(v_plan, 'free'),
    'pro_source', COALESCE(v_pro_source, 'none'),
    'auto_promoted_pro', v_auto_promoted
  );
END;
$$;

-- =============================================================================
-- RPC 4: react_to_card & cleanup_expired_cards
-- =============================================================================
CREATE OR REPLACE FUNCTION public.react_to_card(
  p_card_id UUID,
  p_emoji TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next JSONB;
BEGIN
  IF p_emoji NOT IN ('heart', 'fire', 'sparkle', 'clap') THEN
    RAISE EXCEPTION 'Invalid emoji key: %', p_emoji;
  END IF;

  UPDATE public.cards
  SET reactions_json = jsonb_set(
    COALESCE(reactions_json, '{"heart":0,"fire":0,"sparkle":0,"clap":0}'::jsonb),
    ARRAY[p_emoji],
    to_jsonb(COALESCE((reactions_json->>p_emoji)::int, 0) + 1)
  )
  WHERE id = p_card_id
  RETURNING reactions_json INTO v_next;

  RETURN COALESCE(v_next, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_cards()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT := 0;
BEGIN
  DELETE FROM public.cards
  WHERE expires_at < now() AND keep_in_archive = false;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- =============================================================================
-- Append: analyze_image_tags RPC & SECURITY INVOKER hardening
-- =============================================================================
CREATE OR REPLACE FUNCTION public.analyze_image_tags(
  p_image_url TEXT,
  p_caption TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_haystack TEXT := lower(COALESCE(p_image_url, '') || ' ' || COALESCE(p_caption, ''));
  v_tags TEXT[];
BEGIN
  IF v_haystack ~ '(nsfw|gore|violence|nude|weapon|explicit|porn)' THEN
    RETURN jsonb_build_object(
      'is_safe', false,
      'suggested_tags', jsonb_build_array('사진')
    );
  END IF;

  SELECT ARRAY(
    SELECT tg.name
    FROM public.tags tg
    WHERE v_haystack LIKE '%' || lower(tg.name) || '%'
       OR (tg.name = '러닝' AND v_haystack ~ '(run|running|jog|한강|페이스|마라톤)')
       OR (tg.name = '헬스' AND v_haystack ~ '(gym|workout|fitness|헬스|운동|웨이트)')
       OR (tg.name = '산책' AND v_haystack ~ '(walk|stroll|park|산책|공원|걷기)')
       OR (tg.name = '요가' AND v_haystack ~ '(yoga|stretch|요가|명상)')
       OR (tg.name = '홈카페' AND v_haystack ~ '(drip|espresso|matcha|드립|원두|브루잉|예가체프)')
       OR (tg.name = '카페투어' AND v_haystack ~ '(cafe|coffee|latte|카페|커피|bakery|1495474472287|1509042239860)')
       OR (tg.name = '자취요리' AND v_haystack ~ '(cook|salad|pasta|요리|포케|집밥|1546069901)')
       OR (tg.name = '야식' AND v_haystack ~ '(ramen|chicken|pizza|야식|치킨|라면|맥주)')
       OR (tg.name = '독서' AND v_haystack ~ '(book|read|에세이|독서|책|완독|1512820790803)')
       OR (tg.name = '다이어리' AND v_haystack ~ '(diary|journal|일기|다이어리|감정|메모)')
       OR (tg.name = '전시회' AND v_haystack ~ '(gallery|museum|전시|갤러리|미술관|1513364776144)')
       OR (tg.name = '사진' AND v_haystack ~ '(photo|camera|film|필름|사진|카메라|스냅)')
       OR (tg.name = '강아지' AND v_haystack ~ '(dog|puppy|강아지|댕댕이)')
       OR (tg.name = '고양이' AND v_haystack ~ '(cat|kitten|고양이|냥이|치즈냥|1514888286974)')
       OR (tg.name = '하늘' AND v_haystack ~ '(sky|sunset|노을|하늘|구름|바다|1507525428034)')
       OR (tg.name = '여행' AND v_haystack ~ '(travel|trip|jeju|제주|여행|바다)')
       OR (tg.name = '코딩' AND v_haystack ~ '(code|coding|dev|코딩|개발|빌드|1498050108023)')
       OR (tg.name = '공부' AND v_haystack ~ '(study|exam|공부|스터디|필기)')
       OR (tg.name = '데스크셋업' AND v_haystack ~ '(desk|keyboard|데스크|책상|조명|모니터)')
       OR (tg.name = '사이드프로젝트' AND v_haystack ~ '(side|project|mvp|사이드|프로덕트)')
    ORDER BY tg.id
    LIMIT 3
  ) INTO v_tags;

  IF v_tags IS NULL OR array_length(v_tags, 1) IS NULL OR array_length(v_tags, 1) = 0 THEN
    v_tags := ARRAY['카페투어', '사진'];
  END IF;

  RETURN jsonb_build_object(
    'is_safe', true,
    'suggested_tags', to_jsonb(v_tags)
  );
END;
$$;

ALTER FUNCTION public.get_daily_curation(UUID, TEXT) SECURITY INVOKER;
ALTER FUNCTION public.record_swipe(UUID, UUID, TEXT, TEXT) SECURITY INVOKER;
ALTER FUNCTION public.publish_card(UUID, TEXT, TEXT, TEXT[], TEXT, INT, BOOLEAN) SECURITY INVOKER;
ALTER FUNCTION public.react_to_card(UUID, TEXT) SECURITY INVOKER;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_cards() FROM PUBLIC, anon, authenticated;
