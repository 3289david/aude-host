// 모든 AI 는 OpenRouter (OpenAI 호환 API) 하나로 부른다.
// 환경변수:
//   OPENROUTER_API_KEY        OpenRouter 키 (https://openrouter.ai/keys)
//   OPENROUTER_FREE_MODEL     먼저 써 보는 무료 모델 (비우면 openrouter/free). 무료 한도가 차면 아래 유료 모델로 넘어간다. "off" 면 무료를 쓰지 않는다
//   OPENROUTER_MODEL          유료 모델 (기본 deepseek/deepseek-v4.1-flash-1214: 성능은 최상위권에 가깝고 아주 저렴)
//   OPENROUTER_VISION_MODEL   이미지를 보는 모델 (기본 qwen/qwen3.7-flash)
//   OPENROUTER_IMAGE_MODEL    그림을 만드는 모델 (기본 qwen/qwen-image-2.1-turbo)
//   OPENROUTER_STT_MODEL      말을 글자로 (기본 openai/gpt-4o-mini-transcribe)
//   OPENROUTER_TTS_MODEL      글자를 말로 (기본 qwen/qwen3-tts-1.7b), PHONE_AI_VOICE 목소리 (기본 sohee: 한국어 여성 목소리)
//   OPENROUTER_BASE_URL       기본 https://openrouter.ai/api/v1

export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };

