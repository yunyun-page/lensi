# Lensi MVP 제품 요구사항 명세서 (PRD) — AI 코딩 에이전트용

> **사용 방법**: 이 문서를 Cursor, Claude Code, Gemini CLI 등의 프로젝트 루트(`PRD.md`)에 저장하고, 하단의 **마일스톤 1 → 5 순서대로** 구현을 지시하세요.

---

## 1. 프로젝트 개요 및 핵심 원칙

**Lensi**는 사용자가 자신의 일상을 사진(이미지 필수)으로 가볍게 공유하고, **N시간 후 자동 삭제되는 휘발성 피드**와 **일일 큐레이션 스와이프**를 통해 취향이 맞는 사람과 연결되는 소셜 앱입니다.

### 반드시 지켜야 할 9대 제품 원칙

1. **가입 시 선택 강요 배제 (Zero-Friction Onboarding)**: 가입 직후 관심사 설문이나 프로필 작성을 강제하지 않습니다. 간편 로그인 후 바로 **첫 휘발성 피드 작성**을 제안하되, `먼저 둘러보기(건너뛰기)`로 즉시 큐레이션 피드를 볼 수 있습니다.
2. **모든 선택지 선택 가능 (Smart Defaults + Full Control)**: 모든 옵션에는 기본값이 미리 적용되어 있으며, 사용자는 언제든 설정이나 업로드 시점에 조작 방식, 공개 범위, 삭제 시간(N시간), 일일 노출 개수, AI 태깅, 광고 노출 여부를 바꿀 수 있습니다.
3. **관대한 무료 선택 + 일정 수준 이상 구독 (Generous Free Tier + Pro)**: 기본 UX(조작 방식, 하루 10장 큐레이션, 6\~24시간 삭제, 기본 공개/비공개)는 무료로 관대하게 제공하고, 일정 수준을 넘는 확장 선택(무제한 큐레이션, 48시간 이상/커스텀 TTL, 세분화 공개 범위, 영구 아카이브 등)에는 구독(`pro`)을 적용합니다.
4. **활동 포인트(활성 지수) 기반 무료 구독 & 과노출 보상**: 피드 업로드·큐레이션 참여·반응 등 활성 지수가 높은 유저는 **활동 포인트가 일정 기준에 도달하면 결제 없이 `pro` 구독 혜택을 무료로 획득**하며, 큐레이션 피드에서 **우선 노출(과노출 부스트) 및 활성 배지** 혜택을 받습니다.
5. **광고 노출 + 영역별 온/오프 + 구독 등급 광고 면제**: 피드, 1:1 메시지, 앱 알림에 광고를 노출하되 사용자가 영역별로 직접 **ON/OFF**할 수 있습니다(알림 광고는 기본 OFF). **`pro` 구독 등급(유료 및 활동 포인트 무료 달성 포함)은 모든 영역의 광고가 자동 면제**됩니다.
6. **이미지 필수 & 업로드 전 다운사이징**: 모든 피드 카드는 최소 1장의 이미지를 포함합니다. 업로드 전 **기기 내에서 가로 최대 1080px, JPEG 품질 0.7로 압축**한 뒤 바이너리로 업로드합니다(Base64 업로드 금지).
7. **AI 자동 태그 + 계층형 태그 알고리즘**: AI가 업로드된 이미지를 분석해 **미리 정의된 계층형 태그 목록** 중 1\~3개를 자동 추천합니다. 유저가 올린 태그(+3점)와 스와이프 반응(+1점 / -0.5점)이 곧 일일 큐레이션 추천 알고리즘이 됩니다.
8. **N시간 후 자동 삭제 + 개인 보관함 유지**: 카드는 `expires_at`이 지나면 타인의 큐레이션 피드에서 즉시 사라지지만, 작성자 본인의 아카이브(`keep_in_archive = true`)에는 계속 남습니다.
9. **스와이프 / 버튼 클릭 모드 선택**: 기본값은 하이브리드(스와이프+버튼 동시 지원)이며, 상단 토글이나 설정에서 `스와이프 전용` 또는 `버튼 전용`으로 전환할 수 있습니다.

---

## 1.5 무료 vs 구독(Pro) 범위 & 활동 포인트 보상 체계

