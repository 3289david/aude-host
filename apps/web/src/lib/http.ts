import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { db, t, eq, sql } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { getServerAccess, can, type Permission, type ServerAccess } from "@aude/core/permissions";
import { getUser, clientIp, type SessionUser } from "./session";
import { policyBlock } from "@aude/core/workspaces";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const bad = (m: string) => new HttpError(400, m);
export const unauthorized = () => new HttpError(401, "로그인이 필요해요.");
export const forbidden = (m = "권한이 없어요.") => new HttpError(403, m);
export const notFound = (m = "찾을 수 없어요.") => new HttpError(404, m);

export function ok(data: unknown = { ok: true }, status = 200) {
  return NextResponse.json(data, { status });
}

type Ctx<P> = { params: Promise<P> };

/**
 * 사용자에게 내부 오류 문구(패널 이름 · 환경변수 · 연결 오류 · 코드 오류)를 그대로 보이지 않는다.
 * 일부러 만든 한국어 안내(예: "만료된 사양입니다")는 그대로 둔다. 원래 내용은 서버 로그에 남는다.
 */
export function friendly(msg: string): string {
  if (/식별자가 없|Pterodactyl|pterodactyl|Wings|PTERO_/.test(msg)) return "아직 서버를 준비하는 중이에요. 잠시 뒤 다시 열어 주세요.";
  // 운영 설정이 빠진 것 (예: 환경변수 CF_API_TOKEN). 연결 문제로 보이지 않게 따로 알린다
  if (/환경변수/.test(msg)) return "이 기능은 아직 준비 중이에요. 고객지원에 알려 주세요.";
  if (/ECONN|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|fetch failed|socket|timeout|aborted|LXC|lxc|agent/i.test(msg)) return "서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
  if (/Cannot read|undefined|null|is not a function|SyntaxError|TypeError|ReferenceError|JSON|Unexpected token|violates|duplicate key|relation /.test(msg)) return "문제가 생겼어요. 잠시 뒤 다시 시도해 주세요. 계속되면 고객지원으로 알려 주세요.";
  return msg;
}

/** 라우트 핸들러 래퍼: 오류를 JSON 으로 변환 */
export function route<P = Record<string, string>>(fn: (req: NextRequest, params: P) => Promise<Response | unknown>) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      const params = ctx?.params ? await ctx.params : ({} as P);
      const r = await fn(req, params);
      if (r instanceof Response) return r;
      return NextResponse.json(r ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: friendly(e.message) }, { status: e.status });
      if (e instanceof ZodError) {
        console.warn("[api] 입력 오류", req.nextUrl.pathname, e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "));
        return NextResponse.json({ error: "입력한 내용을 다시 확인해 주세요." }, { status: 400 });
      }
      const msg = e instanceof Error ? e.message : "서버 오류";
      const shown = friendly(msg);
      // 일부러 만든 한국어 안내(예: "휴대폰 번호를 확인해 주세요")는 사용자 잘못 → 400. 그 밖은 진짜 오류 → 500 + 로그
      if (shown === msg && /[가-힣]/.test(msg)) {
        console.warn("[api] 안내", req.method, req.nextUrl.pathname, msg);
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      // 게임 패널 · 노드에 닿지 못한 것은 코드 오류가 아니다: 503 으로 짧게 남긴다
      if (/연결하지 못했어요|준비하는 중이에요|준비 중이에요/.test(shown)) {
        console.warn("[api] 연결 안 됨", req.method, req.nextUrl.pathname, msg.slice(0, 160));
        return NextResponse.json({ error: shown }, { status: 503 });
      }
      console.error("[api]", req.method, req.nextUrl.pathname, e);
      return NextResponse.json({ error: shown }, { status: 500 });
    }
  };
}

export async function body<S extends ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw bad("JSON 본문이 필요해요.");
  }
  return schema.parse(raw);
}

export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw unauthorized();
  return u;
}

export async function requireVerifiedUser(): Promise<SessionUser> {
  const u = await requireUser();
  // 데모(DEMO_MODE=true)는 메일을 못 받을 수 있어서 인증 없이 쓴다
  if (!u.emailVerifiedAt && process.env.DEMO_MODE !== "true") throw forbidden("이메일 인증이 필요해요.");
  return u;
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "ADMIN") throw forbidden();
  return u;
}

