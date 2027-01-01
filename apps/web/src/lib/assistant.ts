// 대시보드 AI 채팅: "마크 서버 켜 줘", "play.내도메인 을 서버에 이어 줘" 처럼 말하면 AI 가 도구로 바로 해 준다.
// 보는 일(목록 · 상태 · 로그 · DNS · 요금제 보기)은 바로 하고, 바꾸는 일(전원 · 콘솔 · 백업 · DNS · 서버 만들기 · 결제)은 사용자에게 예 · 아니오를 받고 한다.
import { launchFact } from "@aude/core/launch";
import { chat, llmReady, type OrMessage, type OrTool } from "@aude/core/llm";
import { assertAiQuota, recordAiUse } from "@aude/core/ai";
import { TOOLS, CONFIRM_TOOLS as SERVER_CONFIRM, callTool as callServerTool, type Actor } from "@/lib/mcp";
import { SHOP_TOOLS, SHOP_CONFIRM, isShopTool, callShopTool, shopSummary } from "@/lib/commerce";
import { db, t, inArray } from "@aude/db";
import { serversOf } from "@aude/core/phoneIvr";
import { listZones } from "@aude/core/zones";

type User = typeof t.users.$inferSelect;
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Pending = { tool: string; args: Record<string, unknown>; summary: string };
export type Turn = { reply: string; pending?: Pending; used?: string[]; /** AI 가 고른 다음에 할 말 (사용자가 누르면 그대로 보낸다) */ next?: string[] };

const OR_TOOLS: OrTool[] = [...TOOLS, ...SHOP_TOOLS].map((x) => ({ type: "function", function: { name: x.name, description: x.description, parameters: x.inputSchema as unknown as Record<string, unknown> } }));
const LABEL: Record<string, string> = { power_server: "전원", send_command: "콘솔 명령", create_backup: "백업", add_dns_record: "DNS 레코드 더하기", delete_dns_record: "DNS 레코드 지우기" };
const POWER: Record<string, string> = { start: "켜기", stop: "끄기", restart: "다시 시작", kill: "강제 종료" };

const CONFIRM_TOOLS = new Set([...SERVER_CONFIRM, ...SHOP_CONFIRM]);
const callTool = (user: User, actor: Actor, name: string, args: Record<string, unknown>) => (isShopTool(name) ? callShopTool(user, actor, name, args) : callServerTool(user, actor, name, args));

/** 확인 카드에 보일 한 줄 */
async function summary(user: User, tool: string, a: Record<string, unknown>) {
  if (isShopTool(tool)) return shopSummary(user, tool, a);
  const sv = String(a.server ?? ""), dm = String(a.domain ?? "");
  if (tool === "power_server") return `'${sv}' 서버 ${POWER[String(a.action)] ?? a.action}`;
  if (tool === "send_command") return `'${sv}' 콘솔에 \`${String(a.command ?? "").slice(0, 80)}\` 보내기`;
  if (tool === "create_backup") return `'${sv}' 백업 만들기`;
  if (tool === "add_dns_record") return `${dm} 에 ${a.type} ${a.name} → ${a.content} 더하기`;
  if (tool === "delete_dns_record") return `${dm} 의 레코드 지우기`;
  return LABEL[tool] ?? tool;
}

