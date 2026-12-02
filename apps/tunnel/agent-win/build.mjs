// Aude Link Windows 앱 빌드: Windows 에 기본으로 있는 C# 컴파일러(.NET Framework 4.x)로 AudeLink.exe 를 만든다.
// 결과물은 apps/web/public/download/AudeLink.exe (대시보드 › Link 에서 받는다)
//   node apps/tunnel/agent-win/build.mjs
//
// 코드 서명 (SmartScreen "PC 보호" 경고를 없애려면 필요):
//   SIGN_PFX=인증서.pfx SIGN_PASS=비밀번호 node apps/tunnel/agent-win/build.mjs
//   signtool.exe (Windows SDK) 가 있어야 한다. 경로는 SIGNTOOL 로 바꿀 수 있다.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") { console.error("Windows 에서만 빌드할 수 있어요."); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../../web/public/download");
mkdirSync(out, { recursive: true });
const exe = join(out, "AudeLink.exe");

const fw = join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319");
const csc = join(fw, "csc.exe");
if (!existsSync(csc)) { console.error("C# 컴파일러를 찾지 못했어요:", csc); process.exit(1); }

execFileSync(csc, [
  "/nologo", "/target:winexe", "/optimize+", "/codepage:65001", "/platform:anycpu",
  `/win32icon:${join(here, "aude.ico")}`, `/out:${exe}`,
  "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll", "/r:System.Management.dll", "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll", "/r:Microsoft.VisualBasic.dll", `/r:${join(fw, "System.Web.Extensions.dll")}`,
  join(here, "AudeLink.cs"), join(here, "AudeLink.Manage.cs"),
], { stdio: "inherit" });

if (process.env.SIGN_PFX) {
  const signtool = process.env.SIGNTOOL || "signtool.exe";
  execFileSync(signtool, ["sign", "/f", process.env.SIGN_PFX, "/p", process.env.SIGN_PASS ?? "", "/fd", "SHA256", "/tr", "http://timestamp.digicert.com", "/td", "SHA256", exe], { stdio: "inherit" });
  console.log("signed");
}
console.log("built", exe);