export async function requireServer(serverId: string, perm: Permission, user?: SessionUser): Promise<ServerAccess & { user: SessionUser }> {
  const u = user ?? (await requireUser());
  const access = await getServerAccess(serverId, u);
  if (!access) throw notFound("서버를 찾을 수 없어요.");
  if (!can(access.role, perm)) throw forbidden();
  if (!access.isStaff && (access.server.status === "SUSPENDED" || access.server.status === "EXPIRED") && !["view", "billing", "danger"].includes(perm)) {
    throw forbidden("정지/만료된 서버예요. 갱신 후 이용하세요.");
  }
  // 워크스페이스 보안 정책 (IP 허용 목록 · 2단계 인증 필수)
  if (access.server.workspaceId && !access.isStaff) {
    const why = await policyBlock(access.server.workspaceId, u, await clientIp());
    if (why) throw forbidden(why);
  }
  return { ...access, user: u };
}

/** .env 에는 봇 토큰 같은 비밀 값이 있어서, 파일을 고칠 수 있는 사람만 연다 */
export function guardSecretFile(a: ServerAccess, file: string) {
  const name = file.split(/[\\/]/).filter((x) => x && x !== ".").pop() ?? "";
  if (/^\.env/i.test(name.trim()) && !can(a.role, "files.write")) throw forbidden("비밀 값이 든 파일이라 볼 수 없어요.");
}

/** DB 기반 고정 윈도우 레이트리밋 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const resetAt = new Date(Date.now() + windowSec * 1000);
  const rows = await db
    .insert(t.rateLimitBuckets)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: t.rateLimitBuckets.key,
      set: {
        count: sql`case when ${t.rateLimitBuckets.resetAt} < now() then 1 else ${t.rateLimitBuckets.count} + 1 end`,
        resetAt: sql`case when ${t.rateLimitBuckets.resetAt} < now() then ${resetAt.toISOString()}::timestamptz else ${t.rateLimitBuckets.resetAt} end`,
      },
    })
    .returning({ count: t.rateLimitBuckets.count });
  if ((rows[0]?.count ?? 0) > limit) throw new HttpError(429, "요청이 너무 많아요. 잠시 후 다시 시도하세요.");
}

import { wsTokenActor } from "@aude/core/enterprise";

/** 토큰이 다룰 수 있는 서버인지 (서버 하나로 묶인 토큰 · 회사 토큰) */
export function tokenCovers(token: { serverId: string | null; workspaceId: string | null }, server: { id: string; workspaceId: string | null }) {
  if (token.serverId && token.serverId !== server.id) throw forbidden();
  if (token.workspaceId && server.workspaceId !== token.workspaceId) throw notFound("서버를 찾을 수 없어요.");
}

/** 공개 API: Authorization: Bearer aude_xxx */
export async function apiTokenUser(req: NextRequest, scope: string | null) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token.startsWith("aude_")) throw new HttpError(401, "API 토큰이 필요해요.");
  const row = await db.query.apiTokens.findFirst({ where: eq(t.apiTokens.tokenHash, sha256(token)) });
  if (!row) throw new HttpError(401, "유효하지 않은 토큰이에요.");
  if (row.expiresAt && row.expiresAt < new Date()) throw new HttpError(401, "만료된 토큰이에요.");
  // scope 가 null 이면 부르는 쪽(MCP 도구)이 따로 본다
  if (scope && !row.scopes.includes("*") && !row.scopes.includes(scope)) throw forbidden(`토큰에 ${scope} 권한이 없어요.`);
  await rateLimit(`api:${row.id}`, 120, 60);
  void db.update(t.apiTokens).set({ lastUsedAt: new Date() }).where(eq(t.apiTokens.id, row.id)).catch(() => undefined);
  // 회사 토큰: 회사(소유자 권한)로 움직이고 그 워크스페이스 서버만 다룬다
  if (row.workspaceId) {
    const a = await wsTokenActor(row.workspaceId);
    if (!a) throw new HttpError(401, "기업 기능이 꺼진 워크스페이스의 토큰이에요.");
    return { user: a.owner, token: row };
  }
  const user = await db.query.users.findFirst({ where: eq(t.users.id, row.userId) });
  if (!user || user.banned) throw new HttpError(401, "비활성 계정이에요.");
  return { user, token: row };
}

import { hasAdminArea, type AdminArea } from "@aude/core/permissions";

export async function requireAdminArea(area: AdminArea): Promise<SessionUser> {
  const u = await requireAdmin();
  if (!(await hasAdminArea(u, area))) throw forbidden(`'${area}' 관리 권한이 없어요.`);
  return u;
}
