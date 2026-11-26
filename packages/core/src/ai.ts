// AI 서버 어시스턴트: Anthropic Messages API + 도구 사용 + 위험도 기반 승인 대기열 + 무료 (티어별 하루 사용량 제한)
import { db, t, eq, and, sql, gte } from "@aude/db";
import { env } from "./env";
import { ops, type ServerRow } from "./serverOps";
import { modrinth, installModrinthVersion, onlinePlayers, playerLists, playerActions, detectLoader } from "./minecraft";
import { can, type MemberRole } from "./permissions";
import { logActivity } from "./activity";

export type AiTier = "fast" | "balanced" | "smart";

export const AI_TIERS: Record<AiTier, { label: string; model: () => string; creditsPerMTokIn: number; creditsPerMTokOut: number }> = {
  fast: { label: "빠름", model: () => process.env.AI_MODEL_FAST ?? "claude-haiku-5-5", creditsPerMTokIn: 100, creditsPerMTokOut: 500 },
  balanced: { label: "균형", model: () => process.env.AI_MODEL_BALANCED ?? "claude-sonnet-5-5", creditsPerMTokIn: 300, creditsPerMTokOut: 1500 },
  smart: { label: "고성능", model: () => process.env.AI_MODEL_SMART ?? "claude-opus-5-5", creditsPerMTokIn: 1500, creditsPerMTokOut: 7500 },
};

type Risk = "LOW" | "MEDIUM" | "HIGH";

type ToolDef = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  risk: Risk | ((input: Record<string, unknown>) => Risk);
  perm: Parameters<typeof can>[1];
  run: (s: ServerRow, input: Record<string, unknown>) => Promise<unknown>;
};

const str = (d: string) => ({ type: "string", description: d });
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, required });

const DANGEROUS_CMD = /^(stop|op|deop|ban|ban-ip|pardon|kill|whitelist off|rm |shutdown|reboot|halt)/i;

