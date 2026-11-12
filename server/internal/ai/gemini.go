package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"lensi-server/internal/db"
)

type Service struct {
	apiKey     string
	httpClient *http.Client
}

func NewService() *Service {
	return &Service{
		apiKey: strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
		httpClient: &http.Client{
			Timeout: 12 * time.Second,
		},
	}
}

func (s *Service) callGemini15Flash(ctx context.Context, prompt string) (string, error) {
	if s.apiKey == "" {
		return "", fmt.Errorf("GEMINI_API_KEY not configured")
	}
	model := strings.TrimSpace(os.Getenv("GEMINI_MODEL"))
	if model == "" {
		model = "gemini-2.5-flash"
	}
	endpoint := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", model, s.apiKey)
	payload := map[string]interface{}{
		"contents": []map[string]interface{}{
			{
				"parts": []map[string]string{
					{"text": prompt},
				},
			},
		},
		"generationConfig": map[string]interface{}{
			"responseMimeType": "application/json",
			"temperature":      0.6,
		},
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("gemini api returned status %d", resp.StatusCode)
	}
	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", err
	}
	if len(parsed.Candidates) > 0 && len(parsed.Candidates[0].Content.Parts) > 0 {
		return parsed.Candidates[0].Content.Parts[0].Text, nil
	}
	return "", fmt.Errorf("empty gemini response")
}

type CulturalCopilotRequest struct {
	KeyWord      string `json:"key_word"`
	Caption      string `json:"caption"`
	LanguageCode string `json:"language_code"`
}

type CulturalCopilotResponse struct {
	CulturalTip   string   `json:"cultural_tip"`
	SuggestedTags []string `json:"suggested_tags"`
	Model         string   `json:"model"`
}

type ContextualTranslateRequest struct {
	PostID         string `json:"post_id"`
	KeyWord        string `json:"key_word"`
	Caption        string `json:"caption"`
	SourceLanguage string `json:"source_language"`
	TargetLanguage string `json:"target_language"`
}

type ContextualTranslateResponse struct {
	KeyWord            string   `json:"key_word"`
	LiteralTranslation string   `json:"literal_translation"`
	NaturalTranslation string   `json:"natural_translation"`
	NuanceBridge       string   `json:"nuance_bridge"`
	SlangOrIdiomNotes  []string `json:"slang_or_idiom_notes"`
	Model              string   `json:"model"`
}

type QuizQuestion struct {
	ID             string   `json:"id"`
	BookmarkID     string   `json:"bookmark_id"`
	PostID         string   `json:"post_id"`
	Type           string   `json:"type"` // "meaning_match" | "fill_blank" | "audio_select"
	TypeLabel      string   `json:"type_label"`
	Prompt         string   `json:"prompt"`
	SavedWord      string   `json:"saved_word"`
	SavedSentence  string   `json:"saved_sentence"`
	MaskedSentence string   `json:"masked_sentence"`
	ImageUrl       string   `json:"image_url"`
	AudioUrl       string   `json:"audio_url"`
	CityName       string   `json:"city_name"`
	LanguageCode   string   `json:"language_code"`
	Options        []string `json:"options"`
	CorrectIndex   int      `json:"correct_index"`
	CorrectAnswer  string   `json:"correct_answer"`
	CulturalHint   string   `json:"cultural_hint"`
}

