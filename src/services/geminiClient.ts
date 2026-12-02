/** Minimal Gemini REST client: one JSON-mode call plus a readable explanation for HTTP failures. */

export interface GeminiDeps {
  fetchImpl: typeof fetch;
  apiKey?: string;
  model: string;
}

/** Turn a Gemini HTTP status into something the user can act on. */
export function describeGeminiFailure(status: number): string {
  if (status === 402 || status === 429) return `AI 額度已用完或被限流（HTTP ${status}），請到 Google AI Studio 檢查額度`;
  if (status === 400 || status === 401 || status === 403) return `AI 金鑰無效或沒有權限（HTTP ${status}）`;
  return `AI 服務暫時無法使用（HTTP ${status}）`;
}

/** Send `parts` and return the parsed JSON the model answered with. Throws with a user-readable message. */
export async function callGeminiJson(deps: GeminiDeps, parts: unknown[]): Promise<unknown> {
  if (!deps.apiKey) throw new Error('尚未設定 Gemini API 金鑰（VITE_GEMINI_API_KEY）');

  const response = await deps.fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${deps.model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': deps.apiKey },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } }),
    },
  );
  if (!response.ok) throw new Error(describeGeminiFailure(response.status));

  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('AI 沒有回傳內容');
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`AI 回傳的不是有效 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
}
