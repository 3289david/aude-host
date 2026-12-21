// MCP (Model Context Protocol) 서버: Claude · Cursor 같은 AI 도구가 Audest 서버를 다룬다.
// Streamable HTTP 의 JSON 응답만 쓴다 (스트림 없음). 인증은 API 토큰(aude_…), 도구마다 토큰 권한을 본다.
// 회사 토큰이면 그 워크스페이스 서버만, 서버 하나로 묶인 토큰이면 그 서버만 다룬다.
import { db, t, eq, and, ne } from "@aude/db";
import { ops, type PowerAction } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { serversOf, channelOff } from "@aude/core/phoneIvr";
import { listZones, listRecords, createRecord, deleteRecord, zoneAccess, type RecInput } from "@aude/core/zones";
import { needsEula, ensureEulaFile } from "@aude/core/mcEula";
import { defaultAddress } from "@aude/core/domains";
import { audit } from "@aude/core/workspaces";
import { requireServer, tokenCovers, HttpError } from "@/lib/http";
import type { Permission } from "@aude/core/permissions";

export const MCP_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
/** 누가 어떤 권한으로 부르는지: API 토큰(MCP) 또는 대시보드 채팅 */
export type Actor = { scopes: string[]; workspaceId: string | null; serverId: string | null; name: string; via: "mcp" | "assistant"; /** 대시보드에서 고른 워크스페이스. 개인용이면 null */ space?: string | null };
type Token = Actor;
type User = typeof t.users.$inferSelect;

