import { z } from "zod";
import { careOf, setNameServers, setProtect, setTransferLock, setWhoisPrivacy, transferCode, setDomainAutoRenew, blockSpoofing } from "@aude/core/domainCare";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";
import { confirmIdentity } from "@/lib/reauth";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
const secret = z.string().max(200).optional();

/** 등록 · 보호: 네임서버 · 잠금 · 기간 · 점검 */
export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); await rateLimit(`care:${u.id}`, 120, 600); return wrap(() => careOf(id, u)); });
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  await rateLimit(`care-set:${u.id}`, 40, 600);
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("ns"), list: z.array(z.string().max(253)).max(6).nullable(), secret }),
    z.object({ kind: z.literal("protect"), on: z.boolean(), secret }),
    z.object({ kind: z.literal("lock"), on: z.boolean(), secret }),
    z.object({ kind: z.literal("whois"), on: z.boolean() }),
    z.object({ kind: z.literal("autoRenew"), on: z.boolean() }),
    z.object({ kind: z.literal("spoof") }),
    z.object({ kind: z.literal("code"), secret }),
  ]));
  // 도메인을 잃을 수 있는 일은 본인 확인부터
  if (b.kind === "ns" || b.kind === "code" || ((b.kind === "protect" || b.kind === "lock") && !b.on)) await confirmIdentity(u, b.secret);
  return wrap(async () => {
    switch (b.kind) {
      case "ns": return setNameServers(id, u, b.list);
      case "protect": await setProtect(id, u, b.on); return { done: true };
      case "lock": return setTransferLock(id, u, b.on);
      case "whois": return setWhoisPrivacy(id, u, b.on);
      case "autoRenew": await setDomainAutoRenew(id, u, b.on); return { done: true };
      case "spoof": await blockSpoofing(id, u); return { done: true };
      case "code": return transferCode(id, u);
    }
  });
});
