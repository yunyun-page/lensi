-- name: ListTargetedPosts :many
SELECT
  p.id, p.user_id, p.image_url, p.audio_url, p.key_word, p.caption, p.cultural_tip,
  p.culture_tags, p.is_golden_card, p.daily_anchor, p.language_code, p.region_code,
  p.city_name, p.completeness_score, p.bookmark_count, p.thanks_stamp_count, p.created_at,
  u.username, u.avatar_url, u.native_language, u.streak_count
FROM posts p
LEFT JOIN users u ON p.user_id = u.id
WHERE
  ($1::text = '' OR p.language_code = $1)
  AND ($2::text = '' OR p.region_code = $2)
  AND ($3::text = '' OR p.daily_anchor = $3)
ORDER BY
  (CASE WHEN p.is_golden_card THEN 50 ELSE 0 END + p.thanks_stamp_count + p.bookmark_count * 2) DESC,
  p.created_at DESC
LIMIT $4;

-- name: ListGlobalGoldenBestPosts :many
SELECT
  p.id, p.user_id, p.image_url, p.audio_url, p.key_word, p.caption, p.cultural_tip,
  p.culture_tags, p.is_golden_card, p.daily_anchor, p.language_code, p.region_code,
  p.city_name, p.completeness_score, p.bookmark_count, p.thanks_stamp_count, p.created_at,
  u.username, u.avatar_url, u.native_language, u.streak_count
FROM posts p
LEFT JOIN users u ON p.user_id = u.id
WHERE p.is_golden_card = true
ORDER BY p.thanks_stamp_count DESC, p.bookmark_count DESC, p.created_at DESC
LIMIT $1;

-- name: CreatePost :one
INSERT INTO posts (
  user_id, image_url, audio_url, key_word, caption, cultural_tip,
  culture_tags, is_golden_card, daily_anchor, language_code, region_code,
  city_name, completeness_score
) VALUES (
  $1, $2, $3, $4, $5, $6,
  $7, $8, $9, $10, $11,
  $12, $13
)
RETURNING *;

-- name: ListPolishesByPostID :many
SELECT
  gp.id, gp.post_id, gp.author_id, gp.is_ai_generated, gp.type,
  gp.suggested_expression, gp.nuance_explanation, gp.upvotes, gp.created_at,
  COALESCE(u.username, 'Lensi AI Copilot') AS author_username,
  COALESCE(u.avatar_url, '') AS author_avatar_url
FROM gentle_polishes gp
LEFT JOIN users u ON gp.author_id = u.id
WHERE gp.post_id = $1
ORDER BY gp.upvotes DESC, gp.created_at DESC;

-- name: ListPolishesByPostIDs :many
SELECT
  gp.id, gp.post_id, gp.author_id, gp.is_ai_generated, gp.type,
  gp.suggested_expression, gp.nuance_explanation, gp.upvotes, gp.created_at,
  COALESCE(u.username, 'Lensi AI Copilot') AS author_username,
  COALESCE(u.avatar_url, '') AS author_avatar_url
FROM gentle_polishes gp
LEFT JOIN users u ON gp.author_id = u.id
WHERE gp.post_id = ANY($1::uuid[])
ORDER BY gp.upvotes DESC, gp.created_at DESC;

-- name: CreateGentlePolish :one
INSERT INTO gentle_polishes (
  post_id, author_id, is_ai_generated, type, suggested_expression, nuance_explanation
) VALUES (
  $1, $2, $3, $4, $5, $6
)
RETURNING *;

-- name: IncrementUserCulturalPoints :one
UPDATE users
SET cultural_points = cultural_points + $2,
    last_active_at = now()
WHERE id = $1
RETURNING *;

-- name: IncrementPostThanksCount :one
UPDATE posts
SET thanks_stamp_count = thanks_stamp_count + 1
WHERE id = $1
RETURNING *;

-- name: CreateBookmark :one
INSERT INTO bookmarks (
  user_id, post_id, saved_word, saved_sentence, contextual_meaning
) VALUES (
  $1, $2, $3, $4, $5
)
RETURNING *;

-- name: IncrementPostBookmarkCount :one
UPDATE posts
SET bookmark_count = bookmark_count + 1
WHERE id = $1
RETURNING *;

-- name: ListBookmarksByUser :many
SELECT
  b.id, b.user_id, b.post_id, b.saved_word, b.saved_sentence,
  b.contextual_meaning, b.mastery_level, b.is_reviewed, b.created_at,
  COALESCE(p.image_url, '') AS post_image_url,
  COALESCE(p.audio_url, '') AS post_audio_url,
  COALESCE(p.city_name, '') AS post_city_name,
  COALESCE(p.language_code, 'es') AS post_language_code,
  COALESCE(p.cultural_tip, '') AS post_cultural_tip
FROM bookmarks b
LEFT JOIN posts p ON b.post_id = p.id
WHERE b.user_id = $1
ORDER BY b.is_reviewed ASC, b.created_at DESC;

-- name: CompleteStudySession :one
UPDATE users
SET streak_count = streak_count + 1,
    cultural_points = cultural_points + 25,
    last_active_at = now()
WHERE id = $1
RETURNING *;

-- name: MarkBookmarksReviewed :exec
UPDATE bookmarks
SET is_reviewed = true,
    mastery_level = mastery_level + 1
WHERE user_id = $1;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: UpvoteGentlePolish :one
UPDATE gentle_polishes
SET upvotes = COALESCE(upvotes, 0) + 1
WHERE id = $1
RETURNING *;

-- name: DeleteBookmark :exec
DELETE FROM bookmarks
WHERE id = $1 AND user_id = $2;

-- name: DeletePost :exec
DELETE FROM posts
WHERE id = $1 AND user_id = $2;

-- name: UpdateUserProfile :one
UPDATE users
SET username = $2,
    native_language = $3,
    target_language = $4,
    preferred_regions = $5,
    interest_tags = $6,
    last_active_at = now()
WHERE id = $1
RETURNING *;

-- name: ListOtherUsers :many
SELECT * FROM users
WHERE id != $1
ORDER BY streak_count DESC, cultural_points DESC;

-- name: ListConnectedBuddyIDs :many
SELECT buddy_id::text FROM buddy_connections
WHERE user_id = $1
ORDER BY created_at DESC;

-- name: UpdateBookmarkMastery :one
UPDATE bookmarks
SET mastery_level = GREATEST(0, COALESCE(mastery_level, 0) + $3),
    is_reviewed = $4
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: ListBuddyMessages :many
SELECT
  bm.id::text, bm.sender_id::text, bm.receiver_id::text, bm.message,
  COALESCE(bm.shared_word, ''), bm.created_at,
  COALESCE(u.username, 'lensi_buddy') AS sender_username,
  COALESCE(u.avatar_url, '') AS sender_avatar
FROM buddy_messages bm
LEFT JOIN users u ON bm.sender_id = u.id
WHERE (bm.sender_id = $1 AND bm.receiver_id = $2)
   OR (bm.sender_id = $2 AND bm.receiver_id = $1)
ORDER BY bm.created_at ASC;

-- name: CreateBuddyMessage :one
INSERT INTO buddy_messages (
  sender_id, receiver_id, message, shared_word
) VALUES (
  $1, $2, $3, $4
)
RETURNING *;