const base = () => (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
const key = () => process.env.OPENROUTER_API_KEY || "";
/** 기본 모델 */
export const defaultModel = () => process.env.OPENROUTER_MODEL || "deepseek/deepseek-v4.1-flash-1214";
export const visionModel = () => process.env.OPENROUTER_VISION_MODEL || "qwen/qwen3.7-flash";

export const llmReady = () => !!key();
/** 화면에 보여도 되는 말로 바꾼다. 자세한 내용은 로그에만 */
function failed(status: number, detail: string): Error {
  console.error(`[llm] ${status} ${detail.slice(0, 500)}`);
  if (status === 429) return new Error("지금 AI 를 쓰는 사람이 많아요. 잠시 뒤 다시 보내 주세요.");
  if (status === 401 || status === 402 || status === 403) return new Error("지금은 AI 를 쓸 수 없어요. 고객지원에 알려 주세요.");
  return new Error("AI 가 답하지 못했어요. 잠시 뒤 다시 보내 주세요.");
}

// ───────── 무료 먼저, 다 차면 저렴한 유료 ─────────
const freeModel = () => { const m = process.env.OPENROUTER_FREE_MODEL ?? "openrouter/free"; return m === "off" ? null : m; };
/** 무료 모델을 다시 써 볼 때 (이 프로세스 안에서만 기억) */
let freeAgainAt = 0;
function coolFree(status: number, body: string) {
  const now = Date.now();
  if (status === 429 && /per-day|daily|free-models-per-day/i.test(body)) { const d = new Date(); d.setUTCHours(24, 0, 0, 0); freeAgainAt = d.getTime(); } // 하루 한도: 내일 (UTC 0시)
  else if (status === 429) freeAgainAt = now + 60_000; // 1분 한도
  else if (status === 402) freeAgainAt = now + 3600_000;
  else if (status === 400 || status === 404) freeAgainAt = now + 6 * 3600_000; // 도구 · 기능을 못 쓰는 모델
  else freeAgainAt = now + 120_000; // 서버 오류
  console.warn(`[llm] 무료 모델을 잠시 쉬고 유료로 (${status}) · ${new Date(freeAgainAt).toISOString()} 까지`);
}
/** 고른 모델이 없으면 무료 → 유료 순서 */
const modelsFor = (explicit?: string) => { if (explicit) return [explicit]; const f = freeModel(); return f && Date.now() >= freeAgainAt ? [f, defaultModel()] : [defaultModel()]; };
/** 생각하는 시간은 도구를 쓰는 서버 AI 만 짧게. 나머지는 꺼야 짧은 답이 잘리지 않고 빨리 온다.
 *  제공 업체가 여럿인 모델은 손님 글을 모아 두지 않는 곳으로만 보낸다 */
const extras = (model: string, tools: boolean) => ({ reasoning: { effort: tools ? "low" : "none" }, ...(model.startsWith("deepseek/") ? { provider: { data_collection: "deny" } } : {}) });
/** 순서대로 보내 보고, 무료 모델이 막히면 다음 모델로 */
async function send(models: string[], body: Record<string, unknown>, signal: AbortSignal): Promise<Response> {
  let last: Response | null = null;
  for (const [i, model] of models.entries()) {
    const res = await fetch(`${base()}/chat/completions`, { method: "POST", signal, headers: headers(), body: JSON.stringify({ ...body, model, ...(model === freeModel() ? {} : extras(model, !!body.tools)) }) });
    if (res.ok || i === models.length - 1 || model !== freeModel()) return res;
    coolFree(res.status, await res.text().catch(() => ""));
    last = res;
  }
  return last!;
}

const headers = () => {
  if (!key()) throw failed(401, "OPENROUTER_API_KEY 가 없음");
  return {
    authorization: `Bearer ${key()}`,
    "content-type": "application/json",
    // OpenRouter 가 앱을 구분하는 데 쓰는 헤더
    "HTTP-Referer": process.env.APP_URL || "https://audest.kr",
    "X-Title": "Audest",
  };
};

// ───────── 한 번에 받기 (도구 호출 포함) ─────────
export type OrTool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };
export type OrToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type OrContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
export type OrMessage =
  | { role: "system" | "user"; content: OrContent }
  | { role: "assistant"; content: string | null; tool_calls?: OrToolCall[]; /** 모델이 생각한 내용: 도구를 쓴 뒤 그대로 돌려줘야 이어서 생각한다 */ reasoning_details?: unknown[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type OrUsage = { input_tokens: number; output_tokens: number };

export async function chat(opts: { messages: OrMessage[]; model?: string; tools?: OrTool[]; maxTokens?: number; temperature?: number; json?: boolean; signal?: AbortSignal }) {
  const res = await send(modelsFor(opts.model), {
    messages: opts.messages,
    max_tokens: opts.maxTokens ?? 2048,
    temperature: opts.temperature ?? 0.3,
    ...(opts.tools?.length ? { tools: opts.tools, tool_choice: "auto" } : {}),
    ...(opts.json ? { response_format: { type: "json_object" } } : {}),
  }, opts.signal ?? AbortSignal.timeout(120_000));
  if (!res.ok) throw failed(res.status, await res.text().catch(() => ""));
  const j = (await res.json()) as {
    choices?: { message: { content: string | null; tool_calls?: OrToolCall[]; reasoning_details?: unknown[] }; finish_reason: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string };
  };
  if (j.error) throw failed(500, j.error.message ?? "");
  const c = j.choices?.[0];
  if (!c) throw new Error("AI 가 답을 주지 않았어요.");
  return {
    text: c.message.content ?? "",
    toolCalls: c.message.tool_calls ?? [],
    reasoning: c.message.reasoning_details,
    finish: c.finish_reason,
    usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 } as OrUsage,
  };
}

// ───────── 소리 (전화 실시간 상담) ─────────
/** 한국어 말 → 글자 (WAV) */
export async function transcribe(wav: Buffer): Promise<string> {
  const res = await fetch(`${base()}/audio/transcriptions`, {
    method: "POST", signal: AbortSignal.timeout(12_000), headers: headers(),
    body: JSON.stringify({ model: process.env.OPENROUTER_STT_MODEL || "openai/gpt-4o-mini-transcribe", language: "ko", input_audio: { data: wav.toString("base64"), format: "wav" } }),
  });
  if (!res.ok) throw new Error(`음성 인식 실패 ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return ((await res.json()) as { text?: string }).text ?? "";
}
/** 글자 → 말 (PCM16 조각을 만들어지는 대로) */
export async function* speak(text: string): AsyncGenerator<{ data: Buffer; rate: number }> {
  const res = await fetch(`${base()}/audio/speech`, {
    method: "POST", signal: AbortSignal.timeout(30_000), headers: headers(),
    body: JSON.stringify({ model: process.env.OPENROUTER_TTS_MODEL || "qwen/qwen3-tts-1.7b", voice: process.env.PHONE_AI_VOICE || "sohee", input: text, response_format: "pcm" }),
  });
  if (!res.ok || !res.body) throw new Error(`음성 합성 실패 ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const rate = Number(/rate=(\d+)/.exec(res.headers.get("content-type") ?? "")?.[1]) || 24_000;
  for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) yield { data: Buffer.from(c), rate };
}

// ───────── 그림 만들기 (서버 아이콘 등) ─────────
export const imageModel = () => process.env.OPENROUTER_IMAGE_MODEL || "qwen/qwen-image-2.1-turbo";

/** 프롬프트로 그림 한 장을 만들어 바이트로 돌려준다 (OpenRouter 이미지 API, 정사각형) */
export async function generateImage(prompt: string): Promise<Buffer> {
  const res = await fetch(`${base()}/images`, {
    method: "POST",
    signal: AbortSignal.timeout(120_000),
    headers: headers(),
    body: JSON.stringify({ model: imageModel(), prompt, aspect_ratio: "1:1" }),
  });
  if (!res.ok) throw new Error(`그림 만들기 실패 ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
  const j = (await res.json()) as { data?: { b64_json?: string; url?: string }[]; error?: { message?: string } };
  if (j.error) throw new Error(`그림 만들기 오류: ${j.error.message ?? ""}`);
  const d = j.data?.[0];
  if (d?.b64_json) return Buffer.from(d.b64_json, "base64");
  const url = d?.url;
  if (!url) throw new Error("그림이 오지 않았어요. 다시 해 주세요.");
  const img = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!img.ok) throw new Error("그림을 받지 못했어요.");
  return Buffer.from(await img.arrayBuffer());
}

// ───────── 글자가 오는 대로 받기 (고객지원 채팅 등) ─────────
type StreamOpts = { messages: LlmMessage[]; model?: string; maxTokens?: number; temperature?: number; signal?: AbortSignal; onDelta?: (text: string) => void };

export async function streamChat(opts: StreamOpts): Promise<string> {
  const res = await send(modelsFor(opts.model), { messages: opts.messages, stream: true, max_tokens: opts.maxTokens ?? 800, temperature: opts.temperature ?? 0.4 }, opts.signal ?? AbortSignal.timeout(60_000));
  if (!res.ok || !res.body) throw failed(res.status, await res.text().catch(() => ""));

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue; // ": OPENROUTER PROCESSING" 같은 주석 줄은 무시
      const data = line.slice(5).trim();
      if (data === "[DONE]") return out;
      let j: { choices?: { delta?: { content?: string | null } }[]; error?: { message?: string } };
      try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw failed(500, j.error.message ?? "");
      const piece = j.choices?.[0]?.delta?.content;
      if (piece) { out += piece; opts.onDelta?.(piece); }
    }
  }
  if (!out.trim()) throw new Error("AI 가 빈 답을 줬어요.");
  return out;
}