export const TOOLS: ToolDef[] = [
  { name: "plan_task", description: "여러 단계 작업을 시작하기 전에 계획을 사용자에게 보여준다.", input_schema: obj({ steps: { type: "array", items: { type: "string" } } }, ["steps"]), risk: "LOW", perm: "view", run: async (_s, i) => ({ planned: i.steps }) },
  { name: "complete_task", description: "작업 완료를 보고한다.", input_schema: obj({ summary: str("완료 요약") }, ["summary"]), risk: "LOW", perm: "view", run: async (_s, i) => ({ done: i.summary }) },
  { name: "get_server_status", description: "서버 상태와 CPU/메모리/디스크 사용량을 조회한다.", input_schema: obj({}), risk: "LOW", perm: "view", run: (s) => ops.resources(s) },
  { name: "read_console", description: "최근 콘솔 출력(최대 150줄)을 읽는다.", input_schema: obj({}), risk: "LOW", perm: "console.read", run: async (s) => (await ops.recentLogs(s)).slice(-150) },
  { name: "run_command", description: "서버 콘솔 명령을 실행하고 출력을 돌려준다.", input_schema: obj({ command: str("실행할 명령") }, ["command"]), risk: (i) => (DANGEROUS_CMD.test(String(i.command).trim()) ? "HIGH" : "MEDIUM"), perm: "console.write", run: async (s, i) => (await ops.commandWithOutput(s, String(i.command), 2000)).slice(-80) },
  { name: "list_players", description: "접속 중인 플레이어와 화이트리스트/밴/OP 목록을 조회한다. (마인크래프트)", input_schema: obj({}), risk: "LOW", perm: "players", run: async (s) => ({ online: await onlinePlayers(s), ...(await playerLists(s)) }) },
  { name: "whitelist", description: "플레이어를 화이트리스트에 추가/제거한다.", input_schema: obj({ action: { type: "string", enum: ["add", "remove"] }, player: str("플레이어 이름") }, ["action", "player"]), risk: "MEDIUM", perm: "players", run: (s, i) => (i.action === "add" ? playerActions.whitelistAdd(s, String(i.player)) : playerActions.whitelistRemove(s, String(i.player))) },
  { name: "moderate_player", description: "플레이어를 추방/밴/밴해제 한다.", input_schema: obj({ action: { type: "string", enum: ["kick", "ban", "pardon"] }, player: str("이름"), reason: str("사유") }, ["action", "player"]), risk: (i) => (i.action === "ban" ? "HIGH" : "MEDIUM"), perm: "players", run: (s, i) => (i.action === "kick" ? playerActions.kick(s, String(i.player), String(i.reason ?? "")) : i.action === "ban" ? playerActions.ban(s, String(i.player), String(i.reason ?? "")) : playerActions.pardon(s, String(i.player))) },
  { name: "search_plugins", description: "Modrinth 에서 플러그인/모드를 검색한다.", input_schema: obj({ query: str("검색어") }, ["query"]), risk: "LOW", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); const r = await modrinth.search(String(i.query), { loader, type: ["fabric", "forge", "neoforge", "quilt"].includes(loader) ? "mod" : "plugin" }); return r.hits.slice(0, 8).map((h) => ({ id: h.project_id, title: h.title, description: h.description, downloads: h.downloads, versions: h.versions.slice(-5) })); } },
  { name: "install_plugin", description: "Modrinth 프로젝트의 호환 최신 버전을 설치한다.", input_schema: obj({ projectId: str("Modrinth 프로젝트 ID"), gameVersion: str("마인크래프트 버전") }, ["projectId"]), risk: "MEDIUM", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); const vs = await modrinth.versions(String(i.projectId), loader, i.gameVersion ? String(i.gameVersion) : undefined); if (!vs[0]) throw new Error("호환 버전 없음"); return installModrinthVersion(s, vs[0].id); } },
  { name: "list_files", description: "디렉터리 파일 목록을 본다.", input_schema: obj({ directory: str("경로, 예: /") }, ["directory"]), risk: "LOW", perm: "files.read", run: async (s, i) => (await ops.files.list(s, String(i.directory))).map((f) => ({ name: f.name, file: f.is_file, size: f.size })) },
  { name: "read_file", description: "텍스트 파일 내용을 읽는다 (최대 60KB).", input_schema: obj({ path: str("파일 경로") }, ["path"]), risk: "LOW", perm: "files.read", run: async (s, i) => (await ops.files.read(s, String(i.path))).slice(0, 60_000) },
  { name: "write_file", description: "텍스트 파일을 만들거나 덮어쓴다.", input_schema: obj({ path: str("파일 경로"), content: str("내용") }, ["path", "content"]), risk: "MEDIUM", perm: "files.write", run: (s, i) => ops.files.write(s, String(i.path), String(i.content)) },
  { name: "delete_files", description: "파일/폴더를 삭제한다.", input_schema: obj({ root: str("기준 디렉터리"), files: { type: "array", items: { type: "string" } } }, ["root", "files"]), risk: "HIGH", perm: "files.write", run: (s, i) => ops.files.remove(s, String(i.root), i.files as string[]) },
  { name: "power", description: "서버 전원을 제어한다.", input_schema: obj({ action: { type: "string", enum: ["start", "stop", "restart", "kill"] } }, ["action"]), risk: (i) => (i.action === "start" ? "LOW" : i.action === "restart" ? "MEDIUM" : "HIGH"), perm: "power", run: (s, i) => ops.power(s, i.action as "start") },
  { name: "create_backup", description: "백업을 만든다.", input_schema: obj({ name: str("백업 이름") }), risk: "LOW", perm: "backups", run: (s, i) => ops.backups.create(s, i.name ? String(i.name) : undefined) },
  { name: "restore_backup", description: "백업을 복원한다. 현재 데이터가 덮어써진다.", input_schema: obj({ backupId: str("백업 ID") }, ["backupId"]), risk: "HIGH", perm: "backups", run: (s, i) => ops.backups.restore(s, String(i.backupId)) },
  { name: "create_plugin", description: "자연어 설명으로 Paper 플러그인 생성 작업을 큐에 넣는다. 결과는 플러그인 메이커 화면에서 확인/적용한다.", input_schema: obj({ description: str("플러그인 기능 설명") }, ["description"]), risk: "MEDIUM", perm: "plugins", run: async (s, i) => ({ queued: true, note: "plugin_maker", description: i.description, serverId: s.id }) },
];

