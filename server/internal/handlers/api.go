package handlers

import (
	"fmt"
	"net/http"
	"sort"
	"strings"

	"github.com/labstack/echo/v4"

	"lensi-server/internal/ai"
	"lensi-server/internal/db"
)

const DefaultDemoUserID = "11111111-1111-4111-8111-111111111101"

type Handler struct {
	queries   *db.Queries
	aiService *ai.Service
}

func NewHandler(queries *db.Queries, aiService *ai.Service) *Handler {
	return &Handler{
		queries:   queries,
		aiService: aiService,
	}
}

func (h *Handler) RegisterRoutes(e *echo.Echo) {
	v1 := e.Group("/api/v1")

	v1.GET("/health", h.HealthCheck)
	v1.GET("/posts", h.GetPosts)
	v1.POST("/posts", h.CreatePost)
	v1.POST("/ai/cultural-copilot", h.CulturalCopilot)
	v1.POST("/ai/contextual-translate", h.ContextualTranslate)
	v1.GET("/posts/:id/polishes", h.GetPostPolishes)
	v1.POST("/posts/:id/polishes", h.CreatePostPolish)
	v1.POST("/posts/:id/thanks", h.SendThanksStamp)
	v1.GET("/bookmarks", h.GetBookmarks)
	v1.POST("/bookmarks", h.CreateBookmark)
	v1.GET("/study/quiz", h.GetStudyQuiz)
	v1.POST("/study/complete", h.CompleteStudy)
	v1.GET("/profile", h.GetProfile)
}

func (h *Handler) HealthCheck(c echo.Context) error {
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status":  "ok",
		"service": "lensi-server",
		"version": "1.0.0",
	})
}

// GET /api/v1/posts
// Query params: language, region, anchor, mode (default: 'smart_mix')
// Implements 8:2 Smart Mix logic (80% targeted language/region + 20% global Golden Card best)
func (h *Handler) GetPosts(c echo.Context) error {
	ctx := c.Request().Context()
	language := strings.TrimSpace(c.QueryParam("language"))
	region := strings.TrimSpace(c.QueryParam("region"))
	anchor := strings.TrimSpace(c.QueryParam("anchor"))
	mode := strings.TrimSpace(c.QueryParam("mode"))
	if mode == "" {
		mode = "smart_mix"
	}
	if region == "all" || region == "global" {
		region = ""
	}
	if language == "all" {
		language = ""
	}
	if anchor == "all" {
		anchor = ""
	}

	targeted, err := h.queries.ListTargetedPosts(ctx, db.ListTargetedPostsParams{
		LanguageCode: language,
		RegionCode:   region,
		DailyAnchor:  anchor,
		Limit:        16, // 80% pool
	})
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}

	merged := make([]db.FeedPostRow, 0, len(targeted)+4)
	seen := make(map[string]bool)

	for _, p := range targeted {
		seen[p.ID] = true
		merged = append(merged, p)
	}

	globalGoldenCount := 0
	if mode == "smart_mix" {
		globalGolden, err := h.queries.ListGlobalGoldenBestPosts(ctx, 8)
		if err == nil {
			// Target 8:2 ratio: for every 4 targeted posts (80%), inject 1 global golden card (20%)
			desiredGlobal := (len(targeted) + 3) / 4
			if desiredGlobal < 1 {
				desiredGlobal = 2
			}
			for _, gp := range globalGolden {
				if globalGoldenCount >= desiredGlobal {
					break
				}
				if !seen[gp.ID] {
					seen[gp.ID] = true
					gp.SmartMixSource = "global_golden_20"
					merged = append(merged, gp)
					globalGoldenCount++
				}
			}
		}
	}

	// Sort with Golden Card exposure weight + Smart Mix score
	sort.SliceStable(merged, func(i, j int) bool {
		scoreI := int(merged[i].ThanksStampCount) + int(merged[i].BookmarkCount)*2
		if merged[i].IsGoldenCard {
			scoreI += 60 // Golden Card exposure boost
		}
		if merged[i].SmartMixSource == "targeted_80" {
			scoreI += 25
		}

		scoreJ := int(merged[j].ThanksStampCount) + int(merged[j].BookmarkCount)*2
		if merged[j].IsGoldenCard {
			scoreJ += 60
		}
		if merged[j].SmartMixSource == "targeted_80" {
			scoreJ += 25
		}
		return scoreI > scoreJ
	})

	postIDs := make([]string, 0, len(merged))
	for idx := range merged {
		merged[idx].Polishes = []db.GentlePolish{}
		postIDs = append(postIDs, merged[idx].ID)
	}
	if allPolishes, err := h.queries.ListPolishesByPostIDs(ctx, postIDs); err == nil {
		byPost := make(map[string][]db.GentlePolish, len(merged))
		for _, pol := range allPolishes {
			byPost[pol.PostID] = append(byPost[pol.PostID], pol)
		}
		for idx := range merged {
			if list, ok := byPost[merged[idx].ID]; ok {
				merged[idx].Polishes = list
			}
		}
	}

	return c.JSON(http.StatusOK, map[string]interface{}{
		"posts": merged,
		"smart_mix_meta": map[string]interface{}{
			"mode":                 mode,
			"ratio":                "80:20",
			"targeted_count":       len(targeted),
			"global_golden_count":  globalGoldenCount,
			"total_count":          len(merged),
			"golden_boost_applied": true,
		},
	})
}

