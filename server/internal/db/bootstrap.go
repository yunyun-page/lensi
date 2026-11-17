package db

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// EnsureSchemaAndSeed creates core Lensi tables, triggers, indexes, and initial seed rows
// idempotently on startup when connected to a fresh PostgreSQL database.
func EnsureSchemaAndSeed(ctx context.Context, pool *pgxpool.Pool) error {
	const ddlAndSeed = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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

CREATE OR REPLACE FUNCTION public.compute_post_golden_card()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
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

CREATE TABLE IF NOT EXISTS public.buddy_connections (
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  buddy_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, buddy_id)
);

CREATE TABLE IF NOT EXISTS public.buddy_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  receiver_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  message text NOT NULL,
  shared_word varchar(100) DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.buddy_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regprocedure('auth.uid()') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_connections' AND policyname = 'buddy_connections_select_own'
    ) THEN
      CREATE POLICY "buddy_connections_select_own"
        ON public.buddy_connections FOR SELECT
        USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_connections' AND policyname = 'buddy_connections_insert_own'
    ) THEN
      CREATE POLICY "buddy_connections_insert_own"
        ON public.buddy_connections FOR INSERT
        WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_connections' AND policyname = 'buddy_connections_delete_own'
    ) THEN
      CREATE POLICY "buddy_connections_delete_own"
        ON public.buddy_connections FOR DELETE
        USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_messages' AND policyname = 'buddy_messages_select_own'
    ) THEN
      CREATE POLICY "buddy_messages_select_own"
        ON public.buddy_messages FOR SELECT
        USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_messages' AND policyname = 'buddy_messages_insert_own'
    ) THEN
      CREATE POLICY "buddy_messages_insert_own"
        ON public.buddy_messages FOR INSERT
        WITH CHECK (auth.uid() = sender_id);
    END IF;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_posts_lang_region ON public.posts(language_code, region_code);