function riskOf(tool: ToolDef, input: Record<string, unknown>): Risk {
  return typeof tool.risk === "function" ? tool.risk(input) : tool.risk;
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type Msg = { role: "user" | "assistant"; content: string | ContentBlock[] };

async function anthropic(model: string, system: string, messages: Msg[], tools: ToolDef[]) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model, max_tokens: 4096, system, messages,
      tools: tools.map((x) => ({ name: x.name, description: x.description, input_schema: x.input_schema })),
    }),
  });
  if (!res.ok) throw new Error(`AI 호출 실패: ${res.status} ${await res.text()}`);
  return (await res.json()) as { content: ContentBlock[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number } };
}

/**
 * AI 는 모두 무료. 대신 Claude 처럼 "사용량" 으로 제한한다:
 * 실제로 쓴 토큰을 단위로 바꿔 더하고, 지난 5시간 동안 AI_USAGE_BUDGET 을 넘으면 잠시 멈춘다.
 * 긴 작업(파일을 많이 읽는 일)은 많이, 짧은 질문은 조금 쓴다.
 * 환경변수: AI_USAGE_BUDGET (기본 300), AI_LIMIT_WINDOW_HOURS (기본 5)
 */
export const AI_USAGE_BUDGET = () => Number(process.env.AI_USAGE_BUDGET ?? 300);
export const AI_WINDOW_HOURS = () => Number(process.env.AI_LIMIT_WINDOW_HOURS ?? 5);
/** 서버 AI 가 쓰는 단계 (선택지 없이 하나) */
export const SERVER_AI_TIER: AiTier = "fast";

/** 토큰 → 사용 단위 (티어 가격 비율 그대로) */
export const usageUnits = (tier: AiTier, u: { input_tokens: number; output_tokens: number }) =>
  (u.input_tokens * AI_TIERS[tier].creditsPerMTokIn + u.output_tokens * AI_TIERS[tier].creditsPerMTokOut) / 1_000_000;

export type AiUsage = { pct: number; used: number; budget: number; resetAt: string | null; windowHours: number };

/** 지난 5시간 사용량 */
export async function aiUsage(userId: string): Promise<AiUsage> {
  const hours = AI_WINDOW_HOURS(), budget = AI_USAGE_BUDGET();
  const since = new Date(Date.now() - hours * 3600_000);
  const [r] = await db.select({ used: sql<number>`coalesce(sum((${t.activityLogs.meta}->>'units')::float), 0)::float`, first: sql<string | null>`min(${t.activityLogs.createdAt})` })
    .from(t.activityLogs)
    .where(and(eq(t.activityLogs.userId, userId), eq(t.activityLogs.action, "ai.use"), gte(t.activityLogs.createdAt, since)));
  const used = Number(r?.used ?? 0);
  return {
    used, budget, windowHours: hours,
    pct: Math.min(100, Math.round((used / budget) * 100)),
    // 가장 오래된 사용이 5시간 밖으로 빠지는 때부터 다시 여유가 생긴다
    resetAt: r?.first ? new Date(new Date(r.first).getTime() + hours * 3600_000).toISOString() : null,
  };
}

/** 사용량을 다 썼으면 막는다 */
export async function assertAiQuota(userId: string) {
  const u = await aiUsage(userId);
  if (u.used < u.budget) return;
  const at = u.resetAt ? new Date(u.resetAt).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" }) : "";
  throw new Error(`AI 사용량을 다 썼어요. ${at ? `${at}부터 다시 쓸 수 있어요.` : "잠시 뒤 다시 써 주세요."}`);
}