type CreatePostRequest struct {
	UserID       string   `json:"user_id"`
	ImageUrl     string   `json:"image_url"`
	AudioUrl     *string  `json:"audio_url"`
	KeyWord      string   `json:"key_word"`
	Caption      string   `json:"caption"`
	CulturalTip  *string  `json:"cultural_tip"`
	CultureTags  []string `json:"culture_tags"`
	DailyAnchor  string   `json:"daily_anchor"`
	LanguageCode string   `json:"language_code"`
	RegionCode   string   `json:"region_code"`
	CityName     string   `json:"city_name"`
}

// POST /api/v1/posts
// Saves 3-slot data and automatically sets is_golden_card = true & completeness_score = 100 if cultural_tip is non-empty
func (h *Handler) CreatePost(c echo.Context) error {
	ctx := c.Request().Context()
	var req CreatePostRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid request payload"})
	}

	if req.UserID == "" {
		req.UserID = DefaultDemoUserID
	}
	if req.ImageUrl == "" {
		req.ImageUrl = "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=900&auto=format&fit=crop&q=80"
	}
	if req.LanguageCode == "" {
		req.LanguageCode = "ko"
	}
	if req.RegionCode == "" {
		req.RegionCode = "east-asia"
	}
	if req.DailyAnchor == "" {
		req.DailyAnchor = "evening"
	}
	if req.CityName == "" {
		req.CityName = "Seoul, Korea"
	}
	if req.CultureTags == nil {
		req.CultureTags = []string{}
	}

	isGoldenCard := false
	var completenessScore int32 = 40
	if req.KeyWord != "" && req.Caption != "" {
		completenessScore = 70
	}
	if req.CulturalTip != nil && strings.TrimSpace(*req.CulturalTip) != "" {
		isGoldenCard = true
		completenessScore = 100
	}

	created, err := h.queries.CreatePost(ctx, db.CreatePostParams{
		UserID:            req.UserID,
		ImageUrl:          req.ImageUrl,
		AudioUrl:          req.AudioUrl,
		KeyWord:           req.KeyWord,
		Caption:           req.Caption,
		CulturalTip:       req.CulturalTip,
		CultureTags:       req.CultureTags,
		IsGoldenCard:      isGoldenCard,
		DailyAnchor:       req.DailyAnchor,
		LanguageCode:      req.LanguageCode,
		RegionCode:        req.RegionCode,
		CityName:          req.CityName,
		CompletenessScore: completenessScore,
	})
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}

	if isGoldenCard {
		_, _ = h.queries.IncrementUserCulturalPoints(ctx, req.UserID, 30)
	} else {
		_, _ = h.queries.IncrementUserCulturalPoints(ctx, req.UserID, 10)
	}

	return c.JSON(http.StatusCreated, map[string]interface{}{
		"post":               created,
		"is_golden_card":     created.IsGoldenCard,
		"completeness_score": created.CompletenessScore,
		"message":            "라이프 카드가 성공적으로 발행되었습니다!",
	})
}

// POST /api/v1/ai/cultural-copilot
func (h *Handler) CulturalCopilot(c echo.Context) error {
	ctx := c.Request().Context()
	var req ai.CulturalCopilotRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	resp, err := h.aiService.GenerateCulturalTip(ctx, req)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, resp)
}

// POST /api/v1/ai/contextual-translate
func (h *Handler) ContextualTranslate(c echo.Context) error {
	ctx := c.Request().Context()
	var req ai.ContextualTranslateRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if req.TargetLanguage == "" {
		req.TargetLanguage = "ko"
	}
	resp, err := h.aiService.ContextualTranslate(ctx, req)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, resp)
}

// GET /api/v1/posts/:id/polishes
func (h *Handler) GetPostPolishes(c echo.Context) error {
	ctx := c.Request().Context()
	postID := c.Param("id")
	polishes, err := h.queries.ListPolishesByPostID(ctx, postID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"polishes": polishes,
	})
}

type CreatePolishRequest struct {
	AuthorID            string `json:"author_id"`
	IsAiGenerated       bool   `json:"is_ai_generated"`
	Type                string `json:"type"` // 'polish' | 'community_note' | 'question_preset'
	SuggestedExpression string `json:"suggested_expression"`
	NuanceExplanation   string `json:"nuance_explanation"`
}

