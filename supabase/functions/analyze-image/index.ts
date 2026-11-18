import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_TAGS = [
  "러닝",
  "헬스",
  "산책",
  "요가",
  "홈카페",
  "카페투어",
  "자취요리",
  "야식",
  "독서",
  "다이어리",
  "전시회",
  "사진",
  "강아지",
  "고양이",
  "하늘",
  "여행",
  "코딩",
  "공부",
  "데스크셋업",
  "사이드프로젝트",
] as const;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const TAG_KEYWORD_RULES: Record<string, string[]> = {
  러닝: ["run", "running", "jog", "한강", "러닝", "달리", "페이스", "마라톤"],
  헬스: ["gym", "workout", "fitness", "헬스", "운동", "웨이트", "오운완"],
  산책: ["walk", "stroll", "park", "산책", "걷기", "공원", "한바퀴"],
  요가: ["yoga", "stretch", "pilates", "요가", "스트레칭", "명상"],
  홈카페: ["drip", "espresso", "matcha", "latte", "홈카페", "드립", "머신", "원두"],
  카페투어: ["cafe", "coffee", "bakery", "카페", "커피", "브런치", "라떼", "창가"],
  자취요리: ["cook", "recipe", "salad", "pasta", "요리", "집밥", "파스타", "포케", "자취"],
  야식: ["ramen", "chicken", "pizza", "night", "야식", "치킨", "맥주", "떡볶이"],
  독서: ["book", "read", "novel", "책", "독서", "에세이", "완독", "도서관"],
  다이어리: ["diary", "journal", "note", "다이어리", "기록", "일기", "감정", "메모"],
  전시회: ["gallery", "museum", "art", "exhibition", "전시", "미술관", "갤러리"],
  사진: ["photo", "camera", "film", "lens", "사진", "필름", "카메라", "스냅"],
  강아지: ["dog", "puppy", "강아지", "댕댕이", "반려견", "산책견"],
  고양이: ["cat", "kitten", "meow", "고양이", "냥이", "치즈냥", "집사"],
  하늘: ["sky", "sunset", "cloud", "sea", "노을", "하늘", "구름", "바다", "바닷가"],
  여행: ["travel", "trip", "jeju", "airport", "여행", "제주", "휴가", "바다"],
  코딩: ["code", "coding", "dev", "build", "코딩", "개발", "타입스크립트", "프로그래밍"],
  공부: ["study", "exam", "english", "공부", "자격증", "스터디", "필기"],
  데스크셋업: ["desk", "setup", "keyboard", "monitor", "데스크", "책상", "키보드", "조명"],
  사이드프로젝트: ["side", "project", "launch", "mvp", "사이드프로젝트", "창업", "프로덕트"],
};

async function analyzeWithGemini(
  apiKey: string,
  imageUrl: string,
  caption: string,
  allowedList: string[]
): Promise<{ is_safe: boolean; suggested_tags: string[] } | null> {
  try {
    const prompt = [
      "You are the Lensi image & lifestyle curator.",
      `Allowed tags (select strictly 1 to 3 ONLY from this list, never invent new tags): ${allowedList.join(", ")}`,
      `Caption context: "${caption || "(none)"}"`,
      `Image URL reference: "${imageUrl}"`,
      'Return pure JSON only: {"is_safe": true, "suggested_tags": ["태그1", "태그2"]}. Check NSFW/violence in caption/URL too.',
    ].join("\n");

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];

    if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
      try {
        const imgRes = await fetch(imageUrl);
        if (imgRes.ok) {
          const contentType = imgRes.headers.get("content-type") || "image/jpeg";
          if (contentType.startsWith("image/")) {
            const buf = new Uint8Array(await imgRes.arrayBuffer());
            if (buf.byteLength < 2_500_000) {
              let bin = "";
              for (let i = 0; i < buf.length; i++) {
                bin += String.fromCharCode(buf[i]);
              }
              parts.unshift({
                inlineData: {
                  mimeType: contentType.split(";")[0],
                  data: btoa(bin),
                },
              });
            }
          }
        }
      } catch {
        // Fallback to text/URL prompt if fetching image fails
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      }
    );

    if (!res.ok) return null;
    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    const filtered = (Array.isArray(parsed.suggested_tags) ? parsed.suggested_tags : [])
      .filter((t: unknown): t is string => typeof t === "string" && allowedList.includes(t))
      .slice(0, 3);
    if (filtered.length === 0) return null;
    return {
      is_safe: parsed.is_safe !== false,
      suggested_tags: filtered,
    };
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const imageUrl = typeof body.image_url === "string" ? body.image_url : "";
    const caption = typeof body.caption === "string" ? body.caption : "";
    const requestedTags = Array.isArray(body.allowed_tags)
      ? body.allowed_tags.filter((t: unknown): t is string =>
          typeof t === "string" && (ALLOWED_TAGS as readonly string[]).includes(t)
        )
      : [...ALLOWED_TAGS];
    const allowedList = requestedTags.length > 0 ? requestedTags : [...ALLOWED_TAGS];

    const haystack = `${imageUrl} ${caption}`.toLowerCase();
    const unsafePattern = /(nsfw|gore|violence|nude|weapon|explicit|porn)/i;
    if (unsafePattern.test(haystack)) {
      return new Response(
        JSON.stringify({ is_safe: false, suggested_tags: ["사진"] }),
        { headers: CORS_HEADERS }
      );
    }

    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (geminiKey) {
      const geminiResult = await analyzeWithGemini(geminiKey, imageUrl, caption, allowedList);
      if (geminiResult) {
        return new Response(JSON.stringify(geminiResult), { headers: CORS_HEADERS });
      }
    }

    const scored: { tag: string; score: number }[] = allowedList.map((tag) => {
      const keywords = TAG_KEYWORD_RULES[tag] || [];
      let score = 0;
      for (const kw of keywords) {
        if (haystack.includes(kw)) score += 1;
      }
      if (haystack.includes(tag.toLowerCase())) score += 2;
      return { tag, score };
    });

    const matched = scored
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((item) => item.tag);

    const suggestedTags = matched.length > 0 ? matched : ["카페투어", "사진"];

    return new Response(
      JSON.stringify({
        is_safe: true,
        suggested_tags: suggestedTags,
      }),
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        is_safe: true,
        suggested_tags: ["사진"],
        error: err instanceof Error ? err.message : "unknown_error",
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  }
});
