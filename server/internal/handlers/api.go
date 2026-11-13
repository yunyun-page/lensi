package handlers

import (
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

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
	v1.DELETE("/posts/:id", h.DeletePost)
	v1.POST("/ai/cultural-copilot", h.CulturalCopilot)
	v1.POST("/ai/contextual-translate", h.ContextualTranslate)
	v1.GET("/posts/:id/polishes", h.GetPostPolishes)
	v1.POST("/posts/:id/polishes", h.CreatePostPolish)
	v1.POST("/polishes/:id/upvote", h.UpvotePolish)
	v1.POST("/posts/:id/thanks", h.SendThanksStamp)
	v1.GET("/bookmarks", h.GetBookmarks)
	v1.POST("/bookmarks", h.CreateBookmark)
	v1.DELETE("/bookmarks/:id", h.DeleteBookmark)
	v1.PATCH("/bookmarks/:id/mastery", h.UpdateBookmarkMastery)
	v1.GET("/daily-prompt", h.GetDailyPrompt)
	v1.GET("/study/quiz", h.GetStudyQuiz)
	v1.POST("/study/complete", h.CompleteStudy)
	v1.GET("/profile", h.GetProfile)
	v1.PATCH("/profile", h.UpdateProfile)
	v1.POST("/buddies/:id/toggle", h.ToggleBuddy)
	v1.GET("/buddies/:id/messages", h.GetBuddyMessages)
	v1.POST("/buddies/:id/messages", h.SendBuddyMessage)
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

// DELETE /api/v1/posts/:id
func (h *Handler) DeletePost(c echo.Context) error {
	ctx := c.Request().Context()
	postID := strings.TrimSpace(c.Param("id"))
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}
	if postID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "post id is required"})
	}
	if err := h.queries.DeletePost(ctx, postID, userID); err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status": "deleted",
		"id":     postID,
	})
}

// POST /api/v1/polishes/:id/upvote
func (h *Handler) UpvotePolish(c echo.Context) error {
	ctx := c.Request().Context()
	polishID := strings.TrimSpace(c.Param("id"))
	if polishID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "polish id is required"})
	}
	updated, err := h.queries.UpvoteGentlePolish(ctx, polishID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status": "upvoted",
		"polish": updated,
	})
}

// DELETE /api/v1/bookmarks/:id
func (h *Handler) DeleteBookmark(c echo.Context) error {
	ctx := c.Request().Context()
	bookmarkID := strings.TrimSpace(c.Param("id"))
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}
	if bookmarkID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "bookmark id is required"})
	}
	if err := h.queries.DeleteBookmark(ctx, bookmarkID, userID); err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status": "deleted",
		"id":     bookmarkID,
	})
}

type UpdateProfileRequest struct {
	UserID           string   `json:"user_id"`
	Username         string   `json:"username"`
	NativeLanguage   string   `json:"native_language"`
	TargetLanguage   string   `json:"target_language"`
	PreferredRegions []string `json:"preferred_regions"`
	InterestTags     []string `json:"interest_tags"`
}

// PATCH /api/v1/profile
func (h *Handler) UpdateProfile(c echo.Context) error {
	ctx := c.Request().Context()
	var req UpdateProfileRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if strings.TrimSpace(req.UserID) == "" {
		req.UserID = DefaultDemoUserID
	}
	current, err := h.queries.GetUserByID(ctx, req.UserID)
	if err != nil {
		return c.JSON(http.StatusNotFound, map[string]string{"error": "user not found"})
	}

	username := strings.TrimSpace(req.Username)
	if username == "" && current.Username != nil {
		username = *current.Username
	}
	nativeLang := strings.TrimSpace(req.NativeLanguage)
	if nativeLang == "" && current.NativeLanguage != nil {
		nativeLang = *current.NativeLanguage
	}
	targetLang := strings.TrimSpace(req.TargetLanguage)
	if targetLang == "" && current.TargetLanguage != nil {
		targetLang = *current.TargetLanguage
	}
	regions := req.PreferredRegions
	if regions == nil {
		regions = current.PreferredRegions
	}
	tags := req.InterestTags
	if tags == nil {
		tags = current.InterestTags
	}

	updated, err := h.queries.UpdateUserProfile(ctx, db.UpdateUserProfileParams{
		UserID:           req.UserID,
		Username:         username,
		NativeLanguage:   nativeLang,
		TargetLanguage:   targetLang,
		PreferredRegions: regions,
		InterestTags:     tags,
	})
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status": "updated",
		"user":   updated,
	})
}