// POST /api/v1/posts/:id/polishes
func (h *Handler) CreatePostPolish(c echo.Context) error {
	ctx := c.Request().Context()
	postID := c.Param("id")
	var req CreatePolishRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if strings.TrimSpace(req.SuggestedExpression) == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "suggested_expression is required"})
	}
	if req.AuthorID == "" && !req.IsAiGenerated {
		req.AuthorID = DefaultDemoUserID
	}
	if req.Type == "" {
		req.Type = "polish"
	}

	created, err := h.queries.CreateGentlePolish(ctx, db.CreateGentlePolishParams{
		PostID:              postID,
		AuthorID:            req.AuthorID,
		IsAiGenerated:       req.IsAiGenerated,
		Type:                req.Type,
		SuggestedExpression: req.SuggestedExpression,
		NuanceExplanation:   req.NuanceExplanation,
	})
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}

	var updatedPoints int32 = 0
	if req.AuthorID != "" {
		if user, err := h.queries.IncrementUserCulturalPoints(ctx, req.AuthorID, 15); err == nil {
			updatedPoints = user.CulturalPoints
		}
	}

	return c.JSON(http.StatusCreated, map[string]interface{}{
		"polish":                 created,
		"author_cultural_points": updatedPoints,
		"points_awarded":         15,
	})
}

// POST /api/v1/posts/:id/thanks
func (h *Handler) SendThanksStamp(c echo.Context) error {
	ctx := c.Request().Context()
	postID := c.Param("id")
	updatedPost, err := h.queries.IncrementPostThanksCount(ctx, postID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	if updatedPost.UserID != "" {
		_, _ = h.queries.IncrementUserCulturalPoints(ctx, updatedPost.UserID, 5)
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"post_id":            updatedPost.ID,
		"thanks_stamp_count": updatedPost.ThanksStampCount,
	})
}

// GET /api/v1/bookmarks
func (h *Handler) GetBookmarks(c echo.Context) error {
	ctx := c.Request().Context()
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}
	bookmarks, err := h.queries.ListBookmarksByUser(ctx, userID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"bookmarks": bookmarks,
		"count":     len(bookmarks),
	})
}

type CreateBookmarkRequest struct {
	UserID            string `json:"user_id"`
	PostID            string `json:"post_id"`
	SavedWord         string `json:"saved_word"`
	SavedSentence     string `json:"saved_sentence"`
	ContextualMeaning string `json:"contextual_meaning"`
}

// POST /api/v1/bookmarks
func (h *Handler) CreateBookmark(c echo.Context) error {
	ctx := c.Request().Context()
	var req CreateBookmarkRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if strings.TrimSpace(req.SavedWord) == "" || strings.TrimSpace(req.SavedSentence) == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "saved_word and saved_sentence are required"})
	}
	if req.UserID == "" {
		req.UserID = DefaultDemoUserID
	}
	if req.ContextualMeaning == "" {
		req.ContextualMeaning = "피드 사진 속 일상 맥락에서 스크랩한 현지 핵심 표현"
	}

	created, err := h.queries.CreateBookmark(ctx, db.CreateBookmarkParams{
		UserID:            req.UserID,
		PostID:            req.PostID,
		SavedWord:         req.SavedWord,
		SavedSentence:     req.SavedSentence,
		ContextualMeaning: req.ContextualMeaning,
	})
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}

	var updatedBookmarkCount int32 = 1
	if req.PostID != "" {
		if post, err := h.queries.IncrementPostBookmarkCount(ctx, req.PostID); err == nil {
			updatedBookmarkCount = post.BookmarkCount
			if post.UserID != "" {
				_, _ = h.queries.IncrementUserCulturalPoints(ctx, post.UserID, 10)
			}
		}
	}

	return c.JSON(http.StatusCreated, map[string]interface{}{
		"bookmark":            created,
		"post_bookmark_count": updatedBookmarkCount,
		"message":             "내 스터디 단어장에 스크랩되었어요! 원작자의 선한 영향력이 +1 올라갑니다.",
	})
}

// GET /api/v1/study/quiz
func (h *Handler) GetStudyQuiz(c echo.Context) error {
	ctx := c.Request().Context()
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}
	bookmarks, err := h.queries.ListBookmarksByUser(ctx, userID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	user, _ := h.queries.GetUserByID(ctx, userID)
	questions := h.aiService.GenerateStudyQuiz(ctx, bookmarks)

	return c.JSON(http.StatusOK, map[string]interface{}{
		"user_id":               userID,
		"streak_count":          user.StreakCount,
		"collected_words_count": len(bookmarks),
		"quiz":                  questions,
	})
}

