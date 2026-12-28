import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Provider = "gemini" | "groq" | "openai";
type ProviderConfig = { provider: Provider; apiKey?: string; baseUrl: string; model: string };

function providerConfig(provider: Provider): ProviderConfig {
  if (provider === "gemini") return { provider, apiKey: process.env.GEMINI_API_KEY, baseUrl: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai", model: process.env.GEMINI_MODEL || process.env.AI_MODEL || "gemini-3.5-flash-lite" };
  if (provider === "groq") {
    // AI_API_KEY is supported for projects configured with the earlier generic Groq template.
    const legacyGroqKey = process.env.AI_BASE_URL?.includes("api.groq.com") ? process.env.AI_API_KEY : undefined;
    return { provider, apiKey: process.env.GROQ_API_KEY || legacyGroqKey, baseUrl: process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1", model: process.env.GROQ_MODEL || process.env.AI_MODEL || "openai/gpt-oss-20b" };
  }
  return { provider, apiKey: process.env.OPENAI_API_KEY || process.env.AI_API_KEY, baseUrl: process.env.AI_BASE_URL || "https://api.openai.com/v1", model: process.env.OPENAI_MODEL || process.env.AI_MODEL || "gpt-4.1-mini" };
}

function isGeminiLimit(response: Response, payload: any) {
  const detail = `${payload?.error?.status || ""} ${payload?.error?.message || ""}`;
  return response.status === 429 || (response.status === 403 && /resource_exhausted|quota|rate.?limit/i.test(detail));
}

export async function POST(request: Request) {
  const provider = (process.env.AI_PROVIDER || "openai").trim().toLowerCase();
  if (provider !== "gemini" && provider !== "groq" && provider !== "openai") return NextResponse.json({ error: "AI_PROVIDER must be gemini, groq, or openai." }, { status: 500 });
  const primary = providerConfig(provider);
  if (!primary.apiKey) return NextResponse.json({ error: `AI tailoring is not connected yet. Add the server-side key for the selected ${provider} provider, or continue with the built-in draft.` }, { status: 503 });

  try {
    const { resume, jobDescription, role, company } = await request.json();
    if (typeof resume !== "string" || typeof jobDescription !== "string" || !resume.trim() || !jobDescription.trim()) {
      return NextResponse.json({ error: "Add both a resume and a job description to create a tailored draft." }, { status: 400 });
    }

    const requestBody = JSON.stringify({
      model: primary.model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You are a careful career-writing assistant. Tailor only from the candidate's supplied resume. Never invent employers, dates, credentials, metrics, tools, or experience. You may reorganize and rephrase facts, point out gaps, and use placeholders where the candidate should add a verified detail. Return JSON with keys: summary (string), skills (array of strings), bullets (array of strings), coverLetter (string), matchScore (integer 0-100), matchReasons (array of strings), gaps (array of strings). Keep the cover letter concise and natural. Score fit based on evidenced overlap, not optimism." },
        { role: "user", content: `Candidate resume:\n${resume.slice(0, 14000)}\n\nJob title: ${String(role || "").slice(0, 200)}\nCompany: ${String(company || "").slice(0, 200)}\n\nJob description:\n${jobDescription.slice(0, 12000)}` },
      ],
    });
    const invoke = async (config: ProviderConfig) => {
      const response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` }, body: JSON.stringify({ ...JSON.parse(requestBody), model: config.model }) });
      let payload: any = {};
      try { payload = await response.json(); } catch { /* Return a generic provider error below. */ }
      return { response, payload };
    };

    let used = primary;
    let { response, payload } = await invoke(primary);
    let fallbackUsed = false;
    if (provider === "gemini" && !response.ok && isGeminiLimit(response, payload)) {
      const groq = providerConfig("groq");
      if (groq.apiKey) {
        used = groq;
        fallbackUsed = true;
        ({ response, payload } = await invoke(groq));
      } else {
        return NextResponse.json({ error: "Gemini's request limit was reached. Add GROQ_API_KEY to .env.local to enable the Groq fallback." }, { status: 429 });
      }
    }
    if (!response.ok) return NextResponse.json({ error: "The AI provider could not prepare this draft. Check the selected provider, model, key, and rate limits." }, { status: response.status === 429 ? 429 : 502 });
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return NextResponse.json({ error: "The AI service returned an empty draft. Try again." }, { status: 502 });
    return NextResponse.json({ ...JSON.parse(content), aiProvider: used.provider, fallbackUsed });
  } catch {
    return NextResponse.json({ error: "Could not prepare this draft. Check your inputs and try again." }, { status: 500 });
  }
}