function system(ctx: { servers: { id: string; name: string }[]; domains: { id: string; name: string }[] }) {
  return `너는 Audest 호스팅의 서버 관리 도우미야. 사용자는 대부분 청소년이고, 마인크래프트 · 디스코드 봇 · 웹사이트 서버를 써.
- 사용자가 원하는 일을 도구로 직접 해. 명령어를 알려 주고 따라 하게 하지 말고, 할 수 있는 일은 네가 해.
- 서버나 도메인 이름이 애매하면 list_servers · list_domains 로 먼저 확인해.
- 바꾸는 도구(전원 · 콘솔 · 백업 · DNS 바꾸기 · 서버 만들기 · 결제)는 부르면 사용자에게 확인을 받아. 한 번에 하나씩만 불러.
- 이 채팅 하나로 Audest 의 모든 일을 해: 서버 만들기 · 주문 · 업그레이드 · 연장 · 자동 연장, 백업 · 되돌리기 · 재설치 · 삭제, 도메인 사기 · 넣기 · DNS, 웹호스팅, 포인트 충전 · 주문 취소, 알림 · 원격 관리 설정, 워크스페이스 · 초대, 상담원 문의. 메뉴로 가라고 하지 말고 도구로 해.
- 카드 결제 · 외부 계정 연동(디스코드 등) · 휴대폰 인증처럼 사용자가 그 화면에서 직접 해야 하는 일만 connect_link · 결제 링크를 줘.
- 서버를 만들기 전에는 list_plans 로 요금제와 종류를 보고, 무엇을 원하는지 애매하면 한 번만 짧게 물어(종류 · 크기 · 이름). 이름을 안 주면 알맞게 지어.
- 상태를 모르면 account_summary 로 먼저 봐.
- 돈이 드는 일은 가격을 먼저 말하고 도구를 불러. 포인트가 모자라면 카드 결제(결제 화면 링크) 또는 충전을 권해. 무료로 되는 건 무료부터 권해.
- 도구 결과에 링크([글](/주소))가 있으면 그대로 답에 넣어.
- 답은 한국어 해요체로 짧고 쉽게. 기본 용어는 풀어 쓰지 마. 거래 업체 이름은 말하지 마.
- 도구로 할 수 없는 일(비밀번호 · 계정 설정 · 환불)은 어느 메뉴에서 하는지 한 줄로 알려 줘. 카드 번호 같은 결제 정보는 채팅으로 받지 마.
- 답의 맨 끝 줄에 사용자가 이어서 말할 만한 것 2~3개를 이렇게 붙여: NEXT: 최근 로그 보여 줘 | 다시 시작해 줘
  사용자가 그대로 보낼 짧은 말(15자 안팎)로, 지금 상황에 맞는 것만. 할 게 없으면 NEXT 줄을 빼.
${ctx.servers.length ? `- 사용자가 붙인 서버: ${ctx.servers.map((x) => `${x.name} (id: ${x.id})`).join(", ")}. 서버를 따로 말하지 않으면 이 서버들 얘기야.\n` : ""}${ctx.domains.length ? `- 사용자가 붙인 도메인: ${ctx.domains.map((x) => `${x.name} (id: ${x.id})`).join(", ")}. 도메인을 따로 말하지 않으면 이 도메인들 얘기야.\n` : ""}${ctx.servers.length && ctx.domains.length ? "- 서버와 도메인을 같이 붙였으면 둘을 잇는 일(도메인에 서버 주소 넣기 등)일 수 있어. server_status 로 서버 주소를 보고 DNS 를 맞춰.\n" : ""}`;
}

/** 답 끝의 "NEXT: a | b" 줄을 떼어 다음 제안으로 */
function splitNext(text: string): { reply: string; next?: string[] } {
  const lines = text.trim().split("\n");
  const i = lines.findIndex((l) => /^\s*(NEXT|다음)\s*[:：]/i.test(l));
  if (i < 0) return { reply: text.trim() || "무엇을 도와드릴까요?" };
  const next = lines[i]!.replace(/^\s*(NEXT|다음)\s*[:：]\s*/i, "").split(/\s*[|｜]\s*/).map((x) => x.replace(/^["'“”‘’\-•\s]+|["'“”‘’\s]+$/g, "").slice(0, 40)).filter(Boolean).slice(0, 3);
  const reply = lines.filter((_, j) => j !== i).join("\n").trim();
  return { reply: reply || "무엇을 도와드릴까요?", ...(next.length ? { next } : {}) };
}

export async function assistantTurn(user: User, actor: Actor, input: { messages: ChatMsg[]; serverIds?: string[]; domainIds?: string[] }): Promise<Turn> {
  if (!llmReady()) return { reply: "지금은 AI 도우미를 쓸 수 없어요. 내 서버 · 내 도메인 화면에서 직접 할 수 있어요." };
  await assertAiQuota(user.id);
  // 붙인 것 중 이 사람이 볼 수 있는 것만 (이름만 알려 주고, 실제 일은 도구가 권한을 다시 본다)
  const sIds = new Set(input.serverIds?.slice(0, 10) ?? []), dIds = new Set(input.domainIds?.slice(0, 10) ?? []);
  const servers = sIds.size ? (await serversOf(user.id)).filter((x) => sIds.has(x.id)) : [];
  const domains = dIds.size ? (await listZones(user)).filter((z) => dIds.has(z.id)).map((z) => ({ id: z.id, name: z.name })) : [];
  const server = servers[0] ?? null;
  const msgs: OrMessage[] = [{ role: "system", content: system({ servers, domains }) + (await launchFact()) }, ...input.messages.slice(-16).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }) as OrMessage)];
  const used: string[] = [];
  let units = 0;
  try {
    for (let round = 0; round < 8; round++) {
      const r = await chat({ messages: msgs, tools: OR_TOOLS, maxTokens: 1200, temperature: 0.2 });
      units += Math.max(1, Math.ceil((r.usage.input_tokens + r.usage.output_tokens * 4) / 4000));
      if (!r.toolCalls.length) return { ...splitNext(r.text), used };
      msgs.push({ role: "assistant", content: r.text || null, tool_calls: r.toolCalls });
      for (const c of r.toolCalls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(c.function.arguments || "{}"); } catch { /* 빈 값 */ }
        if (CONFIRM_TOOLS.has(c.function.name)) {
          // 바꾸는 일은 여기서 멈추고 사용자에게 묻는다
          return { reply: splitNext(r.text).reply.replace(/^무엇을 도와드릴까요\?$/, "") || "이렇게 할까요?", pending: { tool: c.function.name, args, summary: await summary(user, c.function.name, args) }, used };
        }
        used.push(c.function.name);
        const out = await callTool(user, actor, c.function.name, args).catch((e) => `오류: ${e instanceof Error ? e.message : "실패했어요."}`);
        msgs.push({ role: "tool", tool_call_id: c.id, content: out.slice(0, 6000) });
      }
    }
    return { reply: "한 번에 하기엔 일이 많아요. 조금 나눠서 말해 주세요.", used };
  } finally {
    await recordAiUse(user.id, server?.id ?? null, units).catch(() => undefined);
  }
}

