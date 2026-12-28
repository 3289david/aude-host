// 로그인/가입 화면 옆 이미지를 만든다. 키는 OPENROUTER_API_KEY 환경변수로만 받는다.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { drawPng } from "./or-image.mjs";

const out = resolve(import.meta.dirname, "../apps/web/public/img");
mkdirSync(out, { recursive: true });

// 모든 사이트 이미지는 홈 상품 카드와 같은 복셀 스타일 (scripts/make-images.mjs 와 같은 문구)
const style = "Stylized 3D voxel art render, isometric view, soft studio lighting, dark charcoal background, warm orange and cream accents, clean, premium, no text, no logos, no watermark. Vertical portrait composition 3:4.";
const JOBS = {
  "auth-login": "A cozy voxel control room on a floating island: a small glowing server rack, a desk with a voxel monitor showing a green console, a key and an open door glowing warm, little lanterns.",
  "auth-register": "A voxel rocket launching from a small floating island with a tiny voxel character waving, a voxel server rack and a flag next to the launch pad, puffs of voxel smoke.",
};

for (const [name, prompt] of Object.entries(JOBS)) {
  try {
    writeFileSync(resolve(out, `${name}.png`), await drawPng(`${prompt} ${style}`, "3:4"));
    console.log("saved", `${name}.png`);
  } catch (e) { console.error(name, "실패:", e.message); }
}