type CompleteStudyRequest struct {
	UserID       string `json:"user_id"`
	ReviewedWord string `json:"reviewed_word"`
	CorrectCount int    `json:"correct_count"`
	TotalCount   int    `json:"total_count"`
}

// POST /api/v1/study/complete
func (h *Handler) CompleteStudy(c echo.Context) error {
	ctx := c.Request().Context()
	var req CompleteStudyRequest
	_ = c.Bind(&req)
	if req.UserID == "" {
		req.UserID = DefaultDemoUserID
	}
	if req.ReviewedWord == "" {
		req.ReviewedWord = "Sobremesa"
	}

	updatedUser, err := h.queries.CompleteStudySession(ctx, req.UserID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	_ = h.queries.MarkBookmarksReviewed(ctx, req.UserID)

	coopMission := map[string]interface{}{
		"mission_id":        "coop-mission-daily-life",
		"title":             "오늘의 Co-op 라이프 미션 🌟",
		"target_word":       req.ReviewedWord,
		"prompt":            "방금 복습한 단어로 오늘의 일상을 찍어 올려볼까요?",
		"description":       "내가 배운 표현으로 일상 사진을 남기면 원작자와 나 모두에게 보너스 Cultural Points(+30P)가 지급됩니다!",
		"suggested_anchor":  "evening",
		"reward_points":     30,
		"cta_label":         "이 단어로 오늘의 일상 기록하기 📸",
		"buddy_unlocked":    updatedUser.StreakCount >= 7,
	}

	return c.JSON(http.StatusOK, map[string]interface{}{
		"streak_count":    updatedUser.StreakCount,
		"cultural_points": updatedUser.CulturalPoints,
		"coop_mission":    coopMission,
	})
}

// GET /api/v1/profile
func (h *Handler) GetProfile(c echo.Context) error {
	ctx := c.Request().Context()
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}

	user, err := h.queries.GetUserByID(ctx, userID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}

	allPosts, _ := h.queries.ListTargetedPosts(ctx, db.ListTargetedPostsParams{Limit: 30})
	myPosts := []db.FeedPostRow{}
	goldenCardCount := 0
	totalBookmarks := 0
	totalThanks := 0

	for _, p := range allPosts {
		if p.UserID != userID {
			continue
		}
		myPosts = append(myPosts, p)
		if p.IsGoldenCard {
			goldenCardCount++
		}
		totalBookmarks += int(p.BookmarkCount)
		totalThanks += int(p.ThanksStampCount)
	}

	lifeBuddies := []map[string]interface{}{
		{
			"id":              "11111111-1111-4111-8111-111111111103",
			"username":        "mateo_madrid",
			"city":            "Madrid, Spain",
			"native_language": "es",
			"target_language": "ko",
			"avatar_url":      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80",
			"match_score":     96,
			"shared_tags":     []string{"#CafeCulture", "#NightWalk", "#Untranslatable"},
			"recent_word":     "Sobremesa (소브레메사)",
			"status_message":  "서울의 퇴근길 포장마차 문화를 배우고 싶어요!",
		},
		{
			"id":              "11111111-1111-4111-8111-111111111102",
			"username":        "haruka_tokyo",
			"city":            "Tokyo, Japan",
			"native_language": "ja",
			"target_language": "ko",
			"avatar_url":      "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&auto=format&fit=crop&q=80",
			"match_score":     93,
			"shared_tags":     []string{"#Untranslatable", "#MorningRoutine", "#Photography"},
			"recent_word":     "木漏れ日 (코모레비)",
			"status_message":  "한국어의 감각적인 형용사들을 매일 스크랩하고 있어요 🌿",
		},
		{
			"id":              "11111111-1111-4111-8111-111111111104",
			"username":        "astrid_stockholm",
			"city":            "Stockholm, Sweden",
			"native_language": "sv",
			"target_language": "ja",
			"avatar_url":      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=200&auto=format&fit=crop&q=80",
			"match_score":     89,
			"shared_tags":     []string{"#Fika", "#CafeCulture", "#WinterLife"},
			"recent_word":     "Fika (피카)",
			"status_message":  "북유럽 겨울의 따뜻한 커피 루틴을 나눠요 ☕",
		},
	}

	learnersHelped := totalBookmarks + totalThanks
	return c.JSON(http.StatusOK, map[string]interface{}{
		"user": user,
		"impact_report": map[string]interface{}{
			"learners_helped_count":    learnersHelped,
			"golden_cards_count":       goldenCardCount,
			"total_bookmarks_received": totalBookmarks,
			"total_thanks_received":    totalThanks,
			"headline":                 fmt.Sprintf("내 설명으로 해외 유저 %d명이 한국어와 문화를 배웠어요!", learnersHelped),
		},
		"my_posts":             myPosts,
		"buddy_matching_ready": user.StreakCount >= 7,
		"life_buddies":         lifeBuddies,
	})
}