/** 확인 카드에서 "예" */
export async function runPending(user: User, actor: Actor, p: Pending): Promise<Turn> {
  if (!CONFIRM_TOOLS.has(p.tool)) return { reply: "할 수 없는 일이에요." };
  try { return { reply: await callTool(user, actor, p.tool, p.args), used: [p.tool] }; }
  catch (e) { return { reply: e instanceof Error ? e.message : "실패했어요." }; }
}


// ───── 처음 화면 제안: 가진 서버 · 도메인 상태를 보고 AI 가 고른다 (15분 기억) ─────
export type Idea = { text: string; servers: string[]; domains: string[] };
const ideaCache = new Map<string, { at: number; ideas: Idea[] }>();
export async function startIdeas(user: User, space: string | null): Promise<Idea[]> {
  const key = `${user.id}:${space ?? "me"}`, hit = ideaCache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.ideas;
  if (!llmReady()) return [];
  const all = await serversOf(user.id);
  const servers = (await db.select({ id: t.servers.id, name: t.servers.name, category: t.servers.category, status: t.servers.status, expiresAt: t.servers.expiresAt, workspaceId: t.servers.workspaceId }).from(t.servers).where(inArray(t.servers.id, all.map((x) => x.id).slice(0, 30).concat(["-"]))))
    .filter((s) => (space ? s.workspaceId === space : true)).slice(0, 10);
  const domains = (await listZones(user)).filter((z) => (space ? z.workspaceId === space : !z.workspaceId)).slice(0, 10);
  const days = (d: Date) => Math.ceil((d.getTime() - Date.now()) / 86400_000);
  const facts = [
    servers.length ? `서버: ${servers.map((s) => `${s.name}(id ${s.id}, ${s.category}, ${s.status}, ${days(s.expiresAt)}일 남음)`).join("; ")}` : "서버: 없음",
    domains.length ? `도메인: ${domains.map((z) => `${z.name}(id ${z.id}, ${z.verifiedAt || z.purchased ? "연결됨" : "연결 전"})`).join("; ")}` : "도메인: 없음",
  ].join("\n");
  const r = await chat({
    messages: [
      { role: "system", content: `Audest 호스팅 사용자의 홈 채팅창에 띄울 첫 제안 3개를 골라. 사용자가 누르면 그대로 AI 에게 보내는 짧은 말(18자 안팎, 해요체 말고 "~해 줘" · "~어때?")이야.
지금 상황에서 가장 쓸모 있는 것부터: 곧 끝나는 서버 연장, 꺼진 서버 켜기, 연결 전 도메인 마무리, 도메인을 서버에 잇기, 서버가 없으면 무료 서버 만들기 같은 것.
JSON 하나만: {"ideas":[{"text":"...","servers":["서버 id"],"domains":["도메인 id"]}]}. 관련 서버 · 도메인 id 만 넣고, 없으면 빈 배열.${await launchFact()}` },
      { role: "user", content: facts },
    ], json: true, maxTokens: 300, temperature: 0.4,
  }).catch(() => null);
  if (!r) return [];
  let ideas: Idea[] = [];
  try {
    const j = JSON.parse(r.text.replace(/^```(?:json)?|```$/g, "").trim()) as { ideas?: { text?: unknown; servers?: unknown; domains?: unknown }[] };
    const sIds = new Set(servers.map((s) => s.id)), dIds = new Set(domains.map((z) => z.id));
    ideas = (j.ideas ?? []).map((x) => ({
      text: String(x.text ?? "").trim().slice(0, 40),
      servers: (Array.isArray(x.servers) ? x.servers : []).map(String).filter((id) => sIds.has(id)),
      domains: (Array.isArray(x.domains) ? x.domains : []).map(String).filter((id) => dIds.has(id)),
    })).filter((x) => x.text).slice(0, 3);
  } catch { /* 형식이 틀리면 기본 제안을 쓴다 */ }
  await recordAiUse(user.id, null, 1).catch(() => undefined);
  ideaCache.set(key, { at: Date.now(), ideas });
  if (ideaCache.size > 5000) ideaCache.clear();
  return ideas;
}
