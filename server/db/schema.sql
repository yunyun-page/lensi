CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text,
  username text,
  avatar_url text,
  native_language varchar(10),
  target_language varchar(10),
  preferred_regions text[] NOT NULL DEFAULT '{}',
  interest_tags text[] NOT NULL DEFAULT '{}',
  streak_count int NOT NULL DEFAULT 0,
  cultural_points int NOT NULL DEFAULT 0,
  last_active_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id),
  image_url text NOT NULL,
  audio_url text,
  key_word varchar(100),
  caption text NOT NULL,
  cultural_tip text,
  culture_tags text[] NOT NULL DEFAULT '{}',
  is_golden_card boolean NOT NULL DEFAULT false,
  daily_anchor varchar(20),
  language_code varchar(10) NOT NULL,
  region_code varchar(30) NOT NULL,
  city_name varchar(50),
  completeness_score int NOT NULL DEFAULT 40,
  bookmark_count int NOT NULL DEFAULT 0,
  thanks_stamp_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gentle_polishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid REFERENCES posts(id),
  author_id uuid REFERENCES users(id),
  is_ai_generated boolean NOT NULL DEFAULT false,
  type varchar(20),
  suggested_expression text,
  nuance_explanation text,
  upvotes int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id),
  post_id uuid REFERENCES posts(id),
  saved_word text NOT NULL,
  saved_sentence text NOT NULL,
  contextual_meaning text,
  mastery_level int NOT NULL DEFAULT 0,
  is_reviewed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE buddy_connections (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  buddy_id uuid REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, buddy_id)
);

CREATE TABLE buddy_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid REFERENCES users(id) ON DELETE CASCADE,
  receiver_id uuid REFERENCES users(id) ON DELETE CASCADE,
  message text NOT NULL,
  shared_word varchar(100) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
