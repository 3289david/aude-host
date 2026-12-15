import QR from "qrcode";
import { randomInt } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { db, t, eq, and, gt } from "@aude/db";
import { randomToken, sha256, safeEqual } from "@aude/core/security";
import { accountsUrl } from "@aude/core/env";
import { route, body, rateLimit } from "@/lib/http";
import { clientIp, createSession } from "@/lib/session";
import { recordLogin } from "@/lib/auth";

/** QR 로그인 시작 (로그인하려는 컴퓨터) */
export const POST = route(async () => {
  const ip = await clientIp();
  await rateLimit(`qr:${ip}`, 30, 600);
  const poll = randomToken(24), number = String(randomInt(10, 100));
  const [q] = await db.insert(t.qrLogins).values({ pollHash: sha256(poll), number, ip, userAgent: (await headers()).get("user-agent")?.slice(0, 300) ?? null, expiresAt: new Date(Date.now() + 120_000) }).returning({ id: t.qrLogins.id });
  return { id: q!.id, poll, number, image: await QR.toDataURL(accountsUrl(`/qr?id=${q!.id}`), { margin: 1, width: 220 }) };
});

/** 휴대폰이 허락했는지 확인. 허락했으면 이 브라우저를 로그인시킨다 (한 번만) */
export const PUT = route(async (req) => {
  const b = await body(req, z.object({ id: z.string().max(60), poll: z.string().max(100), fingerprint: z.string().max(128).optional() }));
  await rateLimit(`qr-poll:${await clientIp()}`, 400, 600);
  const q = await db.query.qrLogins.findFirst({ where: eq(t.qrLogins.id, b.id) });
  if (!q || !safeEqual(q.pollHash, sha256(b.poll)) || q.expiresAt < new Date()) return { status: "EXPIRED" };
  if (q.status !== "APPROVED") return { status: q.status };
  const [won] = await db.update(t.qrLogins).set({ status: "USED" }).where(and(eq(t.qrLogins.id, q.id), eq(t.qrLogins.status, "APPROVED"), gt(t.qrLogins.expiresAt, new Date()))).returning();
  const u = won?.userId ? await db.query.users.findFirst({ where: eq(t.users.id, won.userId) }) : null;
  if (!u || u.banned || u.deletedAt) return { status: "EXPIRED" };
  await createSession(u.id);
  await recordLogin(u.id, b.fingerprint, "qr");
  return { status: "DONE" };
});
