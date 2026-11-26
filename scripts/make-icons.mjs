// apps/web/src/app/icon.svg 로 favicon.ico(16/32/48) 와 apple-icon.png(180) 을 만든다.
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dir = resolve(import.meta.dirname, "../apps/web/src/app");
const svg = readFileSync(resolve(dir, "icon.svg"));
const png = (size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();

writeFileSync(resolve(dir, "apple-icon.png"), await png(180));

// ICO: PNG 이미지를 그대로 담는 형식 (Windows Vista 이후 모든 브라우저 지원)
const sizes = [16, 32, 48];
const imgs = await Promise.all(sizes.map(png));
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dirs = sizes.map((s, i) => {
  const d = Buffer.alloc(16);
  d.writeUInt8(s, 0); d.writeUInt8(s, 1); d.writeUInt8(0, 2); d.writeUInt8(0, 3);
  d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6); d.writeUInt32LE(imgs[i].length, 8); d.writeUInt32LE(offset, 12);
  offset += imgs[i].length;
  return d;
});
writeFileSync(resolve(dir, "favicon.ico"), Buffer.concat([head, ...dirs, ...imgs]));
writeFileSync(resolve(import.meta.dirname, "../apps/web/public/logo-512.png"), await png(512));
console.log("favicon.ico, apple-icon.png, public/logo-512.png 생성");
