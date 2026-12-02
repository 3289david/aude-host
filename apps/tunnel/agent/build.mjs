// aude-tunnel.cjs → 혼자 실행되는 프로그램(aude-tunnel.exe)으로 묶는다 (Node 단일 실행 파일, SEA).
// 이 OS 용으로만 만들어진다. 결과물은 apps/web/public/download/ 에 넣어서 대시보드에서 받게 한다.
//   node apps/tunnel/agent/build.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../../web/public/download");
const tmp = join(here, ".build");
mkdirSync(out, { recursive: true }); mkdirSync(tmp, { recursive: true });

const win = process.platform === "win32";
const exe = join(out, win ? "aude-tunnel.exe" : `aude-tunnel-${process.platform}`);
const blob = join(tmp, "sea.blob");
writeFileSync(join(tmp, "sea.json"), JSON.stringify({ main: join(here, "aude-tunnel.cjs"), output: blob, disableExperimentalSEAWarning: true, useCodeCache: false }));

execFileSync(process.execPath, ["--experimental-sea-config", join(tmp, "sea.json")], { stdio: "inherit" });
copyFileSync(process.execPath, exe);
execFileSync(win ? "npx.cmd" : "npx", ["--yes", "postject@1.0.0-alpha.6", exe, "NODE_SEA_BLOB", blob, "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2", ...(process.platform === "darwin" ? ["--macho-segment-name", "NODE_SEA"] : [])], { stdio: "inherit", shell: win });
// Windows: 까만 콘솔 창 없이 뜨게 (PE 서브시스템을 GUI 로)
if (win) {
  const b = readFileSync(exe);
  const pe = b.readUInt32LE(0x3c);
  if (b.toString("latin1", pe, pe + 4) !== "PE\0\0") throw new Error("PE 헤더를 못 찾았어요");
  b.writeUInt16LE(2, pe + 0x5c); // IMAGE_SUBSYSTEM_WINDOWS_GUI
  writeFileSync(exe, b);
}
copyFileSync(join(here, "aude-tunnel.cjs"), join(out, "aude-tunnel.cjs"));
rmSync(tmp, { recursive: true, force: true });
console.log("built", exe);