const server = { type: "string", description: "서버 ID 또는 이름 (list_servers 로 확인)" };
const domain = { type: "string", description: "도메인 ID 또는 이름 (예: example.com)" };
export const TOOLS = [
  { name: "list_servers", scope: "servers:read", description: "다룰 수 있는 서버 목록과 켜짐 · 꺼짐 상태를 보여 줘요.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "server_status", scope: "servers:read", description: "서버 하나의 상태, CPU · 메모리 · 디스크, 접속 주소를 보여 줘요.", inputSchema: { type: "object", properties: { server }, required: ["server"] }, annotations: { readOnlyHint: true } },
  { name: "power_server", scope: "servers:power", description: "서버를 켜거나 끄거나 다시 시작해요.", inputSchema: { type: "object", properties: { server, action: { type: "string", enum: ["start", "stop", "restart", "kill"] } }, required: ["server", "action"] }, annotations: { destructiveHint: true } },
  { name: "send_command", scope: "servers:console", description: "서버 콘솔에 명령을 보내고 나온 글을 돌려줘요. 예: say 안녕, whitelist add steve", inputSchema: { type: "object", properties: { server, command: { type: "string", maxLength: 500 } }, required: ["server", "command"] }, annotations: { destructiveHint: true } },
  { name: "recent_logs", scope: "servers:console", description: "최근 콘솔 로그를 보여 줘요.", inputSchema: { type: "object", properties: { server, lines: { type: "integer", minimum: 1, maximum: 200 } }, required: ["server"] }, annotations: { readOnlyHint: true } },
  { name: "create_backup", scope: "servers:backup", description: "지금 백업을 하나 만들어요.", inputSchema: { type: "object", properties: { server, name: { type: "string", maxLength: 60 } }, required: ["server"] } },
  { name: "list_domains", scope: "domains:read", description: "다룰 수 있는 도메인 목록을 보여 줘요.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "dns_records", scope: "domains:read", description: "도메인의 DNS 레코드를 보여 줘요.", inputSchema: { type: "object", properties: { domain } , required: ["domain"] }, annotations: { readOnlyHint: true } },
  { name: "add_dns_record", scope: "domains:write", description: "DNS 레코드를 하나 더해요. name 은 @ 또는 하위 이름(play), content 는 값(IP · 주소).", inputSchema: { type: "object", properties: { domain, type: { type: "string", enum: ["A", "AAAA", "CNAME", "TXT", "MX", "SRV", "CAA", "NS"] }, name: { type: "string" }, content: { type: "string" }, proxied: { type: "boolean" } }, required: ["domain", "type", "name", "content"] }, annotations: { destructiveHint: true } },
  { name: "delete_dns_record", scope: "domains:write", description: "DNS 레코드 하나를 지워요. record 는 dns_records 에서 본 id.", inputSchema: { type: "object", properties: { domain, record: { type: "string" } }, required: ["domain", "record"] }, annotations: { destructiveHint: true } },
] as const;

/** 실행하기 전에 사람에게 한 번 물어야 하는 도구 */
export const CONFIRM_TOOLS = new Set(["power_server", "send_command", "create_backup", "add_dns_record", "delete_dns_record"]);

const strip = (l: string) => l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");

async function visible(user: User, token: Token) {
  const wsId = token.workspaceId ?? token.space ?? null;
  const rows = wsId
    ? await db.select({ id: t.servers.id, name: t.servers.name, status: t.servers.status, workspaceId: t.servers.workspaceId }).from(t.servers).where(and(eq(t.servers.workspaceId, wsId), ne(t.servers.status, "DELETED")))
    : (await serversOf(user.id)).map((s) => ({ ...s, status: "ACTIVE", workspaceId: null as string | null }));
  return rows.filter((s) => !token.serverId || s.id === token.serverId);
}

async function resolve(user: User, token: Token, q: unknown, perm: Permission) {
  const key = String(q ?? "").trim();
  if (!key) throw new Error("server 를 알려 주세요.");
  const list = await visible(user, token);
  const low = key.toLowerCase();
  const hit = list.find((s) => s.id === key) ?? list.find((s) => s.name.toLowerCase() === low) ?? (() => { const f = list.filter((s) => s.name.toLowerCase().includes(low)); return f.length === 1 ? f[0] : undefined; })();
  if (!hit) throw new Error(`'${key}' 서버를 찾지 못했어요. list_servers 로 이름을 확인해 주세요.`);
  const a = await requireServer(hit.id, perm, user).catch((e) => { throw new Error(e instanceof Error ? e.message : "권한이 없어요."); });
  tokenCovers(token, a.server);
  return a.server;
}

const meta = (token: Token) => ({ via: token.via, token: token.name });
const logWs = (token: Token, action: string, s: { id: string; name: string }, extra: Record<string, unknown> = {}) =>
  token.workspaceId ? audit(token.workspaceId, null, action, { target: s.id, meta: { name: s.name, token: token.name, via: token.via, ...extra } }) : undefined;

export async function callTool(user: User, token: Token, name: string, args: Record<string, unknown>): Promise<string> {
  const tool = TOOLS.find((x) => x.name === name);
  if (!tool) throw new Error(`없는 도구예요: ${name}`);
  if (!token.scopes.includes("*") && !token.scopes.includes(tool.scope)) throw new Error(`토큰에 ${tool.scope} 권한이 없어요. 대시보드에서 권한을 더해 새 토큰을 만들어 주세요.`);
  if (token.via === "mcp" && !token.workspaceId) { const off = await channelOff(user.id, "mcp"); if (off) throw new Error(off); }

  if (name === "list_servers") {
    const list = await visible(user, token);
    if (!list.length) return "다룰 수 있는 서버가 없어요.";
    const rows = await Promise.all(list.slice(0, 50).map(async (x) => {
      const sv = await db.query.servers.findFirst({ where: eq(t.servers.id, x.id) });
      const r = sv && sv.status === "ACTIVE" ? await ops.resources(sv).catch(() => null) : null;
      return `- ${x.name} (id: ${x.id}) · ${sv?.status !== "ACTIVE" ? "사용 중 아님" : r?.state === "running" ? "켜짐" : r ? "꺼짐" : "확인 불가"}`;
    }));
    return rows.join("\n");
  }
  if (name === "server_status") {
    const sv = await resolve(user, token, args.server, "view");
    const r = await ops.resources(sv).catch(() => null);
    const addr = await defaultAddress(sv).catch(() => null);
    if (!r) return `${sv.name}: 상태를 확인하지 못했어요.`;
    return [`${sv.name} (${sv.id})`, `상태: ${r.state}`, `CPU: ${Math.round(r.cpuPercent)}%`, `메모리: ${Math.round(r.memoryMb)}MB${r.memoryLimitMb ? ` / ${r.memoryLimitMb}MB` : ""}`, `디스크: ${Math.round(r.diskMb)}MB${r.diskLimitMb ? ` / ${r.diskLimitMb}MB` : ""}`, `켜진 시간: ${Math.round(r.uptimeMs / 60_000)}분`, ...(addr ? [`접속 주소: ${addr}`] : [])].join("\n");
  }
  if (name === "power_server") {
    const action = String(args.action) as PowerAction;
    if (!["start", "stop", "restart", "kill"].includes(action)) throw new Error("action 은 start · stop · restart · kill 중 하나예요.");
    const sv = await resolve(user, token, args.server, "power");
    if (action === "start" || action === "restart") {
      if (await needsEula(sv)) throw new Error(`${sv.name} 서버는 먼저 대시보드에서 마인크래프트 EULA 에 동의해야 켤 수 있어요.`);
      await ensureEulaFile(sv);
    }
    await ops.power(sv, action);
    await logActivity({ userId: user.id, serverId: sv.id, action: `power.${action}`, meta: meta(token) });
    await logWs(token, "server.power_api", sv, { signal: action });
    return `${sv.name}: ${({ start: "켜는 중이에요", stop: "끄는 중이에요", restart: "다시 시작하는 중이에요", kill: "강제로 껐어요" })[action as "start"]}. 1분쯤 뒤 server_status 로 확인해 보세요.`;
  }
  if (name === "send_command") {
    const sv = await resolve(user, token, args.server, "console.write");
    const cmd = String(args.command ?? "").replace(/[\r\n]+/g, " ").trim().replace(sv.category === "MINECRAFT" ? /^\// : /^$/, "").slice(0, 500);
    if (!cmd) throw new Error("command 를 적어 주세요.");
    const out = await ops.commandWithOutput(sv, cmd, 2000);
    await logActivity({ userId: user.id, serverId: sv.id, action: "console.command", meta: { ...meta(token), command: cmd.slice(0, 200) } });
    await logWs(token, "server.console_api", sv, { command: cmd.slice(0, 100) });
    return `> ${cmd}\n${out.map(strip).filter((l) => l.trim()).slice(-40).join("\n") || "(나온 글이 없어요)"}`;
  }
  if (name === "recent_logs") {
    const sv = await resolve(user, token, args.server, "console.read");
    const n = Math.min(Math.max(Number(args.lines) || 50, 1), 200);
    const lines = await ops.recentLogs(sv).catch(() => [] as string[]);
    return lines.map(strip).filter((l) => l.trim()).slice(-n).join("\n") || "로그가 비어 있어요.";
  }
  if (name === "create_backup") {
    const sv = await resolve(user, token, args.server, "backups");
    await ops.backups.create(sv, String(args.name ?? "").slice(0, 60) || "AI 도구로 만든 백업");
    await logActivity({ userId: user.id, serverId: sv.id, action: "backup.create", meta: meta(token) });
    await logWs(token, "server.backup_api", sv);
    return `${sv.name}: 백업을 시작했어요. 끝나면 대시보드의 백업 탭에서 볼 수 있어요.`;
  }
  if (name === "list_domains") {
    const zs = await domainsOf(user, token);
    return zs.length ? zs.map((z) => `- ${z.name} (id: ${z.id}) · ${z.verifiedAt || z.purchased ? "연결됨" : "확인 전"}`).join("\n") : "다룰 수 있는 도메인이 없어요.";
  }
  if (name === "dns_records") {
    const z = await zoneOf(user, token, args.domain);
    const recs = await listRecords(z.id, user);
    return recs.length ? recs.slice(0, 80).map((r) => `- ${r.type} ${r.name} → ${r.content ?? JSON.stringify(r.data ?? "")}${r.proxied ? " (보호)" : ""} [id: ${r.id}]`).join("\n") : `${z.name}: 레코드가 없어요.`;
  }
  if (name === "add_dns_record") {
    const z = await zoneOf(user, token, args.domain);
    const r = await createRecord(z.id, user, { type: String(args.type) as RecInput["type"], name: String(args.name ?? "@"), content: String(args.content ?? ""), proxied: !!args.proxied });
    await logActivity({ userId: user.id, action: "dns.create", meta: { ...meta(token), domain: z.name, type: r.type, name: r.name } });
    return `${z.name}: ${r.type} ${r.name} 레코드를 더했어요.`;
  }
  if (name === "delete_dns_record") {
    const z = await zoneOf(user, token, args.domain);
    await deleteRecord(z.id, user, String(args.record ?? ""));
    await logActivity({ userId: user.id, action: "dns.delete", meta: { ...meta(token), domain: z.name } });
    return `${z.name}: 레코드를 지웠어요.`;
  }
  throw new HttpError(400, "없는 도구예요.");
}

async function domainsOf(user: User, token: Token) {
  const wsId = token.workspaceId ?? token.space ?? null;
  const all = await listZones(user);
  return all.filter((z) => (wsId ? z.workspaceId === wsId : token.via === "mcp" || !z.workspaceId));
}
async function zoneOf(user: User, token: Token, q: unknown) {
  const key = String(q ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!key) throw new Error("domain 을 알려 주세요.");
  const z = (await domainsOf(user, token)).find((x) => x.id === key || x.name.toLowerCase() === key);
  if (!z) throw new Error(`'${key}' 도메인을 찾지 못했어요. list_domains 로 확인해 주세요.`);
  return zoneAccess(z.id, user);
}
