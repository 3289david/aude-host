// 로그인/가입 화면 옆 이미지를 Gemini 로 만든다 (보라 우주 테마). 키는 GEMINI_API_KEY 환경변수로만 받는다.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error("GEMINI_API_KEY 가 필요합니다."); process.exit(1); }
const out = resolve(import.meta.dirname, "../apps/web/public/img");
mkdirSync(out, { recursive: true });

// 모든 사이트 이미지는 홈 상품 카드와 같은 복셀 스타일 (scripts/make-images.mjs 와 같은 문구)
const style = "Stylized 3D voxel art render, isometric view, soft studio lighting, dark charcoal background, warm orange and cream accents, clean, premium, no text, no logos, no watermark. Vertical portrait composition 3:4.";
const JOBS = {
  "auth-login": "A cozy voxel control room on a floating island: a small glowing server rack, a desk with a voxel monitor showing a green console, a key and an open door glowing warm, little lanterns.",
  "auth-register": "A voxel rocket launching from a small floating island with a tiny voxel character waving, a voxel server rack and a flag next to the launch pad, puffs of voxel smoke.",
};

const H = { "x-goog-api-key": key, "content-type": "application/json" };
const base = "https://generativelanguage.googleapis.com/v1beta";
const model = process.env.GEMINI_IMAGE_MODEL ?? "gemini-2.5-flash-image";

for (const [name, prompt] of Object.entries(JOBS)) {
  try {
    const body = { contents: [{ parts: [{ text: `${prompt} ${style}` }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4" } } };
    let r = await fetch(`${base}/models/${model}:generateContent`, { method: "POST", headers: H, body: JSON.stringify(body) });
    if (!r.ok) { delete body.generationConfig.imageConfig; r = await fetch(`${base}/models/${model}:generateContent`, { method: "POST", headers: H, body: JSON.stringify(body) }); }
    const j = await r.json();
    const b64 = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
    if (!b64) throw new Error(JSON.stringify(j).slice(0, 300));
    writeFileSync(resolve(out, `${name}.png`), Buffer.from(b64, "base64"));
    console.log("saved", `${name}.png`);
  } catch (e) { console.error(name, "실패:", e.message); }
}
