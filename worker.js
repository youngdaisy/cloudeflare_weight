export default {
  async fetch(request, env) {
    const allowedOrigin = "https://weight-tracker.youngdaisy.workers.dev";
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = origin === allowedOrigin ? allowedOrigin : allowedOrigin;

    const corsHeaders = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    try {
      const { imageBase64, mimeType } = await request.json();
      if (!imageBase64) {
        return new Response(JSON.stringify({ error: "이미지가 없습니다." }), {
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
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  },
};