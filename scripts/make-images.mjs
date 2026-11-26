// Gemini로 서비스 이미지를 만들어 apps/web/public/img 에 저장합니다.
// 키는 파일에 저장하지 않습니다: 환경변수 GEMINI_API_KEY 또는 실행 중 입력.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import readline from "node:readline/promises";

const out = resolve(import.meta.dirname, "../apps/web/public/img");
mkdirSync(out, { recursive: true });
let key = process.env.GEMINI_API_KEY;
if (!key) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); key = (await rl.question("Gemini API key: ")).trim(); rl.close(); }

const style = "Stylized 3D voxel art render, isometric view, soft studio lighting, dark charcoal background, warm orange and cream accents, clean, premium, no text, no logos, no watermark.";
const JOBS = {
  minecraft: "A floating voxel island with a small wooden house, a tree, a waterfall and glowing lanterns.",
  "discord-bot": "A friendly voxel robot sitting at a desk with a laptop, with a speech bubble showing three dots.",
  vps: "A stack of three voxel server units with glowing LEDs under a voxel cloud, orange cables.",
  "telegram-bot": "A cute voxel paper-plane robot delivering glowing message bubbles, floating over a small voxel platform.",
  games: "A voxel gaming setup: a floating voxel controller, a tiny dragon and a treasure chest on a voxel platform with glowing particles.",
  apps: "A voxel cube-shaped app container opening up with gears, code brackets and a rocket launching from it.",
  database: "A glowing voxel cylinder database stack with orange data blocks flowing in and out, tidy cables.",
  lavalink: "A voxel vinyl record and headphones with floating music notes and sound-wave blocks on a voxel platform.",
  teamspeak: "A voxel microphone and headset with speech-wave blocks, three tiny voxel characters chatting around it.",
  sites: "A voxel browser window floating in space with colorful blocks as page layout, a sun and a button.",
};

const H = { "x-goog-api-key": key, "content-type": "application/json" };
const base = "https://generativelanguage.googleapis.com/v1beta";
const list = await (await fetch(`${base}/models?pageSize=200`, { headers: H })).json();
if (!list.models) { console.error("모델 목록을 가져오지 못했습니다:", JSON.stringify(list).slice(0, 300)); process.exit(1); }
const names = list.models.map((m) => m.name.replace("models/", ""));
const gen = list.models.filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /image/i.test(m.name)).map((m) => m.name.replace("models/", ""));
const imagen = names.filter((n) => /^imagen/.test(n));
const model = gen.find((n) => /2\.5-flash-image/.test(n)) ?? gen[0];
console.log("generateContent image models:", gen.join(", ") || "(none)", "| imagen:", imagen.join(", ") || "(none)");

async function one(name, prompt) {
  let b64;
  if (model) {
    const body = { contents: [{ parts: [{ text: `${prompt} ${style}` }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3" } } };
    let r = await fetch(`${base}/models/${model}:generateContent`, { method: "POST", headers: H, body: JSON.stringify(body) });
    if (!r.ok) { delete body.generationConfig.imageConfig; r = await fetch(`${base}/models/${model}:generateContent`, { method: "POST", headers: H, body: JSON.stringify(body) }); }
    const j = await r.json();
    b64 = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
    if (!b64) throw new Error(JSON.stringify(j).slice(0, 300));
  } else if (imagen[0]) {
    const r = await fetch(`${base}/models/${imagen[0]}:predict`, { method: "POST", headers: H, body: JSON.stringify({ instances: [{ prompt: `${prompt} ${style}` }], parameters: { sampleCount: 1, aspectRatio: "4:3" } }) });
    const j = await r.json();
    b64 = j.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) throw new Error(JSON.stringify(j).slice(0, 300));
  } else throw new Error("이미지 모델이 없습니다.");
  writeFileSync(resolve(out, `${name}.png`), Buffer.from(b64, "base64"));
  console.log("saved", `${name}.png`);
}
import { existsSync } from "node:fs";
for (const [n, p] of Object.entries(JOBS)) { if (existsSync(resolve(out, `${n}.png`)) && !process.env.FORCE) continue; try { await one(n, p); } catch (e) { console.error(n, "실패:", e.message); } }
