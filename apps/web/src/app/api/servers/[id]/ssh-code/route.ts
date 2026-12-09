import { db, t } from "@aude/db";
import { randomDigits, sha256 } from "@aude/core/security";
import { route, requireServer, rateLimit } from "@/lib/http";
import { gatewaysActive, publicPortFor } from "@aude/core/shield";
import { edgeHost } from "@aude/core/shieldEdge";

/** `ssh <코드>@ssh.aude.kr` 로 쓰는 1회용 코드 (5분) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.write");
  await rateLimit(`sshcode:${a.user.id}`, 10, 600);
  const code = randomDigits(8);
  await db.insert(t.sshLoginCodes).values({ codeHash: sha256(code), userId: a.user.id, serverId: id, expiresAt: new Date(Date.now() + 5 * 60_000) });
  // Audefend 게이트웨이가 있으면 엣지로 (집 IP 숨김): 집 22 → 게이트웨이 2200
  const edge = await gatewaysActive().catch(() => false);
  const host = edge ? edgeHost() : process.env.SSH_GATEWAY_HOST ?? "ssh.aude.kr";
  const port = edge ? publicPortFor(Number(process.env.SSH_GATEWAY_LISTEN_PORT ?? 22)) ?? 2200 : Number(process.env.SSH_GATEWAY_PORT ?? 22);
  return { code, command: `ssh ${port === 22 ? "" : `-p ${port} `}${code}@${host}`, expiresInSec: 300 };
});
