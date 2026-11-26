// AI 플러그인 메이커: 자연어 → Paper 플러그인 소스 생성 → Maven 컴파일 → 안전성 검사 → 서버 적용
// 컴파일은 워커 호스트에서 실행되며 JDK 21 + Maven 이 필요하다.
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, normalize } from "node:path";
import { spawn } from "node:child_process";
import { db, t, eq, sql } from "@aude/db";
import { aiComplete, chargeAiCredits } from "./ai";
import { ops, type ServerRow } from "./serverOps";
import { pteroClient } from "./pterodactyl";
import { lxc } from "./lxc";
import { logActivity } from "./activity";

const PAPER_API_VERSION = process.env.PLUGIN_MAKER_PAPER_API ?? "1.21.4-R0.1-SNAPSHOT";

// 정적 검사: 서버/호스트를 위험하게 할 수 있는 API 사용 금지
const FORBIDDEN: { re: RegExp; why: string }[] = [
  { re: /\bRuntime\s*\.\s*getRuntime\b/, why: "외부 프로세스 실행" },
  { re: /\bProcessBuilder\b/, why: "외부 프로세스 실행" },
  { re: /\bSystem\s*\.\s*exit\b/, why: "JVM 종료" },
  { re: /\bjava\.net\.|\bURLConnection\b|\bHttpClient\b|\bSocket\b/, why: "네트워크 접근" },
  { re: /\bjava\.lang\.reflect\b|\.setAccessible\s*\(|\bMethodHandles\b/, why: "리플렉션" },
  { re: /\bClassLoader\b|\bdefineClass\b/, why: "동적 클래스 로딩" },
  { re: /\bsun\.misc\.Unsafe\b|\bjdk\.internal\b/, why: "내부 API" },
  { re: /\bFiles\s*\.\s*(delete|walk|move)\b|\.delete\s*\(\s*\)/, why: "파일 삭제" },
  { re: /\bnew\s+File\s*\(\s*"\//, why: "절대 경로 파일 접근" },
  { re: /dispatchCommand\s*\([^)]*"(op|deop|stop|ban-ip|whitelist off)/i, why: "위험한 콘솔 명령" },
  { re: /\bScriptEngine\b|\bNashorn\b/, why: "스크립트 엔진" },
];

export function staticScan(files: Record<string, string>): string[] {
  const issues: string[] = [];
  for (const [path, src] of Object.entries(files)) {
    for (const f of FORBIDDEN) if (f.re.test(src)) issues.push(`${path}: ${f.why}`);
  }
  return issues;
}

type GenResult = { name: string; mainClass: string; files: Record<string, string> };

async function generate(prompt: string, userId: string): Promise<GenResult> {
  const system = `You write Paper (Minecraft) plugins in Java 21 against paper-api ${PAPER_API_VERSION}.
Output ONLY one JSON object, no markdown: {"name":"PluginName","mainClass":"com.audehost.gen.<lower>.Main","files":{"src/main/java/...java":"...","src/main/resources/plugin.yml":"..."}}.
Rules: plugin.yml must have name, version 1.0.0, main, api-version '1.21', and declare every command. No networking, reflection, process execution, file deletion, or System.exit. Use only Bukkit/Paper API and the JDK standard library. Comments in Korean are fine.`;
  const r = await aiComplete("balanced", system, prompt, 8000);
  await chargeAiCredits(userId, "balanced", r.usage);
  const raw = r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1);
  const parsed = JSON.parse(raw) as GenResult;
  if (!parsed.files || !parsed.mainClass || !/^[A-Za-z][\w]{1,40}$/.test(parsed.name)) throw new Error("AI 응답 형식이 올바르지 않습니다.");
  for (const p of Object.keys(parsed.files)) {
    const n = normalize(p);
    if (n.startsWith("..") || n.startsWith("/") || !n.startsWith("src/main/")) throw new Error(`허용되지 않은 경로: ${p}`);
  }
  return parsed;
}

function pom(name: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.audehost.gen</groupId>
  <artifactId>${name}</artifactId>
  <version>1.0.0</version>
  <packaging>jar</packaging>
  <properties><maven.compiler.release>21</maven.compiler.release><project.build.sourceEncoding>UTF-8</project.build.sourceEncoding></properties>
  <repositories><repository><id>papermc</id><url>https://repo.papermc.io/repository/maven-public/</url></repository></repositories>
  <dependencies><dependency><groupId>io.papermc.paper</groupId><artifactId>paper-api</artifactId><version>${PAPER_API_VERSION}</version><scope>provided</scope></dependency></dependencies>
  <build><finalName>${name}</finalName></build>
</project>`;
}

function run(cmd: string, args: string[], cwd: string, timeoutMs: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, MAVEN_OPTS: "-Xmx768m" } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out }); });
    p.on("error", (e) => { clearTimeout(timer); resolve({ code: -1, out: String(e) }); });
  });
}

async function appendJobLog(id: string, line: string) {
  await db.update(t.pluginBuildJobs).set({ log: sql`${t.pluginBuildJobs.log} || ${line + "\n"}` }).where(eq(t.pluginBuildJobs.id, id));
}

/** 워커가 큐의 작업을 처리 */
export async function processPluginJob(jobId: string) {
  const job = await db.query.pluginBuildJobs.findFirst({ where: eq(t.pluginBuildJobs.id, jobId) });
  if (!job || job.status !== "QUEUED") return;
  const setStatus = (status: string, extra: Partial<typeof t.pluginBuildJobs.$inferInsert> = {}) =>
    db.update(t.pluginBuildJobs).set({ status, ...extra }).where(eq(t.pluginBuildJobs.id, jobId));
  const dir = await mkdtemp(join(tmpdir(), "aude-plugin-"));
  try {
    await setStatus("GENERATING");
    await appendJobLog(jobId, "AI 소스 생성 중");
    let gen = await generate(job.prompt, job.userId);
    await setStatus("SCANNING", { source: gen.files });
    let issues = staticScan(gen.files);
    if (issues.length) {
      await appendJobLog(jobId, `안전성 검사 실패, 재생성: ${issues.join("; ")}`);
      gen = await generate(`${job.prompt}\n\n이전 결과가 금지 API 를 사용했습니다(${issues.join(", ")}). 이를 쓰지 말고 다시 작성하세요.`, job.userId);
      issues = staticScan(gen.files);
      if (issues.length) throw new Error(`안전성 검사 실패: ${issues.join("; ")}`);
      await setStatus("SCANNING", { source: gen.files });
    }
    await appendJobLog(jobId, "안전성 검사 통과");
    await setStatus("COMPILING");
    await writeFile(join(dir, "pom.xml"), pom(gen.name));
    for (const [p, src] of Object.entries(gen.files)) {
      await mkdir(dirname(join(dir, p)), { recursive: true });
      await writeFile(join(dir, p), src);
    }
    const r = await run(process.env.MAVEN_BIN ?? "mvn", ["-q", "-B", "package"], dir, 300_000);
    if (r.code !== 0) throw new Error(`컴파일 실패:\n${r.out.slice(-4000)}`);
    await appendJobLog(jobId, "컴파일 성공");
    const outDir = process.env.PLUGIN_MAKER_OUT ?? join(tmpdir(), "aude-plugins");
    await mkdir(outDir, { recursive: true });
    const jarPath = join(outDir, `${jobId}.jar`);
    await writeFile(jarPath, await readFile(join(dir, "target", `${gen.name}.jar`)));
    await setStatus("READY", { jarPath });
    await appendJobLog(jobId, `${gen.name}.jar 준비 완료`);
  } catch (e) {
    await appendJobLog(jobId, String(e instanceof Error ? e.message : e));
    await setStatus("FAILED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** 바이너리 파일 업로드 (Pterodactyl 업로드 URL 에 multipart / LXC 에이전트 raw) */
export async function uploadBinary(server: ServerRow, dir: string, filename: string, data: Buffer) {
  if (server.backend === "LXC") {
    const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId!) });
    return lxc.uploadFile(node!, server.lxcName!, `${dir.replace(/\/$/, "")}/${filename}`, data);
  }
  const url = await pteroClient.uploadUrl(server.pteroIdentifier!);
  const form = new FormData();
  form.append("files", new Blob([new Uint8Array(data)]), filename);
  const res = await fetch(`${url}&directory=${encodeURIComponent(dir)}`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`업로드 실패 ${res.status}`);
}

export async function applyPluginJob(jobId: string, userId: string) {
  const job = await db.query.pluginBuildJobs.findFirst({ where: eq(t.pluginBuildJobs.id, jobId) });
  if (!job || job.status !== "READY" || !job.jarPath) throw new Error("적용할 수 있는 상태가 아닙니다.");
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, job.serverId) });
  if (!server) throw new Error("서버 없음");
  const name = /"name"\s*:\s*"([^"]+)"/.exec(JSON.stringify(job.source ?? {}))?.[1];
  const yml = Object.entries(job.source ?? {}).find(([p]) => p.endsWith("plugin.yml"))?.[1] ?? "";
  const pluginName = /^name:\s*['"]?([\w-]+)/m.exec(yml)?.[1] ?? name ?? `AudePlugin-${jobId.slice(0, 6)}`;
  await uploadBinary(server, "/plugins", `${pluginName}.jar`, await readFile(job.jarPath));
  await db.update(t.pluginBuildJobs).set({ status: "APPLIED" }).where(eq(t.pluginBuildJobs.id, jobId));
  await logActivity({ serverId: server.id, userId, action: "plugin_maker.applied", meta: { plugin: pluginName } });
  return { plugin: pluginName, note: "서버를 재시작하면 플러그인이 로드됩니다." };
}

/** 커뮤니티 프리셋 썸네일: AI 가 만든 SVG 를 정화해서 data URI 로 저장 */
export async function generatePresetThumbnail(title: string, description: string, userId: string): Promise<string> {
  const r = await aiComplete("fast", "Return ONLY a single <svg> element, 640x360 viewBox, flat illustration, no text elements, no scripts, no external references.", `서버 프리셋 썸네일: ${title} - ${description}`, 3000);
  await chargeAiCredits(userId, "fast", r.usage);
  let svg = r.text.slice(r.text.indexOf("<svg"), r.text.lastIndexOf("</svg>") + 6);
  if (!svg.startsWith("<svg")) throw new Error("썸네일 생성 실패");
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "");
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