| 선택 영역 | 무료 (Free — 관대한 기본 제공) | 구독 (Pro — 유료 결제 또는 활동 포인트 무료 해금) |
| :--- | :--- | :--- |
| **조작 방식** | `스와이프` / `버튼` / `둘 다` 모두 무료 | (제한 없음) |
| **일일 큐레이션** | 하루 **최대 10장** (`5장`·`10장` 선택 가능) | `20장` 또는 `무제한` 큐레이션 |
| **삭제 시간 (N시간)** | `6시간` / `12시간` / `24시간` 선택 | `48시간` / `72시간` / 커스텀 시간 |
| **공개 범위** | `전체 공개` / `나만 보기` | `내 태그 그룹만` / `연결된 사람만` 정밀 지정 |
| **일일 업로드 & 아카이브** | 하루 1\~2장 업로드 + 최근 30일 아카이브 열람 | 다중 업로드 + **만료 기록 영구 아카이브** |
| **광고 노출 & 온/오프** | 피드·1:1 채팅·앱 알림 광고 노출 (**설정에서 영역별 ON/OFF 가능**) | **모든 영역 광고 100% 면제** (피드·채팅·알림 광고 비노출) |
| **피드 노출 가중치** | 기본 노출 | **활성 지수 비례 과노출(큐레이션 상단 우선 배치) + 활성 배지** |

### 활동 포인트 적립 및 보상 규칙 (예시)
- **일상 카드 업로드**: `+10 pt` (어뷰징 방지를 위해 하루 최대 2회 적립)
- **큐레이션 스와이프/반응**: `+5 pt` (한 줄 댓글 포함 시 `+8 pt`, 일일 상한 설정 가능)
- **연속 활동 스트릭 (7일)**: 보너스 `+20 pt`
- **보상 발동**:
  1. **무료 구독 해금**: 누적 포인트가 **300 pt**에 도달하면 자동으로 `plan = 'pro'`, `pro_source = 'activity'`, `plan_expires_at = now() + 30 days` 부여 (300 pt 차감 후 다음 달 재도전 가능).
  2. **과노출(부스트) 혜택**: `activity_points`가 높거나 `pro` 등급인 작성자의 카드는 `get_daily_curation` 정렬 시 **부스트 점수**를 받아 다른 유저들의 일일 큐레이션에 더 많이·먼저 노출됩니다.

---

## 2. 권장 기술 스택 (AI 구현 최적화)

* **프론트엔드**: Expo (React Native + TypeScript) 또는 Next.js (App Router + Tailwind CSS + TypeScript)
* **클라이언트 이미지 다운사이징**:
  * 모바일(Expo): `expo-image-picker` + `expo-image-manipulator` (`1080px`, `compress: 0.7`, `SaveFormat.JPEG`)
  * 웹(Next.js): `browser-image-compression` (`maxWidthOrHeight: 1080`, `initialQuality: 0.7`)
* **백엔드 & 인프라**: Supabase (Auth, PostgreSQL, Storage `feed-images` 버킷, Edge Functions, Realtime)
* **AI 비전 태깅**: 경량 멀티모달 모델 (예: `gemini-3.1-flash-lite` 또는 `gpt-4.1-nano` / `gpt-4o-mini`)
* **결제 & 광고 연동**:
  * 구독 결제: RevenueCat (모바일 인앱결제) 또는 Stripe (웹 구독)
  * 광고 SDK: Google AdMob / AdSense 또는 자체 스폰서 카드(`sponsored_cards`)

---

## 3. 데이터베이스 스키마 (PostgreSQL / Supabase)

