// 대표번호(070)로 문자를 보내 서버 관리.
// 070 문자 서비스가 문자가 올 때마다 /api/phone/sms 로 웹훅을 보내고, 우리는 답장(TwiML <Message>)을 돌려준다.
// 보낸 번호가 휴대폰 인증한 번호와 같고 문자 관리를 켠 사람만. 명령 끝에 비밀번호 6자리. 5번 틀리면 30분 잠금.
import { createHmac } from "node:crypto";
import { db, t, eq, and, ne, inArray, desc } from "@aude/db";
import { sha256, hashPassword, verifyPassword, safeEqual } from "./security";
import { getServerAccess, can } from "./permissions";
import { ops } from "./serverOps";
import { logActivity } from "./activity";
import { smsAnswer } from "./phoneAi";
/** 문자로 서버를 관리하는 대표번호 */
export const PHONE_NUMBER = "070-5237-0764";

// ───── 설정 (계정 화면) ─────
const digits = (s: string) => s.replace(/\D/g, "");
/** 국제 형식(+8210…)이나 010… 모두 010… 로 */
export const normalizeKr = (s: string) => { const d = digits(s); return d.startsWith("82") ? `0${d.slice(2)}` : d; };
const phoneHashOf = (s: string) => sha256(`phone:${normalizeKr(s)}`);

export async function phoneStatus(userId: string) {
  const a = await db.query.phoneAccess.findFirst({ where: eq(t.phoneAccess.userId, userId) });
  const calls = await db.select().from(t.phoneCalls).where(eq(t.phoneCalls.userId, userId)).orderBy(desc(t.phoneCalls.createdAt)).limit(20);
  return { number: process.env.PHONE_IVR_NUMBER ?? PHONE_NUMBER, access: a ? { last4: a.phoneLast4, enabled: a.enabled, locked: !!a.lockedUntil && a.lockedUntil > new Date() } : null, calls };
}

/** 켜기: 휴대폰 인증한 번호와 같은 번호만 등록할 수 있다 (남의 번호로 못 걸게) */
export async function setupPhone(user: { id: string; phoneHash: string | null; phoneVerifiedAt: Date | null }, phone: string, pin: string) {
  if (!user.phoneVerifiedAt || !user.phoneHash) throw new Error("먼저 계정 › 내 정보에서 휴대폰 인증을 해 주세요.");
  const n = normalizeKr(phone);
  if (!/^01\d{8,9}$/.test(n)) throw new Error("휴대폰 번호를 확인해 주세요.");
  if (phoneHashOf(n) !== user.phoneHash) throw new Error("휴대폰 인증한 번호만 등록할 수 있어요.");
  if (!/^\d{6}$/.test(pin) || /^(\d)\1{5}$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) throw new Error("비밀번호는 쉽게 맞힐 수 없는 숫자 6자리로 정해 주세요.");
  const values = { phoneHash: phoneHashOf(n), phoneLast4: n.slice(-4), pinHash: hashPassword(pin), enabled: true, failed: 0, lockedUntil: null };
  const taken = await db.query.phoneAccess.findFirst({ where: and(eq(t.phoneAccess.phoneHash, values.phoneHash), ne(t.phoneAccess.userId, user.id)) });
  if (taken) throw new Error("이 번호는 다른 계정에서 쓰고 있어요.");
  await db.insert(t.phoneAccess).values({ userId: user.id, ...values }).onConflictDoUpdate({ target: t.phoneAccess.userId, set: values });
  await logActivity({ userId: user.id, action: "phone.setup" });
}

export async function disablePhone(userId: string) {
  await db.delete(t.phoneAccess).where(eq(t.phoneAccess.userId, userId));
  await logActivity({ userId, action: "phone.disabled" });
}

// ───── 웹훅 확인 ─────
/** Twilio 서명: base64(HMAC-SHA1(authToken, url + 정렬한 키값)) */
export function verifyTwilio(url: string, params: Record<string, string>, signature: string) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return safeEqual(createHmac("sha1", token).update(data).digest("base64"), signature);
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