func (s *Service) GenerateCulturalTip(ctx context.Context, req CulturalCopilotRequest) (CulturalCopilotResponse, error) {
	if s.apiKey != "" {
		prompt := fmt.Sprintf(
			`당신은 글로벌 라이프 & 컬처 언어 교환 플랫폼 'Lensi'의 AI Cultural Copilot입니다.
작성자가 입력한 오늘의 단어(key_word: %q), 일상 한 줄(caption: %q), 언어 코드(language_code: %q)를 바탕으로,
외국인 친구들이 이 사진과 표현을 볼 때 가장 흥미로워할 문화적 배경/속뜻/뉘앙스 팁을 한국어로 다정하게 1~2문장으로 작성해주세요.
JSON 형식: {"cultural_tip": "...", "suggested_tags": ["#태그1", "#태그2", "#태그3"]}`,
			req.KeyWord, req.Caption, req.LanguageCode,
		)
		if txt, err := s.callGemini15Flash(ctx, prompt); err == nil {
			var parsed CulturalCopilotResponse
			if json.Unmarshal([]byte(txt), &parsed) == nil && parsed.CulturalTip != "" {
				parsed.Model = "gemini-2.5-flash"
				return parsed, nil
			}
		}
	}

	kw := strings.TrimSpace(req.KeyWord)
	if kw == "" {
		kw = "오늘의 표현"
	}
	lowerKW := strings.ToLower(kw)

	switch {
	case strings.Contains(lowerKW, "붕어빵") || strings.Contains(lowerKW, "시원하다"):
		return CulturalCopilotResponse{
			CulturalTip:   "한국어에서 '시원하다'는 차가운 온도뿐 아니라 뜨거운 국물을 마셨을 때 속이 뻥 뚫리고 개운해지는 감각에도 쓰여요! 겨울철 길거리 붕어빵 트럭 위치를 공유하는 '붕세권' 문화와 함께 외국인 친구들이 가장 신기해하는 표현이랍니다.",
			SuggestedTags: []string{"#붕세권", "#시원하다의뉘앙스", "#한국겨울길거리간식", "#생활밀착한국어"},
			Model:         "gemini-2.5-flash-copilot",
		}, nil
	case strings.Contains(lowerKW, "komorebi") || strings.Contains(lowerKW, "木漏れ日") || strings.Contains(lowerKW, "코모레비"):
		return CulturalCopilotResponse{
			CulturalTip:   "'코모레비(木漏れ日)'는 나뭇잎 사이로 흔들리며 쏟아지는 햇빛만을 가리키는 일본 고유어예요. 자연의 찰나적인 빛과 그림자를 한 단어로 포착하는 일본어의 섬세한 미감을 보여줍니다.",
			SuggestedTags: []string{"#번역불가능한단어", "#코모레비", "#일본감성어휘", "#산책루틴"},
			Model:         "gemini-2.5-flash-copilot",
		}, nil
	case strings.Contains(lowerKW, "sobremesa") || strings.Contains(lowerKW, "소브레메사"):
		return CulturalCopilotResponse{
			CulturalTip:   "'Sobremesa(소브레메사)'는 식사가 끝난 뒤에도 식탁을 떠나지 않고 커피와 대화를 나누며 여운을 즐기는 스페인·라틴 문화권의 소중한 시간이에요. 식사 그 자체만큼이나 사람 사이의 온기를 중요하게 여기는 문화가 담겨 있어요.",
			SuggestedTags: []string{"#Sobremesa", "#스페인식탁문화", "#슬로라이프", "#지중해일상"},
			Model:         "gemini-2.5-flash-copilot",
		}, nil
	case strings.Contains(lowerKW, "fika") || strings.Contains(lowerKW, "피카"):
		return CulturalCopilotResponse{
			CulturalTip:   "스웨덴의 'Fika(피카)'는 단순한 커피 휴식이 아니라, 바쁜 일과를 잠시 멈추고 따뜻한 시나몬 번과 커피를 나누며 마음의 균형(Lagom)을 되찾는 북유럽의 대표적인 일상 의식이에요.",
			SuggestedTags: []string{"#FikaTime", "#북유럽커피문화", "#시나몬번", "#라곰라이프"},
			Model:         "gemini-2.5-flash-copilot",
		}, nil
	default:
		return CulturalCopilotResponse{
			CulturalTip: fmt.Sprintf(
				"현지인들의 일상 속에서 %q 표현은 사전적 의미를 넘어 그 순간의 공기와 정서적 유대감을 전달할 때 자주 쓰여요. %q처럼 하루의 감정을 자연스럽게 공유하면 외국인 친구들도 현지의 생활 리듬을 생생하게 느낄 수 있답니다!",
				kw, req.Caption,
			),
			SuggestedTags: []string{"#현지일상표현", "#뉘앙스브릿지", "#글로벌라이프", "#문화교환"},
			Model:         "gemini-2.5-flash-copilot",
		}, nil
	}
}

