import { z } from "zod";
import { db, t, eq, desc } from "@aude/db";
import { issueCert } from "@aude/core/sso";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

/** 내 인증서 목록 */
export const GET = route(async () => {
  const u = await requireUser();
  const rows = await db.select({ id: t.userCerts.id, name: t.userCerts.name, fingerprint: t.userCerts.fingerprint, createdAt: t.userCerts.createdAt, lastUsedAt: t.userCerts.lastUsedAt })
    .from(t.userCerts).where(eq(t.userCerts.userId, u.id)).orderBy(desc(t.userCerts.createdAt));
  return { loginUrl: process.env.CERT_HOST ? `https://${process.env.CERT_HOST}/api/auth/cert` : null, certs: rows.map((r) => ({ ...r, fingerprint: r.fingerprint.slice(0, 16) })) };
});

/** 새 인증서 만들기: 파일(.p12)과 비밀번호는 이때 한 번만 보여 준다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`cert-issue:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ name: z.string().max(40).default("인증서") }));
  try {
    const r = await issueCert(u, b.name);
    await logActivity({ userId: u.id, action: "cert.issued", meta: { name: b.name } });
    return r;
  } catch (e) { throw bad(e instanceof Error ? e.message : "만들지 못했어요."); }
});