type ToggleBuddyRequest struct {
	UserID string `json:"user_id"`
}

// POST /api/v1/buddies/:id/toggle
func (h *Handler) ToggleBuddy(c echo.Context) error {
	ctx := c.Request().Context()
	buddyID := strings.TrimSpace(c.Param("id"))
	var req ToggleBuddyRequest
	_ = c.Bind(&req)
	userID := strings.TrimSpace(req.UserID)
	if userID == "" {
		userID = DefaultDemoUserID
	}
	if buddyID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "buddy id is required"})
	}
	connected, err := h.queries.ToggleBuddyConnection(ctx, userID, buddyID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status":    "ok",
		"buddy_id":  buddyID,
		"connected": connected,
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

	allPosts, _ := h.queries.ListTargetedPosts(ctx, db.ListTargetedPostsParams{Limit: 50})

	// Attach polishes to allPosts so profile gallery & buddy modals have full polish lists
	allPostIDs := make([]string, 0, len(allPosts))
	for idx := range allPosts {
		allPosts[idx].Polishes = []db.GentlePolish{}
		allPostIDs = append(allPostIDs, allPosts[idx].ID)
	}
	if allPolishes, err := h.queries.ListPolishesByPostIDs(ctx, allPostIDs); err == nil {
		byPost := make(map[string][]db.GentlePolish, len(allPosts))
		for _, pol := range allPolishes {
			byPost[pol.PostID] = append(byPost[pol.PostID], pol)
		}
		for idx := range allPosts {
			if list, ok := byPost[allPosts[idx].ID]; ok {
				allPosts[idx].Polishes = list
			}
		}
	}

	myPosts := []db.FeedPostRow{}
	latestPostByUser := make(map[string]db.FeedPostRow)
	goldenCardCount := 0
	totalBookmarks := 0
	totalThanks := 0

	for _, p := range allPosts {
		if _, exists := latestPostByUser[p.UserID]; !exists && p.UserID != "" {
			latestPostByUser[p.UserID] = p
		}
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

	otherUsers, _ := h.queries.ListOtherUsers(ctx, userID)
	connectedIDs, err := h.queries.ListConnectedBuddyIDs(ctx, userID)
	if err != nil || connectedIDs == nil {
		connectedIDs = []string{}
	}
	connectedSet := make(map[string]bool, len(connectedIDs))
	for _, cid := range connectedIDs {
		connectedSet[cid] = true
	}

	myTarget := ""
	if user.TargetLanguage != nil {
		myTarget = *user.TargetLanguage
	}
	myNative := ""
	if user.NativeLanguage != nil {
		myNative = *user.NativeLanguage
	}
	myTagSet := make(map[string]bool, len(user.InterestTags))
	for _, t := range user.InterestTags {
		myTagSet[strings.ToLower(strings.TrimPrefix(t, "#"))] = true
	}

	statusByUsername := map[string]string{
		"mateo_madrid":     "서울의 퇴근길 포장마차 문화를 배우고 싶어요!",
		"haruka_tokyo":     "한국어의 감각적인 형용사들을 매일 스크랩하고 있어요 🌿",
		"astrid_stockholm": "북유럽 겨울의 따뜻한 커피 루틴을 나눠요 ☕",
		"valeria_oaxaca":   "비 오는 밤 따뜻한 핫초코처럼 다정한 표현을 모아요 🍫",
		"lucas_rio":        "해질녘 바닷가 산책과 보사노바 이야기를 나눠요 🌅",
	}

	lifeBuddies := make([]map[string]interface{}, 0, len(otherUsers))
	for _, other := range otherUsers {
		bNative := "en"
		if other.NativeLanguage != nil {
			bNative = *other.NativeLanguage
		}
		bTarget := "ko"
		if other.TargetLanguage != nil {
			bTarget = *other.TargetLanguage
		}
		bUsername := "lensi_buddy"
		if other.Username != nil {
			bUsername = *other.Username
		}
		bAvatar := ""
		if other.AvatarUrl != nil {
			bAvatar = *other.AvatarUrl
		}

		// Compute shared tags & dynamic match score
		sharedTags := []string{}
		for _, tag := range other.InterestTags {
			norm := strings.ToLower(strings.TrimPrefix(tag, "#"))
			if myTagSet[norm] {
				sharedTags = append(sharedTags, "#"+strings.TrimPrefix(tag, "#"))
			}
		}
		if len(sharedTags) == 0 {
			for idx, tag := range other.InterestTags {
				if idx >= 3 {
					break
				}
				sharedTags = append(sharedTags, "#"+strings.TrimPrefix(tag, "#"))
			}
		}

		matchScore := 76 + len(sharedTags)*6
		if myTarget != "" && bNative == myTarget {
			matchScore += 10
		}
		if myNative != "" && bTarget == myNative {
			matchScore += 8
		}
		if matchScore > 98 {
			matchScore = 98
		}

		city := "Global City"
		recentWord := "Daily Snap"
		var recentPost *db.FeedPostRow
		if post, ok := latestPostByUser[other.ID]; ok {
			pCopy := post
			recentPost = &pCopy
			if post.CityName != "" {
				city = post.CityName
			}
			if post.KeyWord != "" {
				recentWord = post.KeyWord
			}
		}

		statusMsg := statusByUsername[bUsername]
		if statusMsg == "" {
			statusMsg = fmt.Sprintf("%s 일상을 공유하며 언어를 나누고 있어요!", city)
		}

		lifeBuddies = append(lifeBuddies, map[string]interface{}{
			"id":              other.ID,
			"username":        bUsername,
			"city":            city,
			"native_language": bNative,
			"target_language": bTarget,
			"avatar_url":      bAvatar,
			"match_score":     matchScore,
			"shared_tags":     sharedTags,
			"recent_word":     recentWord,
			"recent_post":     recentPost,
			"status_message":  statusMsg,
			"is_connected":    connectedSet[other.ID],
		})
	}

	sort.SliceStable(lifeBuddies, func(i, j int) bool {
		return lifeBuddies[i]["match_score"].(int) > lifeBuddies[j]["match_score"].(int)
	})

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
		"connected_buddy_ids":  connectedIDs,
	})
}

