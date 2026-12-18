import { db, t } from "@aude/db";
import { randomDigits, sha256 } from "@aude/core/security";
import { route, requireServer, rateLimit } from "@/lib/http";
import { onlineGatewayIps, publicPortFor } from "@aude/core/shield";
import { sshHost } from "@aude/core/shieldEdge";

/** `ssh <코드>@ssh.audest.kr` 로 쓰는 1회용 코드 (5분) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.write");
  await rateLimit(`sshcode:${a.user.id}`, 10, 600);
  const code = randomDigits(8);
  await db.insert(t.sshLoginCodes).values({ codeHash: sha256(code), userId: a.user.id, serverId: id, expiresAt: new Date(Date.now() + 5 * 60_000) });
  // 개발 중(주소를 정하지 않은 로컬)에는 이 컴퓨터에서 도는 게이트웨이로
  const local = !process.env.SSH_GATEWAY_HOST && process.env.NODE_ENV !== "production";
  // Audefend 게이트웨이가 실제로 살아 있을 때만 ssh.<엣지> 로 (집 IP 숨김): 밖 22 → 집 22.
  // 켜 두기만 하고 꺼져 있으면 그 주소에 DNS 가 없어서 접속이 안 됐다
  const edge = !local && (await onlineGatewayIps().catch(() => [] as string[])).length > 0;
  const host = edge ? sshHost() : process.env.SSH_GATEWAY_HOST || (local ? "localhost" : "ssh.audest.kr");
  const port = edge ? publicPortFor(Number(process.env.SSH_GATEWAY_LISTEN_PORT ?? 22)) ?? 22 : Number(process.env.SSH_GATEWAY_PORT || (local ? 2222 : 22));
  return { code, command: `ssh ${port === 22 ? "" : `-p ${port} `}${code}@${host}`, expiresInSec: 300 };
});