```sql
-- 1. 사용자 프로필, 구독·활동 포인트 및 개인 설정
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL DEFAULT 'Lensi User',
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

-- 신규 Auth 유저 가입 시 profiles 자동 생성 트리거 (설문 없음)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. 계층형 태그 (상위 그룹 + 하위 태그)
CREATE TABLE tags (
  id SERIAL PRIMARY KEY,
  parent_group TEXT NOT NULL,
  name TEXT UNIQUE NOT NULL
);

INSERT INTO tags (parent_group, name) VALUES
  ('운동·루틴', '러닝'), ('운동·루틴', '헬스'), ('운동·루틴', '산책'), ('운동·루틴', '요가'),
  ('카페·일상', '홈카페'), ('카페·일상', '카페투어'), ('카페·일상', '자취요리'), ('카페·일상', '야식'),
  ('기록·취미', '독서'), ('기록·취미', '다이어리'), ('기록·취미', '전시회'), ('기록·취미', '사진'),
  ('반려·자연', '강아지'), ('반려·자연', '고양이'), ('반려·자연', '하늘'), ('반려·자연', '여행'),
  ('작업·성장', '코딩'), ('작업·성장', '공부'), ('작업·성장', '데스크셋업'), ('작업·성장', '사이드프로젝트');

-- 3. 휘발성 이미지 카드 (이미지 필수)
CREATE TABLE cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  caption TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'group', 'connections', 'private')),
  expires_at TIMESTAMPTZ NOT NULL,
  keep_in_archive BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_cards_active ON cards (expires_at, visibility);

-- 4. 카드-태그 매핑
CREATE TABLE card_tags (
  card_id UUID REFERENCES cards(id) ON DELETE CASCADE,
  tag_id INT REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, tag_id)
);

-- 5. 스와이프(또는 버튼) 기록 & 태그 알고리즘 점수표
CREATE TABLE swipes (
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  card_id UUID REFERENCES cards(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('like', 'pass')),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_id)
);

CREATE TABLE user_tag_scores (
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  tag_id INT REFERENCES tags(id) ON DELETE CASCADE,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tag_id)
);

-- 6. 상호 공감 매칭 & 1:1 채팅
CREATE TABLE matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  user_b UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  origin_card_id UUID REFERENCES cards(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_a, user_b)
);

CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 4. 핵심 API / Edge Function / RPC 명세

### 4.1 AI 이미지 분석 (`POST /functions/v1/analyze-image`)
- **입력**: 다운사이징된 이미지 URL 또는 FormData, `tags` 테이블의 허용 태그 목록
- **AI 프롬프트 지침**:
  - 반드시 제공된 `tags` 목록 내에서만 가장 잘 어울리는 태그 1\~3개를 선택할 것 (새 태그 임의 생성 금지).
  - 부적절한 이미지(NSFW/폭력 등) 여부를 `is_safe: boolean`으로 함께 반환할 것.
- **출력 JSON**:
  ```json
  {
    "is_safe": true,
    "suggested_tags": ["홈카페", "카페투어"]
  }
  ```

### 4.2 카드 발행 (`POST /rest/v1/cards` + 권한/포인트/태그 점수 반영)
1. 클라이언트에서 1080px JPEG(품질 0.7)로 압축 후 Storage(`feed-images/{user_id}/{uuid}.jpg`)에 업로드.
2. **구독 한도 검증**: `plan = 'free'`인 경우 `ttl_hours <= 24`, `visibility IN ('public', 'private')`만 허용.
3. `expires_at = now() + interval '{ttl_hours} hours'` 계산 후 `cards` 및 `card_tags` 저장.
4. 작성자의 `user_tag_scores`에 선택된 태그별 **+3점** 가산, `profiles.activity_points`에 **+10 pt** 적립 (300 pt 도달 시 자동 `pro` 승급).

### 4.3 일일 큐레이션 조회 (`RPC: get_daily_curation(p_user_id, p_group_filter)`)
- **기본 필터**: `cards.expires_at > now()`, `cards.user_id <> p_user_id`, 이미 `swipes`에 기록된 카드 제외.
- **구독 한도**: `plan = 'free'`인 경우 `daily_limit` 상한을 최대 **10장**으로 제한 (`pro`는 20장 또는 무제한).
- **공개 범위(`visibility`) 필터**: `'public'`(모두), `'connections'`(매칭 상대), `'group'`(동일 상위 그룹 관심사 유저), `'private'`(비노출).
- **과노출 부스트 & 배분 규칙**:
  - `feed_mode = 'algorithm'`이면 **상위 태그 점수 카드 70% + 탐색 카드 30%** 비율로 추출.
  - 정렬 시 카드 작성자의 `activity_points` 및 `plan = 'pro'` 여부에 따라 **노출 가중치(Boost)**를 더해 활성 유저의 카드가 큐레이션 상단에 우선 노출되도록 처리.

### 4.4 스와이프/버튼 액션 및 매칭 (`RPC: record_swipe(p_user_id, p_card_id, p_action, p_comment)`)
1. `swipes` 테이블에 `like` 또는 `pass` 저장.
2. 카드에 연결된 모든 `tag_id`에 대해 `user_tag_scores` 갱신 (`like`: **+1.0**, `pass`: **-0.5**).
3. 활동 유저 포인트 `activity_points` **+5 pt** (댓글 포함 시 **+8 pt**) 적립 및 300 pt 도달 시 자동 `pro` 승급 체크.
4. `p_action = 'like'`인 경우, 카드 작성자가 과거에 내 카드를 `like`한 기록이 있는지 확인해 상호 `like` 시 `matches` 레코드 생성.

### 4.5 광고 노출 및 면제 판별 (`shouldShowAd(profile, slot)`)
```ts
export function shouldShowAd(profile: Profile, slot: 'feed_enabled' | 'chat_enabled' | 'push_enabled'): boolean {
  if (profile.plan === 'pro') return false; // 유료 및 활동 포인트 Pro 모두 광고 면제
  return profile.preferences?.ads?.[slot] ?? (slot !== 'push_enabled');
}
```

---

## 5. 화면 목록 및 3탭 구조

### 하단 탭 바 (3개 고정)
1. **오늘 (홈)**: 일일 큐레이션 카드 스택 + 상단 상위 태그 그룹 필터 + 우측 상단 조작 모드 토글 + (조건부) 피드 스폰서 카드 + 활성 유저 카드 배지
2. **+ 올리기 (중앙 강조)**: 이미지 선택 → 자동 다운사이징 → AI 태그 추천 칩 선택/수정 → 공개 범위 & 삭제 시간(N시간) 확인 후 발행 (Pro 전용 옵션은 잠금 배지 또는 "활동 포인트로 무료 해금" 안내)
3. **연결 · 내 기록**: `1:1 채팅`(조건부 광고 배너), `내 보관함(아카이브)`, `활동 포인트 현황 & 설정(preferences · 광고 ON/OFF · 구독 관리)` 전환

### 전체 화면 6종
1. **간편 로그인**: 소셜/이메일 로그인 (설문 없음)
2. **첫 휘발성 피드 작성**: 가입 직후 노출, 상단 `먼저 둘러보기` 제공
3. **오늘의 큐레이션 (홈)**: 남은 시간(`21h left`) 배지, 활성 크리에이터 배지, 태그 필터, 스와이프/버튼 하이브리드 UI
4. **카드 상세·반응**: 이모지 리액션, 짧은 한 줄 댓글, 신고/차단
5. **연결 & 1:1 채팅**: 매칭 기준 카드 썸네일 + Supabase Realtime 채팅 + (무료·ON 시) 슬림 광고 배너
6. **내 보관함·설정**: 내 카드 아카이브 + **내 활동 포인트 게이지(Pro 무료 해금 진행률)** + `preferences` 편집 + 영역별 광고 ON/OFF 토글 + Lensi Pro Paywall 모달

---

## 6. AI 에이전트 단계별 구현 지시 순서 (Milestones)

- **Milestone 1 (DB & Auth)**: 위 SQL 스키마(`plan`, `pro_source`, `activity_points`, `preferences.ads` 포함)와 RLS 정책을 Supabase에 적용한다.
- **Milestone 2 (이미지 다운사이징 & 업로드)**: 기기 내 1080px JPEG(0.7) 리사이징 유틸리티와 `analyze-image` Edge Function을 연동해 업로드 화면(포인트 +10 pt 적립 포함)을 완성한다.
- **Milestone 3 (일일 큐레이션 & 과노출·조작 모드)**: `get_daily_curation` RPC(작성자 활성 지수 부스트 포함)와 `record_swipe` RPC(포인트 적립 및 300 pt 자동 Pro 승급 포함)를 연결한다.
- **Milestone 4 (매칭·실시간 채팅·보관함)**: 매칭 축하 모달, Supabase Realtime 채팅, 본인 만료 카드 아카이브 화면을 구현한다.
- **Milestone 5 (구독 한도·광고 온오프·안전장치)**: `preferences` 설정, 활동 포인트 진행률 UI, Paywall 모달, `shouldShowAd` 기반 광고 ON/OFF 토글(Pro 면제), 신고·차단 및 만료 스토리지 정리 배치(`pg_cron`)를 추가한다.