import { NextResponse, type NextRequest } from "next/server";
import { apiTokenUser, HttpError } from "@/lib/http";
import { TOOLS, MCP_VERSIONS, callTool } from "@/lib/mcp";

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** MCP (Streamable HTTP, JSON 응답). Authorization: Bearer aude_… */
export async function POST(req: NextRequest) {
  let auth: Awaited<ReturnType<typeof apiTokenUser>>;
  try { auth = await apiTokenUser(req, null); }
  catch (e) {
    const status = e instanceof HttpError ? e.status : 401;
    return NextResponse.json(err(null, -32001, e instanceof Error ? e.message : "API 토큰이 필요해요."), { status, headers: status === 401 ? { "www-authenticate": 'Bearer realm="audest"' } : {} });
  }
  let input: Rpc | Rpc[];
  try { input = await req.json(); } catch { return NextResponse.json(err(null, -32700, "JSON 이 아니에요."), { status: 400 }); }
  const one = async (m: Rpc) => {
    if (m?.jsonrpc !== "2.0" || typeof m.method !== "string") return err(m?.id, -32600, "JSON-RPC 2.0 요청이 아니에요.");
    if (m.id === undefined || m.id === null) return null; // 알림(notifications/*)은 답하지 않는다
    switch (m.method) {
      case "initialize": {
        const want = String(m.params?.protocolVersion ?? "");
        return ok(m.id, {
          protocolVersion: MCP_VERSIONS.includes(want) ? want : MCP_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "audest", title: "Audest", version: "1.0.0" },
          instructions: "Audest 호스팅 서버를 다루는 도구예요. 먼저 list_servers 로 서버 이름을 확인하고, 켜고 끄거나 콘솔 명령을 보내기 전에는 사용자에게 한 번 물어보세요.",
        });
      }
      case "ping": return ok(m.id, {});
      case "tools/list": return ok(m.id, { tools: TOOLS.map(({ scope: _s, ...x }) => x) });
      case "tools/call": {
        const name = String(m.params?.name ?? ""), args = (m.params?.arguments ?? {}) as Record<string, unknown>;
        try { return ok(m.id, { content: [{ type: "text", text: await callTool(auth.user, { scopes: auth.token.scopes, workspaceId: auth.token.workspaceId, serverId: auth.token.serverId, name: auth.token.name, via: "mcp" }, name, args) }] }); }
        catch (e) { return ok(m.id, { content: [{ type: "text", text: e instanceof Error ? e.message : "실패했어요." }], isError: true }); }
      }
      default: return err(m.id, -32601, `지원하지 않는 메서드예요: ${m.method}`);
    }
  };
  const out = Array.isArray(input) ? (await Promise.all(input.slice(0, 20).map(one))).filter(Boolean) : await one(input);
  if (!out || (Array.isArray(out) && !out.length)) return new NextResponse(null, { status: 202 });
  return NextResponse.json(out);
}

/** 스트림(SSE)은 쓰지 않는다 */
export const GET = () => new NextResponse(null, { status: 405, headers: { allow: "POST" } });
export const DELETE = () => new NextResponse(null, { status: 405, headers: { allow: "POST" } });