// GET /api/v1/daily-prompt
func (h *Handler) GetDailyPrompt(c echo.Context) error {
	prompts := []map[string]interface{}{
		{
			"id":               "global-prompt-warm-soul-food",
			"date":             time.Now().Format("2006-01-02"),
			"anchor":           "evening",
			"title":            "오늘 하루 나를 위로해 준 따뜻한 음식이나 음료는?",
			"subtitle":         "BeReal처럼 전 세계 학습자들이 같은 질문에 각자의 언어와 문화로 답하고 있어요",
			"prompt_question":  "퇴근길 어묵 국물, 스웨덴의 피카 커피, 멕시코의 핫초코처럼 오늘 당신의 마음을 녹여준 한 컷을 공유해보세요.",
			"reward_points":    30,
			"participants":     1284,
			"suggested_tag":    "#오늘의위로한잔",
			"keywords_by_lang": map[string]string{
				"ko": "속이 시원하다 · 따끈한 국물",
				"es": "Apapachar · Chocolate caliente",
				"ja": "ほっとする · 温かいお茶",
				"sv": "Fika · Kanelbulle",
				"pt": "Aconchego · Cafezinho",
			},
		},
		{
			"id":               "global-prompt-sunlight-corner",
			"date":             time.Now().Format("2006-01-02"),
			"anchor":           "morning",
			"title":            "지금 내 창밖이나 산책길에서 만난 빛과 풍경은?",
			"subtitle":         "같은 시간, 지구 반대편 사람들은 어떤 햇살과 바람 속에서 하루를 여는지 비교해보세요",
			"prompt_question":  "도쿄의 코모레비(木漏れ日)나 리우의 노을처럼, 사진으로만 담기 아까운 지금 이 순간의 단어를 남겨보세요.",
			"reward_points":    30,
			"participants":     942,
			"suggested_tag":    "#지금우리도시하늘",
			"keywords_by_lang": map[string]string{
				"ko": "윤슬 · 산들바람",
				"ja": "木漏れ日 (코모레비)",
				"es": "Sobremesa · Brisa",
				"sv": "Lagom · Morgonljus",
				"pt": "Saudade · Pôr do sol",
			},
		},
	}

	idx := time.Now().YearDay() % len(prompts)
	return c.JSON(http.StatusOK, prompts[idx])
}