/** 쓴 만큼 기록 */
export async function recordAiUse(userId: string, serverId: string | null, units: number) {
  if (units > 0) await logActivity({ serverId, userId, action: "ai.use", meta: { units } });
}

/** (예전 이름 유지) 사용 토큰으로 내부 크레딧을 계산만 한다. 포인트는 빠지지 않는다 */
export async function chargeAiCredits(_userId: string, tier: AiTier, usage: { input_tokens: number; output_tokens: number }) {
  const cfg = AI_TIERS[tier];
  return Math.max(1, Math.ceil((usage.input_tokens * cfg.creditsPerMTokIn + usage.output_tokens * cfg.creditsPerMTokOut) / 1_000_000));
}

/** 자동 실행 허용 위험도. MEDIUM 이하 자동, HIGH 는 승인 대기 (서버별 설정 확장 가능) */
const AUTO_MAX: Risk = "MEDIUM";
const RANK: Record<Risk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

export type ChatTurnResult = { chatId: string; reply: string; pending: { id: string; tool: string; input: unknown; risk: Risk }[]; creditsUsed: number };

export async function aiChatTurn(input: { serverId: string; userId: string; role: MemberRole; chatId?: string; tier: AiTier; message: string }): Promise<ChatTurnResult> {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, input.serverId) });
  const user = await db.query.users.findFirst({ where: eq(t.users.id, input.userId) });
  if (!server || !user) throw new Error("서버 또는 사용자 없음");
  await assertAiQuota(user.id);

  let chat = input.chatId ? await db.query.aiChats.findFirst({ where: and(eq(t.aiChats.id, input.chatId), eq(t.aiChats.serverId, server.id), eq(t.aiChats.userId, user.id)) }) : undefined;
  if (!chat) {
    const [c] = await db.insert(t.aiChats).values({ serverId: server.id, userId: user.id, model: input.tier, messages: [] }).returning();
    chat = c!;
  }
  const messages = [...(chat.messages as Msg[]), { role: "user" as const, content: input.message }];
  const tools = TOOLS.filter((x) => can(input.role, x.perm));
  const system = `당신은 Aude Host 의 서버 관리 어시스턴트입니다. 서버 이름: ${server.name}, 종류: ${server.category}, 백엔드: ${server.backend}${server.mcLoader ? `, 로더: ${server.mcLoader}` : ""}.
사용자의 서버만 다룹니다. 도구 결과를 근거로 답하고, 모르는 것은 모른다고 말합니다. 위험한 작업(삭제, 복원, 정지, 밴)은 실행 전에 이유를 설명합니다. 한국어로 답합니다.`;

  const pending: ChatTurnResult["pending"] = [];
  let creditsUsed = 0;
  let reply = "";
  for (let step = 0; step < 8; step++) {
    const r = await anthropic(AI_TIERS[input.tier].model(), system, messages, tools);
    creditsUsed += usageUnits(input.tier, r.usage);
    messages.push({ role: "assistant", content: r.content });
    reply = r.content.filter((b): b is { type: "text"; text: string } => b.type === "text").map((b) => b.text).join("\n");
    const uses = r.content.filter((b): b is Extract<ContentBlock, { type: "tool_use" }> => b.type === "tool_use");
    if (r.stop_reason !== "tool_use" || uses.length === 0) break;

    const results: ContentBlock[] = [];
    for (const u of uses) {
      const tool = tools.find((x) => x.name === u.name);
      if (!tool) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: "권한이 없거나 존재하지 않는 도구입니다.", is_error: true });
        continue;
      }
      const risk = riskOf(tool, u.input);
      if (RANK[risk] > RANK[AUTO_MAX]) {
        const [a] = await db.insert(t.aiActions).values({ serverId: server.id, userId: user.id, chatId: chat.id, tool: tool.name, input: u.input, risk, status: "PENDING_APPROVAL" }).returning();
        pending.push({ id: a!.id, tool: tool.name, input: u.input, risk });
        results.push({ type: "tool_result", tool_use_id: u.id, content: `위험도 ${risk} 작업이라 사용자 승인 대기열에 등록했습니다(ID ${a!.id}). 승인 후 실행됩니다.` });
        continue;
      }
      try {
        const out = await tool.run(server, u.input);
        await db.insert(t.aiActions).values({ serverId: server.id, userId: user.id, chatId: chat.id, tool: tool.name, input: u.input, risk, status: "EXECUTED", output: (out ?? null) as never });
        results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out ?? { ok: true }).slice(0, 20_000) });
      } catch (e) {
        await db.insert(t.aiActions).values({ serverId: server.id, userId: user.id, chatId: chat.id, tool: tool.name, input: u.input, risk, status: "FAILED", output: { error: String(e) } });
        results.push({ type: "tool_result", tool_use_id: u.id, content: String(e), is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }

  await recordAiUse(user.id, server.id, creditsUsed);
  await db.update(t.aiChats).set({ messages: messages.slice(-60) }).where(eq(t.aiChats.id, chat.id));
  await logActivity({ serverId: server.id, userId: user.id, action: "ai.chat", meta: { creditsUsed, pending: pending.length } });
  return { chatId: chat.id, reply, pending, creditsUsed };
}

export async function decideAiAction(actionId: string, approverId: string, approve: boolean) {
  const a = await db.query.aiActions.findFirst({ where: eq(t.aiActions.id, actionId) });
  if (!a || a.status !== "PENDING_APPROVAL") throw new Error("대기 중인 작업이 아닙니다.");
  if (!approve) {
    await db.update(t.aiActions).set({ status: "REJECTED", decidedAt: new Date() }).where(eq(t.aiActions.id, actionId));
    return { status: "REJECTED" as const };
  }
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, a.serverId) });
  const tool = TOOLS.find((x) => x.name === a.tool);
  if (!server || !tool) throw new Error("서버 또는 도구 없음");
  try {
    const out = await tool.run(server, a.input as Record<string, unknown>);
    await db.update(t.aiActions).set({ status: "APPROVED", output: (out ?? null) as never, decidedAt: new Date() }).where(eq(t.aiActions.id, actionId));
    await logActivity({ serverId: server.id, userId: approverId, action: "ai.action_approved", meta: { tool: a.tool } });
    return { status: "APPROVED" as const, output: out };
  } catch (e) {
    await db.update(t.aiActions).set({ status: "FAILED", output: { error: String(e) }, decidedAt: new Date() }).where(eq(t.aiActions.id, actionId));
    throw e;
  }
}

