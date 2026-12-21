// 대시보드 AI 채팅: "마크 서버 켜 줘", "play.내도메인 을 서버에 이어 줘" 처럼 말하면 AI 가 도구로 바로 해 준다.
// 보는 일(목록 · 상태 · 로그 · DNS 보기)은 바로 하고, 바꾸는 일(전원 · 콘솔 · 백업 · DNS 바꾸기)은 사용자에게 예 · 아니오를 받고 한다.
import { chat, llmReady, type OrMessage, type OrTool } from "@aude/core/llm";
import { assertAiQuota, recordAiUse } from "@aude/core/ai";
import { TOOLS, CONFIRM_TOOLS, callTool, type Actor } from "@/lib/mcp";
import { db, t, eq } from "@aude/db";

type User = typeof t.users.$inferSelect;
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Pending = { tool: string; args: Record<string, unknown>; summary: string };
export type Turn = { reply: string; pending?: Pending; used?: string[] };

const OR_TOOLS: OrTool[] = TOOLS.map((x) => ({ type: "function", function: { name: x.name, description: x.description, parameters: x.inputSchema as unknown as Record<string, unknown> } }));
const LABEL: Record<string, string> = { power_server: "전원", send_command: "콘솔 명령", create_backup: "백업", add_dns_record: "DNS 레코드 더하기", delete_dns_record: "DNS 레코드 지우기" };
const POWER: Record<string, string> = { start: "켜기", stop: "끄기", restart: "다시 시작", kill: "강제 종료" };

/** 확인 카드에 보일 한 줄 */
function summary(tool: string, a: Record<string, unknown>) {
  const sv = String(a.server ?? ""), dm = String(a.domain ?? "");
  if (tool === "power_server") return `'${sv}' 서버 ${POWER[String(a.action)] ?? a.action}`;
  if (tool === "send_command") return `'${sv}' 콘솔에 \`${String(a.command ?? "").slice(0, 80)}\` 보내기`;
  if (tool === "create_backup") return `'${sv}' 백업 만들기`;
  if (tool === "add_dns_record") return `${dm} 에 ${a.type} ${a.name} → ${a.content} 더하기`;
  if (tool === "delete_dns_record") return `${dm} 의 레코드 지우기`;
  return LABEL[tool] ?? tool;
}

function system(ctx: { server?: { id: string; name: string } | null; domain?: { id: string; name: string } | null }) {
  return `너는 Audest 호스팅의 서버 관리 도우미야. 사용자는 대부분 청소년이고, 마인크래프트 · 디스코드 봇 · 웹사이트 서버를 써.
- 사용자가 원하는 일을 도구로 직접 해. 명령어를 알려 주고 따라 하게 하지 말고, 할 수 있는 일은 네가 해.
- 서버나 도메인 이름이 애매하면 list_servers · list_domains 로 먼저 확인해.
- 바꾸는 도구(전원 · 콘솔 · 백업 · DNS 바꾸기)는 부르면 사용자에게 확인을 받아. 한 번에 하나씩만 불러.
- 답은 한국어 해요체로 짧고 쉽게. 기본 용어는 풀어 쓰지 마. 거래 업체 이름은 말하지 마.
- 도구로 할 수 없는 일(결제 · 구매 · 계정 설정)은 대시보드의 어느 메뉴에서 하는지 한 줄로 알려 줘.
${ctx.server ? `- 지금 고른 서버: ${ctx.server.name} (id: ${ctx.server.id}). 서버를 말하지 않으면 이 서버야.\n` : ""}${ctx.domain ? `- 지금 고른 도메인: ${ctx.domain.name} (id: ${ctx.domain.id}). 도메인을 말하지 않으면 이 도메인이야.\n` : ""}`;
}

export async function assistantTurn(user: User, actor: Actor, input: { messages: ChatMsg[]; serverId?: string | null; domainId?: string | null }): Promise<Turn> {
  if (!llmReady()) return { reply: "지금은 AI 도우미를 쓸 수 없어요. '직접 관리' 에서 할 수 있어요." };
  await assertAiQuota(user.id);
  const server = input.serverId ? await db.query.servers.findFirst({ where: eq(t.servers.id, input.serverId), columns: { id: true, name: true } }) : null;
  const domain = input.domainId ? await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, input.domainId), columns: { id: true, name: true } }) : null;
  const msgs: OrMessage[] = [{ role: "system", content: system({ server, domain }) }, ...input.messages.slice(-16).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }) as OrMessage)];
  const used: string[] = [];
  let units = 0;
  try {
    for (let round = 0; round < 6; round++) {
      const r = await chat({ messages: msgs, tools: OR_TOOLS, maxTokens: 1200, temperature: 0.2 });
      units += Math.max(1, Math.ceil((r.usage.input_tokens + r.usage.output_tokens * 4) / 4000));
      if (!r.toolCalls.length) return { reply: r.text.trim() || "무엇을 도와드릴까요?", used };
      msgs.push({ role: "assistant", content: r.text || null, tool_calls: r.toolCalls });
      for (const c of r.toolCalls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(c.function.arguments || "{}"); } catch { /* 빈 값 */ }
        if (CONFIRM_TOOLS.has(c.function.name)) {
          // 바꾸는 일은 여기서 멈추고 사용자에게 묻는다
          return { reply: r.text.trim() || "이렇게 할까요?", pending: { tool: c.function.name, args, summary: summary(c.function.name, args) }, used };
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

/** 슬래시 명령 · 빠른 버튼: AI 없이 도구를 바로 부른다. 강제 종료만 한 번 묻는다 */
export async function runDirect(user: User, actor: Actor, tool: string, args: Record<string, unknown>): Promise<Turn> {
  if (!TOOLS.some((x) => x.name === tool)) return { reply: "없는 명령이에요." };
  if (tool === "power_server" && args.action === "kill") return { reply: "강제 종료는 저장하지 않은 내용이 사라질 수 있어요.", pending: { tool, args, summary: summary(tool, args) } };
  try { return { reply: await callTool(user, actor, tool, args), used: [tool] }; }
  catch (e) { return { reply: e instanceof Error ? e.message : "실패했어요." }; }
}