CREATE INDEX IF NOT EXISTS idx_posts_golden_thanks ON public.posts(is_golden_card, thanks_stamp_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_anchor ON public.posts(daily_anchor);
CREATE INDEX IF NOT EXISTS idx_gentle_polishes_post_id ON public.gentle_polishes(post_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON public.bookmarks(user_id);
CREATE INDEX IF NOT EXISTS idx_buddy_connections_user_id ON public.buddy_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_buddy_messages_pair ON public.buddy_messages(sender_id, receiver_id, created_at DESC);

INSERT INTO public.users (
  id, email, username, avatar_url, native_language, target_language,
  preferred_regions, interest_tags, streak_count, cultural_points, last_active_at
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'jihoon@lensi.app',
    'jihoon_seoul',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
    'ko',
    'es',
    ARRAY['east-asia', 'mediterranean', 'latin-america'],
    ARRAY['StreetFood', 'NightWalk', 'CafeCulture', 'Untranslatable'],
    7,
    340,
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'haruka@lensi.app',
    'haruka_tokyo',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&auto=format&fit=crop&q=80',
    'ja',
    'ko',
    ARRAY['east-asia', 'nordic'],
    ARRAY['Nature', 'MorningRoutine', 'Untranslatable', 'Photography'],
    12,
    520,
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'mateo@lensi.app',
    'mateo_madrid',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
    'es',
    'ko',
    ARRAY['mediterranean', 'east-asia'],
    ARRAY['TableTalk', 'Coffee', 'Tapas', 'SlowLiving'],
    9,
    410,
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'astrid@lensi.app',
    'astrid_stockholm',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=200&auto=format&fit=crop&q=80',
    'sv',
    'ja',
    ARRAY['nordic', 'east-asia'],
    ARRAY['Fika', 'Bakery', 'CozyHome', 'WinterLife'],
    15,
    610,
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111105',
    'valeria@lensi.app',
    'valeria_oaxaca',
    'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=200&auto=format&fit=crop&q=80',
    'es',
    'en',
    ARRAY['latin-america', 'mediterranean'],
    ARRAY['FamilyRecipe', 'RainyNight', 'SoulFood', 'Untranslatable'],
    6,
    290,
    now()
  ),
  (
    '11111111-1111-4111-8111-111111111106',
    'lucas@lensi.app',
    'lucas_rio',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
    'pt',
    'ko',
    ARRAY['latin-america', 'east-asia'],
    ARRAY['Sunset', 'Music', 'BeachLife'],
    4,
    180,
    now()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.posts (
  id, user_id, image_url, audio_url, key_word, caption, cultural_tip,
  culture_tags, is_golden_card, daily_anchor, language_code, region_code,
  city_name, completeness_score, bookmark_count, thanks_stamp_count, created_at
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/ko-bungeoppang-siwonhada.mp3',
    '붕어빵 & 시원하다',
    '퇴근길 칼바람 맞으며 먹는 갓 구운 붕어빵과 뜨거운 어묵 국물 한 모금, 진짜 속이 시원하다!',
    '한국어에서 ''시원하다(Siwon-hada)''는 차가울 때만 쓰는 말이 아니에요! 추운 겨울 뜨거운 어묵 국물을 마시거나 뜨거운 온천에 들어갔을 때 속이 뻥 뚫리고 개운해지는 감각도 ''시원하다''고 표현한답니다. 겨울마다 붕어빵 포장마차 위치를 공유하는 ''붕세권(붕어빵+역세권)'' 문화도 한국의 귀여운 겨울 풍경이에요.',
    ARRAY['#붕세권', '#시원하다의비밀', '#한국겨울간식', '#퇴근길포장마차'],
    true,
    'evening',
    'ko',
    'east-asia',
    'Seoul, Korea',
    100,
    48,
    92,
    now() - interval '1 hour'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111102',
    'https://images.unsplash.com/photo-1448375240586-882707db888b?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/ja-komorebi-morning.mp3',
    '木漏れ日 (코모레비)',
    '朝の代々木公園を散歩中、木々の葉の間から揺れながら差し込む木漏れ日に心が洗われました。',
    '''코모레비(木漏れ日, Komorebi)''는 나무(木) 사이로 새어(漏れ) 비치는 햇빛(日)만을 부르는 일본 고유어예요. 다른 언어로는 한 단어로 번역하기 어렵지만, 흔들리는 나뭇잎과 빛이 만드는 단 한 번뿐인 찰나의 풍경을 소중히 여기는 일본의 미의식이 담겨 있어요.',
    ARRAY['#번역불가능한단어', '#코모레비', '#도쿄아침산책', '#일본감성어휘'],
    true,
    'untranslatable',
    'ja',
    'east-asia',
    'Tokyo, Japan',
    100,
    64,
    118,
    now() - interval '2 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111103',
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/es-sobremesa-madrid.mp3',
    'Sobremesa (소브레메사)',
    'Dos horas después de terminar la paella y seguimos en la mesa con café y risas. ¡La sobremesa es sagrada!',
    '스페인어 ''Sobremesa(소브레메사)''는 직역하면 ''식탁(mesa) 위(sobre)''라는 뜻이지만, 식사를 다 마친 뒤에도 자리를 뜨지 않고 커피나 디저트를 곁들이며 1~2시간씩 대화를 이어가는 문화를 뜻해요. 스페인에서는 식사 자체보다 이 소브레메사 시간을 진정한 교감의 시간으로 여긴답니다!',
    ARRAY['#Sobremesa', '#스페인식탁문화', '#슬로라이프', '#지중해오후'],
    true,
    'lunch',
    'es',
    'mediterranean',
    'Madrid, Spain',
    100,
    53,
    105,
    now() - interval '3 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111104',
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/sv-fika-stockholm.mp3',
    'Fika (피카)',
    'Klockan är tio och hela kontoret stannar upp för morgonfika med nybakade kanelbullar.',
    '스웨덴의 ''Fika(피카)''는 단순히 커피를 마시는 행위가 아니라, 바쁜 일상 속에서 의도적으로 속도를 늦추고 카다멈·시나몬 번(Kanelbulle)과 함께 동료·친구와 안부를 나누는 필수적인 사회적 리추얼이에요. 동사로도 쓰여서 "Ska vi fika?(우리 피카 할래?)"라고 자주 인사해요.',
    ARRAY['#FikaTime', '#북유럽모닝루틴', '#시나몬번', '#라곰라이프'],
    true,
    'morning',
    'sv',
    'nordic',
    'Stockholm, Sweden',
    100,
    39,
    84,
    now() - interval '4 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    '11111111-1111-4111-8111-111111111105',
    'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/es-apapachar-oaxaca.mp3',
    'Apapachar (아파파차르)',
    'En una noche lluviosa en Oaxaca, un chocolate caliente de la abuela te apapacha el alma.',
    '멕시코 스페인어에서 가장 다정한 단어 중 하나인 ''Apapachar''는 고대 나와틀어(Nahuatl)에서 유래했으며, ''영혼으로 다정하게 쓰다듬고 안아주다''라는 뜻을 담고 있어요. 힘든 하루 끝에 누군가 건네는 따뜻한 핫초코나 진심 어린 위로가 마음을 녹여줄 때 꼭 써보세요.',
    ARRAY['#Apapachar', '#영혼의포옹', '#라틴아메리카감성', '#밤의위로'],
    true,
    'night',
    'es',
    'latin-america',
    'Oaxaca, Mexico',
    100,
    44,
    79,
    now() - interval '5 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111106',
    'https://images.unsplash.com/photo-1483729558449-99ef09a8c325?w=900&auto=format&fit=crop&q=80',
    'https://cdn.lensi.app/voices/pt-saudade-rio.mp3',
    'Saudade (사우다지)',
    'Olhando o pôr do sol em Ipanema e sentindo aquela saudade boa dos amigos que estão longe.',
    NULL,
    ARRAY['#Saudade', '#이파네마노을', '#그리움'],
    false,
    'evening',
    'pt',
    'latin-america',
    'Rio de Janeiro, Brazil',
    70,
    19,
    31,
    now() - interval '6 hours'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.gentle_polishes (
  id, post_id, author_id, is_ai_generated, type, suggested_expression, nuance_explanation, upvotes
)
VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111102',
    false,
    'community_note',
    '팥붕(단팥 붕어빵) vs 슈붕(슈크림 붕어빵) 논쟁!',
    '한국 친구들과 친해지고 싶다면 "팥붕파예요, 슈붕파예요?"라고 물어보세요! 붕어빵 속에 단팥을 선호하는지 달콤한 커스터드 크림을 선호하는지 묻는 유쾌한 아이스브레이킹 질문이랍니다.',
    27
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111105',
    false,
    'polish',
    '¡La sobremesa de los domingos no se perdona!',
    '원문도 아주 자연스럽지만, 스페인 현지에서는 일요일 점심 식사 후의 긴 소브레메사를 두고 "no se perdona (절대 건너뛸 수 없지!)"라는 관용 표현을 정말 자주 써요.',
    19
  ),
  (
    '33333333-3333-4333-8333-333333333303',
    '22222222-2222-4222-8222-222222222202',
    NULL,
    true,
    'community_note',
    '心が洗われる (마음이 씻기듯 정화되다)',
    '본문에 쓰인 "心が洗われました"는 아름다운 자연이나 예술을 마주했을 때 마음의 먼지가 씻겨 내려가듯 맑고 평온해지는 감정을 표현하는 고급 일본어 관용구입니다.',
    34
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookmarks (
  id, user_id, post_id, saved_word, saved_sentence, contextual_meaning, mastery_level, is_reviewed
)
VALUES
  (
    '44444444-4444-4444-8444-444444444401',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222203',
    'Sobremesa',
    'Dos horas después de terminar la paella y seguimos en la mesa con café y risas. ¡La sobremesa es sagrada!',
    '식사 후에도 식탁을 떠나지 않고 커피나 대화를 나누며 여운을 즐기는 스페인·라틴 문화의 시간',
    2,
    false
  ),
  (
    '44444444-4444-4444-8444-444444444402',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222202',
    '木漏れ日 (Komorebi)',
    '朝の代々木公園を散歩中、木々の葉の間から揺れながら差し込む木漏れ日に心が洗われました。',
    '숲이나 가로수 나뭇잎 사이로 반짝이며 스며드는 햇살을 뜻하는 일본 고유어',
    1,
    false
  ),
  (
    '44444444-4444-4444-8444-444444444403',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222205',
    'Apapachar',
    'En una noche lluviosa en Oaxaca, un chocolate caliente de la abuela te apapacha el alma.',
    '영혼으로 다정하게 안아주다, 따뜻한 음식이나 온기로 마음을 위로하다 (멕시코 스페인어)',
    1,
    false
  ),
  (
    '44444444-4444-4444-8444-444444444404',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222204',
    'Fika',
    'Klockan är tio och hela kontoret stannar upp för morgonfika med nybakade kanelbullar.',
    '하던 일을 잠시 멈추고 달콤한 베이커리와 커피를 곁들이며 여유와 대화를 나누는 스웨덴의 휴식 문화',
    3,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.buddy_messages (
  id, sender_id, receiver_id, message, shared_word, created_at
)
VALUES
  (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111103',
    '11111111-1111-4111-8111-111111111101',
    '¡Hola Jihoon! 서울의 겨울 포장마차 어묵 국물 사진 정말 따뜻해 보여요. 마드리드에서는 오후 햇살 아래 Sobremesa를 즐기는 중이에요!',
    'Sobremesa',
    now() - interval '2 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    '11111111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111101',
    '지훈님 안녕하세요! ''시원하다''가 뜨거운 국물에도 쓰인다는 문화 팁 정말 흥미로웠어요. 도쿄는 오늘 木漏れ日가 아주 맑아요 🌿',
    '木漏れ日 (Komorebi)',
    now() - interval '50 minutes'
  )
ON CONFLICT (id) DO NOTHING;
`
	_, err := pool.Exec(ctx, ddlAndSeed)
	return err
}