async function log(userId: string | null, callId: string | undefined, action: string, result: string, serverId?: string) {
  await db.insert(t.phoneCalls).values({ userId, callId: callId ?? null, action, result, serverId: serverId ?? null }).catch(() => undefined);
}

async function serversOf(userId: string) {
  const memberOf = await db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, userId));
  const ws = await db.select({ id: t.workspaceMembers.workspaceId }).from(t.workspaceMembers).where(eq(t.workspaceMembers.userId, userId));
  const ids = new Set(memberOf.map((m) => m.id));
  if (ws.length) for (const s of await db.select({ id: t.servers.id }).from(t.servers).where(inArray(t.servers.workspaceId, ws.map((w) => w.id)))) ids.add(s.id);
  const owned = await db.select({ id: t.servers.id }).from(t.servers).where(eq(t.servers.ownerId, userId));
  for (const s of owned) ids.add(s.id);
  if (!ids.size) return [];
  return db.select({ id: t.servers.id, name: t.servers.name }).from(t.servers).where(and(inArray(t.servers.id, [...ids]), eq(t.servers.status, "ACTIVE"))).orderBy(t.servers.createdAt).limit(9);
}

// ───── 문자로 관리 ─────
// 대표번호(070)로 문자를 보내면 답장으로 결과를 보내 준다. 켜기 · 끄기 · 다시 시작 · 상태는 끝에 비밀번호 6자리를 붙인다.
//   목록 123456          → 1. 서버이름 (켜짐) …
//   켜기 1 123456        → 1번 서버 켜기   (끄기 · 재시작 · 상태 도 같음)
//   도움말               → 사용법
const msg = (s: string) => `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${esc(s)}</Message></Response>`;
const HELP = "Audest 문자 관리\n목록 비밀번호\n켜기 번호 비밀번호\n끄기 번호 비밀번호\n재시작 번호 비밀번호\n상태 번호 비밀번호\n예) 켜기 1 123456\n궁금한 점은 그냥 보내 주세요. AI 가 답해요.";

const ACT: Record<string, "start" | "stop" | "restart" | "status"> = { 켜기: "start", 켜: "start", 시작: "start", 끄기: "stop", 꺼: "stop", 정지: "stop", 재시작: "restart", 다시시작: "restart", 리붓: "restart", 상태: "status" };
const LIST = ["목록", "리스트", "list"];
const isCommand = (cmd: string, words: string[]) => (Object.hasOwn(ACT, cmd) || LIST.includes(cmd.toLowerCase())) && (words.length === 1 || /^\d+$/.test(words[1]!));