/** 단발성 AI 호출 (모더레이션/요약/자동세팅/플러그인 생성 등) */
export async function aiComplete(tier: AiTier, system: string, user: string, maxTokens = 2048): Promise<{ text: string; usage: { input_tokens: number; output_tokens: number } }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: AI_TIERS[tier].model(), max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`AI 호출 실패: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[]; usage: { input_tokens: number; output_tokens: number } };
  return { text: data.content.filter((c) => c.type === "text").map((c) => c.text).join(""), usage: data.usage };
}

/** 이미지 분류용 (디스코드 AI 모더레이션) */
export async function aiClassifyImage(imageUrl: string): Promise<{ flagged: boolean; category: string; reason: string }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: AI_TIERS.fast.model(), max_tokens: 200,
      system: '디스코드 커뮤니티 이미지 검수. JSON 한 줄로만 답한다: {"flagged":bool,"category":"none|sexual|gore|hate|scam|other","reason":"짧은 이유"}',
      messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: imageUrl } }, { type: "text", text: "이 이미지를 분류하라." }] }],
    }),
  });
  if (!res.ok) throw new Error(`AI 이미지 분류 실패: ${res.status}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  const text = data.content.map((c) => c.text ?? "").join("");
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return { flagged: false, category: "none", reason: "분류 결과 해석 실패" };
  }
}