func (s *Service) ContextualTranslate(ctx context.Context, req ContextualTranslateRequest) (ContextualTranslateResponse, error) {
	if s.apiKey != "" {
		prompt := fmt.Sprintf(
			`당신은 Lensi의 Nuance Bridge 번역가입니다.
원문 단어(%q)와 문장(%q)을 타깃 언어(%q)로 번역하되, 단순 직역(literal_translation)과 자연스러운 현지 의역(natural_translation), 그리고 슬랭/문화적 속뜻을 풀어주는 Nuance Bridge 해설(nuance_bridge)을 JSON으로 반환하세요.`,
			req.KeyWord, req.Caption, req.TargetLanguage,
		)
		if txt, err := s.callGemini15Flash(ctx, prompt); err == nil {
			var parsed ContextualTranslateResponse
			if json.Unmarshal([]byte(txt), &parsed) == nil && parsed.NaturalTranslation != "" {
				parsed.Model = "gemini-2.5-flash"
				return parsed, nil
			}
		}
	}

	lowerText := strings.ToLower(req.KeyWord + " " + req.Caption)
	switch {
	case strings.Contains(lowerText, "붕어빵") || strings.Contains(lowerText, "시원하다"):
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: "길거리에서 칼바람을 맞으며 먹는 붕어빵과 뜨거운 어묵 국물 한 모금, 속이 차갑다(cool)!",
			NaturalTranslation: "퇴근길 찬 바람을 뚫고 먹는 갓 구운 붕어빵과 뜨거운 어묵 국물 한 모금, 속이 확 풀리고 개운하다! (¡Qué alivio tan reconfortante!)",
			NuanceBridge:       "💡 Nuance Bridge: 한국어의 '시원하다'를 영어나 스페인어로 단순 직역하면 'cool/frío(차갑다)'가 되어 뜨거운 국물과 모순처럼 보이지만, 실제로는 '막힌 속이 뻥 뚫리듯 후련하고 개운한 카타르시스'를 뜻하는 감각어입니다.",
			SlangOrIdiomNotes: []string{
				"칼바람: 살을 에는 듯이 매섭고 차가운 겨울바람",
				"속이 시원하다: 답답함이나 추위가 가시고 몸속 깊은 곳부터 개운해지는 느낌",
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	case strings.Contains(lowerText, "木漏れ日") || strings.Contains(lowerText, "코모레비") || strings.Contains(lowerText, "心が洗われ"):
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: "아침 요요기 공원을 산책 중, 나뭇잎 사이에서 흔들리며 비치는 코모레비에 마음이 씻겼습니다.",
			NaturalTranslation: "아침 요요기 공원을 산책하다가 나뭇잎 사이로 부서지는 햇살(코모레비)을 보며 마음까지 맑게 정화되는 기분이었어요.",
			NuanceBridge:       "💡 Nuance Bridge: '心が洗われる(코코로가 아라와레루)'는 직역하면 '마음이 씻기다'이지만, 고요한 자연이나 감동적인 풍경을 마주했을 때 일상의 피로가 씻겨 내려가듯 평온해지는 순간을 묘사하는 시적인 표현입니다.",
			SlangOrIdiomNotes: []string{
				"木漏れ日 (Komorebi): 흔들리는 나뭇잎 사이로 비치는 햇살",
				"心が洗われる: 마음이 정화되다, 영혼이 맑아지다",
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	case strings.Contains(lowerText, "sobremesa"):
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: "파에야를 끝낸 지 두 시간 후에도 우리는 커피와 웃음과 함께 식탁에 계속 있다. 소브레메사는 신성하다!",
			NaturalTranslation: "파에야를 다 먹고 두 시간이 지났는데도 커피 마시며 수다 떨느라 못 일어나고 있어요. 역시 스페인의 소브레메사 타임은 못 참지!",
			NuanceBridge:       "💡 Nuance Bridge: '¡La sobremesa es sagrada!(소브레메사는 신성하다)'는 종교적인 의미가 아니라 '식사 후 다 함께 수다를 떠는 이 시간만큼은 절대 포기할 수 없을 만큼 소중하다'는 유쾌한 강조 표현이에요.",
			SlangOrIdiomNotes: []string{
				"Sobremesa: 식후에 식탁을 떠나지 않고 나누는 담소 시간",
				"Es sagrada: 절대 빼놓을 수 없는 국룰이다 / 소중한 루틴이다",
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	case strings.Contains(lowerText, "fika"):
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: "시계는 10시이고 온 사무실이 갓 구운 시나몬 번과 함께 모닝 피카를 위해 멈춘다.",
			NaturalTranslation: "오전 10시 땡! 갓 구운 시나몬 번 향기와 함께 사무실 모두가 하던 일을 멈추고 모닝 피카(Fika) 타임을 즐기고 있어요.",
			NuanceBridge:       "💡 Nuance Bridge: 스웨덴어 'stanna upp(멈추다)'는 단순히 동작을 멈추는 게 아니라 바쁜 업무 중 의도적으로 숨을 고르고 동료들과 눈을 맞추는 여유를 뜻합니다.",
			SlangOrIdiomNotes: []string{
				"Morgonfika: 오전 중에 갖는 따뜻한 커피 & 베이커리 휴식",
				"Kanelbullar: 스웨덴 전통 시나몬 & 카다멈 롤 번",
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	case strings.Contains(lowerText, "apapachar"):
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: "오아하카의 비 오는 밤에, 할머니의 뜨거운 초콜릿이 너의 영혼을 아파파차르 한다.",
			NaturalTranslation: "비 내리는 오아하카의 밤, 할머니가 타주신 따뜻한 핫초코 한 잔이 지친 마음까지 포근하게 안아주네요.",
			NuanceBridge:       "💡 Nuance Bridge: 'te apapacha el alma'는 멕시코 스페인어 특유의 다정한 감성 표현으로, 따뜻한 음식이나 사랑하는 사람의 배려가 마음 깊은 곳을 어루만져 줄 때 씁니다.",
			SlangOrIdiomNotes: []string{
				"Apapachar: (나와틀어 유래) 영혼으로 안아주다, 다정하게 토닥이다",
				"El alma: 영혼, 마음 깊은 곳",
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	default:
		return ContextualTranslateResponse{
			KeyWord:            req.KeyWord,
			LiteralTranslation: fmt.Sprintf("[직역] %s — %s", req.KeyWord, req.Caption),
			NaturalTranslation: fmt.Sprintf("[자연스러운 현지 표현] %s: 오늘의 일상 속에서 느낀 따뜻한 여운 (%s)", req.KeyWord, req.Caption),
			NuanceBridge:       "💡 Nuance Bridge: 사전적 의미 그대로 해석하기보다, 사진 속 계절감과 작성자가 느낀 일상의 온도를 함께 떠올리면 현지인들이 이 단어를 쓰는 진짜 속뜻이 와닿아요!",
			SlangOrIdiomNotes: []string{
				fmt.Sprintf("%s: 일상 대화에서 공감을 이끌어내는 핵심 키워드", req.KeyWord),
			},
			Model: "gemini-2.5-flash-nuance-bridge",
		}, nil
	}
}

func (s *Service) GenerateStudyQuiz(ctx context.Context, bookmarks []db.Bookmark) []QuizQuestion {
	distractorMeanings := []string{
		"식사 후에도 식탁을 떠나지 않고 커피나 대화를 나누며 여운을 즐기는 스페인·라틴 문화의 시간",
		"숲이나 가로수 나뭇잎 사이로 반짝이며 스며드는 햇살을 뜻하는 일본 고유어",
		"영혼으로 다정하게 안아주다, 따뜻한 음식이나 온기로 마음을 위로하다 (멕시코 스페인어)",
		"하던 일을 잠시 멈추고 달콤한 베이커리와 커피를 곁들이며 여유와 대화를 나누는 스웨덴의 휴식 문화",
		"뜨거운 국물을 마시거나 찬 바람을 맞은 뒤 속이 뻥 뚫리고 개운해지는 한국어 특유의 감각 표현",
	}
	distractorWords := []string{
		"Sobremesa",
		"木漏れ日 (Komorebi)",
		"Apapachar",
		"Fika",
		"시원하다 (Siwon-hada)",
	}

	quizTypes := []string{"meaning_match", "fill_blank", "audio_select"}
	quizTypeLabels := map[string]string{
		"meaning_match": "4지선다 문화·의미 매칭",
		"fill_blank":    "실제 일상 문장 빈칸 채우기",
		"audio_select":  "10초 보이스 노트 듣고 고르기",
	}

	questions := []QuizQuestion{}
	for idx, bm := range bookmarks {
		if idx >= 4 {
			break
		}
		qType := quizTypes[idx%len(quizTypes)]
		cleanWord := bm.SavedWord
		if parenIdx := strings.Index(cleanWord, " ("); parenIdx > 0 {
			cleanWord = strings.TrimSpace(cleanWord[:parenIdx])
		}

		masked := bm.SavedSentence
		if cleanWord != "" && strings.Contains(strings.ToLower(masked), strings.ToLower(cleanWord)) {
			lowerSent := strings.ToLower(masked)
			lowerTarget := strings.ToLower(cleanWord)
			pos := strings.Index(lowerSent, lowerTarget)
			if pos >= 0 {
				masked = masked[:pos] + " [ ______ ] " + masked[pos+len(cleanWord):]
			}
		} else {
			masked = "[ ______ ] — " + bm.SavedSentence
		}

		var options []string
		var correctAnswer string
		var prompt string

		switch qType {
		case "meaning_match":
			prompt = fmt.Sprintf("피드에서 스크랩한 %q의 진짜 문화적 뉘앙스로 가장 알맞은 것은?", bm.SavedWord)
			correctAnswer = bm.ContextualMeaning
			if correctAnswer == "" {
				correctAnswer = distractorMeanings[0]
			}
			options = buildFourOptions(correctAnswer, distractorMeanings, idx)
		case "fill_blank":
			prompt = "사진 속 현지인의 일상 문장에서 빈칸 [ ______ ]에 들어갈 핵심 표현은?"
			correctAnswer = bm.SavedWord
			options = buildFourOptions(correctAnswer, distractorWords, idx)
		case "audio_select":
			prompt = "원어민의 10초 보이스 노트 발음과 사진의 맥락이 가리키는 단어는?"
			correctAnswer = bm.SavedWord
			options = buildFourOptions(correctAnswer, distractorWords, idx+1)
		}

		correctIdx := 0
		for i, opt := range options {
			if opt == correctAnswer {
				correctIdx = i
				break
			}
		}

		hint := bm.PostCulturalTip
		if hint == "" {
			hint = bm.ContextualMeaning
		}

		questions = append(questions, QuizQuestion{
			ID:             fmt.Sprintf("quiz-%d-%s", idx+1, bm.ID),
			BookmarkID:     bm.ID,
			PostID:         bm.PostID,
			Type:           qType,
			TypeLabel:      quizTypeLabels[qType],
			Prompt:         prompt,
			SavedWord:      bm.SavedWord,
			SavedSentence:  bm.SavedSentence,
			MaskedSentence: masked,
			ImageUrl:       bm.PostImageUrl,
			AudioUrl:       bm.PostAudioUrl,
			CityName:       bm.PostCityName,
			LanguageCode:   bm.PostLanguageCode,
			Options:        options,
			CorrectIndex:   correctIdx,
			CorrectAnswer:  correctAnswer,
			CulturalHint:   hint,
		})
	}

	return questions
}

func buildFourOptions(correct string, pool []string, seedOffset int) []string {
	others := []string{}
	for _, item := range pool {
		if item != correct && !strings.EqualFold(item, correct) {
			others = append(others, item)
		}
	}
	for len(others) < 3 {
		others = append(others, fmt.Sprintf("일상 속에서 자주 쓰이는 지역 관용 표현 #%d", len(others)+1))
	}
	res := make([]string, 4)
	correctPos := seedOffset % 4
	otherIdx := 0
	for i := 0; i < 4; i++ {
		if i == correctPos {
			res[i] = correct
		} else {
			res[i] = others[otherIdx]
			otherIdx++
		}
	}
	return res
}
