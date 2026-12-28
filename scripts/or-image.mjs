// 사이트 이미지 만들기에 쓰는 공통 함수 (OpenRouter). 키는 OPENROUTER_API_KEY 환경변수로만 받는다.
import sharp from "sharp";

const key = process.env.OPENROUTER_API_KEY;
if (!key) { console.error("OPENROUTER_API_KEY 가 필요합니다."); process.exit(1); }
const model = process.env.OPENROUTER_IMAGE_MODEL || "qwen/qwen-image-2.1-turbo";

/** 그림 한 장을 만들어 PNG 바이트로 돌려준다 */
export async function drawPng(prompt, aspectRatio) {
  const r = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST", signal: AbortSignal.timeout(180_000),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, prompt, aspect_ratio: aspectRatio }),
  });
  const j = await r.json().catch(() => ({}));
  const d = j.data?.[0];
  if (!r.ok || !(d?.b64_json || d?.url)) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  const raw = d.b64_json ? Buffer.from(d.b64_json, "base64") : Buffer.from(await (await fetch(d.url)).arrayBuffer());
  return sharp(raw).png().toBuffer();
}
