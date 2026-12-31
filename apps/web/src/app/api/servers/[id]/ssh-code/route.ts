import { db, t } from "@aude/db";
import { randomInt } from "node:crypto";
import { sha256 } from "@aude/core/security";
import { route, requireServer, rateLimit } from "@/lib/http";
import { onlineGatewayIps, publicPortFor } from "@aude/core/shield";
import { sshHost } from "@aude/core/shieldEdge";

/** 헷갈리는 글자(0 · o · 1 · l · i)를 뺀 12자리: 숫자 8자리와 달리 계속 넣어 봐도 맞힐 수 없다 */
const ABC = "abcdefghjkmnpqrstuvwxyz23456789";

/** `ssh <코드>@ssh.audest.kr` 로 쓰는 1회용 코드 (5분) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.write");
  await rateLimit(`sshcode:${a.user.id}`, 10, 600);
  const code = Array.from({ length: 12 }, () => ABC[randomInt(ABC.length)]).join("");
  await db.insert(t.sshLoginCodes).values({ codeHash: sha256(code), userId: a.user.id, serverId: id, expiresAt: new Date(Date.now() + 5 * 60_000) });
  // Audefend 게이트웨이가 실제로 살아 있을 때만 ssh.<엣지> 로 (집 IP 숨김): 밖 22 → 집 22.
  // 켜 두기만 하고 꺼져 있으면 그 주소에 DNS 가 없어서 접속이 안 됐다
  const edge = (await onlineGatewayIps().catch(() => [] as string[])).length > 0;
  const host = edge ? sshHost() : process.env.SSH_GATEWAY_HOST || "ssh.audest.kr";
  const port = edge ? publicPortFor(Number(process.env.SSH_GATEWAY_LISTEN_PORT ?? 22)) ?? 22 : Number(process.env.SSH_GATEWAY_PORT || 22);
  return { code, command: `ssh ${port === 22 ? "" : `-p ${port} `}${code}@${host}`, expiresInSec: 300 };
});
