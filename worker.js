export default {
  async fetch(request, env) {
    // 1. 본인의 GitHub Pages / Workers 도메인만 허용 (끝에 슬래시 / 없이 입력)
    const ALLOWED_ORIGIN = "https://weight-tracker.youngdaisy.workers.dev";
    const origin = request.headers.get("Origin") || "";

    const corsHeaders = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    // 브라우저 사전 요청(Preflight) 처리
    if (request.method === "OPTIONS") {
      if (origin !== ALLOWED_ORIGIN) {
        return new Response("Forbidden", { status: 403 });
      }
      return new Response(null, { headers: corsHeaders });
    }

    // 2. 허용된 도메인 외 외부 호출 원천 차단
    if (origin !== ALLOWED_ORIGIN) {
      return new Response(JSON.stringify({ error: "허용되지 않은 접근입니다." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    try {
      // 3. 비정상적인 대용량 요청 차단 (5.0MB = 5,242,880 바이트 제한)
      const MAX_BYTES = 5_242_880;
      const contentLength = Number(request.headers.get("Content-Length") || 0);
      if (contentLength > MAX_BYTES) {
        return new Response(JSON.stringify({ error: "요청 용량이 5MB를 초과했습니다." }), {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const body = await request.json();

      // 4-A. Notion 피드백 저장 요청 처리
      if (body.type === "feedback") {
        const { category, message, contact, date } = body;
        if (!message || !message.trim()) {
          return new Response(JSON.stringify({ error: "내용이 비어 있습니다." }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const notionRes = await fetch("https://api.notion.com/v1/pages", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.NOTION_API_KEY}`,
            "Content-Type": "application/json",
            "Notion-Version": "2022-06-28",
          },
          body: JSON.stringify({
            parent: { database_id: env.NOTION_DB_ID },
            properties: {
              "내용": {
                title: [{ text: { content: message.trim().slice(0, 2000) } }],
              },
              "유형": {
                select: { name: category || "기능 제안" },
              },
              "연락처": {
                rich_text: [{ text: { content: (contact || "").trim().slice(0, 200) } }],
              },
              "접수일": {
                date: { start: date || new Date().toISOString().split("T")[0] },
              },
            },
          }),
        });

        const notionData = await notionRes.json();
        if (!notionRes.ok) {
          return new Response(JSON.stringify({ error: notionData.message || "Notion 저장 오류가 발생했습니다." }), {
            status: notionRes.status,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 4-B. 기존 Gemini 체중계 사진 OCR 요청 처리
      const { imageBase64, mimeType } = body;
      if (!imageBase64 || imageBase64.length > MAX_BYTES) {
        return new Response(JSON.stringify({ error: "유효하지 않거나 용량이 큰 이미지입니다." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${env.GEMINI_API_KEY}`;

      const geminiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: '이 체중계 사진에서 메인 체중(kg) 숫자만 정확히 읽어서 JSON 형식으로 반환해. 보조 숫자나 체지방률, 신장, 밑줄 등은 무시하고 가장 크게 표시된 체중 값만 추출해. 예: {"weight": 58.40}. 체중을 읽을 수 없으면 {"weight": null}.',
                },
                {
                  inlineData: {
                    mimeType: mimeType || "image/jpeg",
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      });

      const data = await geminiRes.json();
      return new Response(JSON.stringify(data), {
        status: geminiRes.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: "처리 중 오류가 발생했습니다." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  },
};