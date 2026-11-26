// OpenAI 호환 채팅 API 호출. monken.cloud 를 먼저 쓰고, 실패하면 OpenRouter 로 넘어간다.
// 환경변수:
//   MONKEN_API_KEY      monken.cloud 키 (https://monken.cloud/v1)
//   MONKEN_MODEL        모델 (기본 claude-haiku-5-5)
//   MONKEN_BASE_URL     기본 https://monken.cloud/v1
//   OPENROUTER_API_KEY  OpenRouter 키 (https://openrouter.ai/api/v1)
//   OPENROUTER_MODEL    모델 (기본 qwen/qwen3.7-flash: 아주 저렴, 한국어 괜찮음)

export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };
type Provider = { name: string; baseUrl: string; key: string; model: string };

/** 쓸 수 있는 제공자를 순서대로 (monken → OpenRouter). 키가 없는 곳은 뺀다 */
export function llmProviders(): Provider[] {
  const e = process.env;
  return [
    { name: "monken", baseUrl: e.MONKEN_BASE_URL || "https://monken.cloud/v1", key: e.MONKEN_API_KEY || "", model: e.MONKEN_MODEL || "claude-haiku-5-5" },
    { name: "openrouter", baseUrl: e.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1", key: e.OPENROUTER_API_KEY || "", model: e.OPENROUTER_MODEL || "qwen/qwen3.7-flash" },
  ].map((p) => ({ ...p, baseUrl: p.baseUrl.replace(/\/+$/, "") })).filter((p) => p.key);
}

export const llmReady = () => llmProviders().length > 0;

const headers = (p: Provider) => ({
  authorization: `Bearer ${p.key}`,
  "content-type": "application/json",
  // OpenRouter 가 앱을 구분하는 데 쓰는 헤더 (다른 곳은 무시)
  "HTTP-Referer": process.env.APP_URL || "https://audest.me",
  "X-Title": "Aude Host",
});

/** 모델이 비어 있으면 /models 의 첫 모델을 한 번 찾아 기억해 둔다 */
const modelCache = new Map<string, string>();
async function modelOf(p: Provider): Promise<string> {
  if (p.model) return p.model;
  const hit = modelCache.get(p.baseUrl);
  if (hit) return hit;
  const r = await fetch(`${p.baseUrl}/models`, { headers: headers(p), signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`${p.name} 모델 목록 실패 ${r.status}`);
  const j = (await r.json()) as { data?: { id: string }[] };
  const id = j.data?.[0]?.id;
  if (!id) throw new Error(`${p.name} 에 쓸 수 있는 모델이 없습니다.`);
  modelCache.set(p.baseUrl, id);
  return id;
}

/** 한 제공자에게 스트리밍으로 묻는다 */
async function streamOne(p: Provider, opts: StreamOpts): Promise<string> {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: "POST",
    signal: opts.signal ?? AbortSignal.timeout(60_000),
    headers: headers(p),
    body: JSON.stringify({ model: await modelOf(p), messages: opts.messages, stream: true, max_tokens: opts.maxTokens ?? 800, temperature: opts.temperature ?? 0.4 }),
  });
  if (!res.ok || !res.body) throw new Error(`${p.name} 호출 실패 ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);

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
      if (j.error) throw new Error(`${p.name}: ${j.error.message || "AI 오류"}`);
      const piece = j.choices?.[0]?.delta?.content;
      if (piece) { out += piece; opts.onDelta?.(piece); }
    }
  }
  return out;
}

type StreamOpts = { messages: LlmMessage[]; maxTokens?: number; temperature?: number; signal?: AbortSignal; onDelta?: (text: string) => void };

/**
 * 스트리밍으로 답을 받는다 (monken → OpenRouter 순서).
 * 앞 제공자가 글자를 하나도 내보내기 전에 실패하면 다음 제공자로 넘어간다.
 * 이미 답을 쓰던 중에 끊기면 (같은 답을 두 번 쓰지 않도록) 여기서 멈추고 예외를 던진다.
 */
export async function streamChat(opts: StreamOpts): Promise<string> {
  const list = llmProviders();
  if (!list.length) throw new Error("AI 키(MONKEN_API_KEY / OPENROUTER_API_KEY)가 설정되지 않았습니다.");
  let last: unknown;
  for (const p of list) {
    let started = false;
    try {
      const out = await streamOne(p, { ...opts, onDelta: (s) => { started = true; opts.onDelta?.(s); } });
      if (out.trim()) return out;
      throw new Error(`${p.name} 빈 답변`);
    } catch (e) {
      last = e;
      console.warn(`[llm] ${p.name} 실패${started ? " (답 도중)" : ", 다음 제공자로"}:`, e instanceof Error ? e.message : e);
      if (started) throw e;
    }
  }
  throw last instanceof Error ? last : new Error("AI 호출 실패");
}
