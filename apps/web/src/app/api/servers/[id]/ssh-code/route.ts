import { db, t } from "@aude/db";
import { randomDigits, sha256 } from "@aude/core/security";
import { route, requireServer, rateLimit } from "@/lib/http";

/** `ssh <코드>@ssh.aude.host` 로 쓰는 1회용 코드 (5분) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.write");
  await rateLimit(`sshcode:${a.user.id}`, 10, 600);
  const code = randomDigits(8);
  await db.insert(t.sshLoginCodes).values({ codeHash: sha256(code), userId: a.user.id, serverId: id, expiresAt: new Date(Date.now() + 5 * 60_000) });
  const host = process.env.SSH_GATEWAY_HOST ?? "ssh.aude.host";
  const port = Number(process.env.SSH_GATEWAY_PORT ?? 22);
  return { code, command: `ssh ${port === 22 ? "" : `-p ${port} `}${code}@${host}`, expiresInSec: 300 };
});