type UpdateBookmarkMasteryRequest struct {
	UserID string `json:"user_id"`
	Rating string `json:"rating"` // "hard" | "good" | "easy"
}

// PATCH /api/v1/bookmarks/:id/mastery
func (h *Handler) UpdateBookmarkMastery(c echo.Context) error {
	ctx := c.Request().Context()
	bookmarkID := strings.TrimSpace(c.Param("id"))
	if bookmarkID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "bookmark id is required"})
	}
	var req UpdateBookmarkMasteryRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if strings.TrimSpace(req.UserID) == "" {
		req.UserID = DefaultDemoUserID
	}

	var delta int32
	var reviewed bool
	var rewardPoints int32
	switch strings.ToLower(strings.TrimSpace(req.Rating)) {
	case "hard":
		delta = 0
		reviewed = false
		rewardPoints = 0
	case "easy":
		delta = 2
		reviewed = true
		rewardPoints = 10
	default: // "good"
		delta = 1
		reviewed = true
		rewardPoints = 5
	}

	updated, err := h.queries.UpdateBookmarkMastery(ctx, bookmarkID, req.UserID, delta, reviewed)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	if rewardPoints > 0 {
		_, _ = h.queries.IncrementUserCulturalPoints(ctx, req.UserID, rewardPoints)
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"status":         "updated",
		"rating":         req.Rating,
		"points_awarded": rewardPoints,
		"bookmark":       updated,
	})
}

// GET /api/v1/buddies/:id/messages
func (h *Handler) GetBuddyMessages(c echo.Context) error {
	ctx := c.Request().Context()
	buddyID := strings.TrimSpace(c.Param("id"))
	userID := strings.TrimSpace(c.QueryParam("user_id"))
	if userID == "" {
		userID = DefaultDemoUserID
	}
	if buddyID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "buddy id is required"})
	}
	messages, err := h.queries.ListBuddyMessages(ctx, userID, buddyID)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	return c.JSON(http.StatusOK, map[string]interface{}{
		"messages": messages,
		"count":    len(messages),
	})
}

type SendBuddyMessageRequest struct {
	UserID     string `json:"user_id"`
	Message    string `json:"message"`
	SharedWord string `json:"shared_word"`
}

// POST /api/v1/buddies/:id/messages
func (h *Handler) SendBuddyMessage(c echo.Context) error {
	ctx := c.Request().Context()
	buddyID := strings.TrimSpace(c.Param("id"))
	var req SendBuddyMessageRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "invalid payload"})
	}
	if strings.TrimSpace(req.Message) == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "message is required"})
	}
	if strings.TrimSpace(req.UserID) == "" {
		req.UserID = DefaultDemoUserID
	}
	if buddyID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "buddy id is required"})
	}

	msg, err := h.queries.CreateBuddyMessage(ctx, req.UserID, buddyID, strings.TrimSpace(req.Message), strings.TrimSpace(req.SharedWord))
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"error": err.Error()})
	}
	h.queries.EnsureBuddyConnected(ctx, req.UserID, buddyID)
	_, _ = h.queries.IncrementUserCulturalPoints(ctx, req.UserID, 10)

	return c.JSON(http.StatusCreated, map[string]interface{}{
		"status":         "sent",
		"points_awarded": 10,
		"message":        msg,
	})
}