export async function handleSms(from: string, text: string, messageId?: string): Promise<string> {
  const words = text.trim().split(/\s+/);
  const cmd = (words[0] ?? "").replace(/[.!?]$/, "");
  if (!cmd || (words.length === 1 && ["도움말", "help", "?", "사용법"].includes(cmd.toLowerCase()))) return msg(HELP);
  // 서버 관리 명령이 아니면 AI 가 답한다 (가입하지 않은 사람도). "상태 어때요?" 같은 말은 명령이 아니다
  if (!isCommand(cmd, words)) {
    const a = await smsAnswer(from, text);
    return msg(a.ok ? a.text : "Audest: 지금은 AI 상담이 어려워요. 잠시 뒤 다시 보내 주시거나 대시보드의 고객지원 채팅에 남겨 주세요.");
  }
  const access = await db.query.phoneAccess.findFirst({ where: eq(t.phoneAccess.phoneHash, phoneHashOf(from)) });
  if (!access?.enabled) return msg("Audest: 문자 관리를 켠 번호가 아니에요. 계정 > 문자 관리에서 먼저 켜 주세요.");
  if (access.lockedUntil && access.lockedUntil > new Date()) return msg("Audest: 비밀번호를 여러 번 틀려서 30분 동안 잠겼어요.");
  const pin = words[words.length - 1] ?? "";
  // 비밀번호를 빠뜨린 것은 틀린 횟수로 세지 않는다
  if (words.length === 1 || !/^\d{6}$/.test(pin)) return msg("Audest: 끝에 비밀번호 6자리를 붙여 주세요. '도움말' 을 보내면 사용법을 알려 드려요.");
  if (!verifyPassword(pin, access.pinHash)) {
    const failed = access.failed + 1;
    await db.update(t.phoneAccess).set({ failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 30 * 60_000) : null }).where(eq(t.phoneAccess.userId, access.userId));
    await log(access.userId, messageId, "sms", "wrong");
    return msg(failed >= 5 ? "Audest: 비밀번호를 다섯 번 틀려서 30분 동안 잠겼어요." : "Audest: 비밀번호가 맞지 않아요. 5번 틀리면 30분 동안 잠겨요.");
  }
  await db.update(t.phoneAccess).set({ failed: 0, lockedUntil: null }).where(eq(t.phoneAccess.userId, access.userId));
  const user = await db.query.users.findFirst({ where: eq(t.users.id, access.userId) });
  if (!user || user.banned || user.deletedAt) return msg("Audest: 이용할 수 없는 계정이에요.");
  const list = await serversOf(user.id);
  if (LIST.includes(cmd.toLowerCase())) {
    if (!list.length) return msg("Audest: 관리할 수 있는 켜진 서버가 없어요.");
    const lines = await Promise.all(list.map(async (x, i) => {
      const sv = await db.query.servers.findFirst({ where: eq(t.servers.id, x.id) });
      const r = sv ? await ops.resources(sv).catch(() => null) : null;
      return `${i + 1}. ${x.name} (${r?.state === "running" ? "켜짐" : r ? "꺼짐" : "확인 불가"})`;
    }));
    await log(user.id, messageId, "list", "ok");
    return msg(`Audest 내 서버\n${lines.join("\n")}`);
  }
  const act = ACT[cmd];
  if (!act) return msg(HELP);
  const n = Number(words[1]);
  const pick = list[n - 1];
  if (!pick) return msg("Audest: 서버 번호를 확인해 주세요. '목록 비밀번호' 를 보내면 번호를 알려 드려요.");
  const acc = await getServerAccess(pick.id, user);
  if (!acc) return msg("Audest: 서버를 찾을 수 없어요.");
  const sv = acc.server;
  if (act === "status") {
    const r = await ops.resources(sv).catch(() => null);
    await log(user.id, messageId, "status", "ok", sv.id);
    return msg(!r ? `Audest: ${sv.name} 상태를 확인하지 못했어요.` : `Audest: ${sv.name}\n${r.state === "running" ? "켜짐" : "꺼짐"} · 메모리 ${Math.round(r.memoryMb)}MB · CPU ${Math.round(r.cpuPercent)}%`);
  }
  if (!can(acc.role, "power")) return msg("Audest: 이 서버를 켜고 끌 권한이 없어요.");
  if (sv.workspaceId) {
    const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, sv.workspaceId) });
    if (ws?.ipAllowlist.length) return msg("Audest: 회사 정책으로 이 서버는 정해진 곳에서만 관리할 수 있어요.");
    const { policyBlock } = await import("./workspaces");
    if (await policyBlock(sv.workspaceId, user, "0.0.0.0")) return msg("Audest: 회사 보안 정책 때문에 문자로 관리할 수 없어요.");
  }
  try {
    await ops.power(sv, act);
    await logActivity({ userId: user.id, serverId: sv.id, action: `power.${act}`, meta: { via: "sms" } });
    await log(user.id, messageId, act, "ok", sv.id);
    return msg(`Audest: ${sv.name} 서버를 ${act === "start" ? "켰어요" : act === "stop" ? "껐어요" : "다시 시작했어요"}.`);
  } catch {
    await log(user.id, messageId, act, "error", sv.id);
    return msg(`Audest: ${sv.name} 서버에 명령을 보내지 못했어요. 잠시 뒤 다시 해 주세요.`);
  }
}
