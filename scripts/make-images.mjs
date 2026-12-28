// 서비스 이미지를 만들어 apps/web/public/img 에 저장합니다.
// 키는 파일에 저장하지 않습니다: 환경변수 OPENROUTER_API_KEY 로만 받아요.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { drawPng } from "./or-image.mjs";

const out = resolve(import.meta.dirname, "../apps/web/public/img");
mkdirSync(out, { recursive: true });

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

async function one(name, prompt) {
  writeFileSync(resolve(out, `${name}.png`), await drawPng(`${prompt} ${style}`, "4:3"));
  console.log("saved", `${name}.png`);
}
import { existsSync } from "node:fs";
for (const [n, p] of Object.entries(JOBS)) { if (existsSync(resolve(out, `${n}.png`)) && !process.env.FORCE) continue; try { await one(n, p); } catch (e) { console.error(n, "실패:", e.message); } }
