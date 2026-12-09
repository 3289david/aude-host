import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { ptero, pteroClient } from "@aude/core/pterodactyl";
import { lxc } from "@aude/core/lxc";
import { logActivity } from "@aude/core/activity";
import { randomToken } from "@aude/core/security";
import { route, requireServer, body, bad } from "@/lib/http";
import { gatewaysActive, publicPortFor } from "@aude/core/shield";
import { sftpHost } from "@aude/core/shieldEdge";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "files.read");
  const s = a.server;
  if (s.backend === "LXC") {
    const node = s.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, s.nodeId) }) : null;
    return { kind: "ssh", host: s.lxcIp ?? node?.publicIp, port: 22, username: s.sshUser, note: "비밀번호는 'SSH 계정 생성'으로 발급합니다." };
  }
  const det = (await pteroClient.details(s.pteroIdentifier!)) as { sftp_details?: { ip: string; port: number } };
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, s.ownerId) });
  const pu = owner?.pteroUserId ? await ptero.getUser(owner.pteroUserId) : null;
  // Audefend 게이트웨이가 있으면 SFTP 도 엣지로 (패널 노드 주소 = 집 IP 를 보여 주지 않음)
  const edge = det.sftp_details?.port && (await gatewaysActive().catch(() => false)) ? publicPortFor(det.sftp_details.port) : null;
  return { kind: "sftp", host: edge ? sftpHost() : process.env.SFTP_PUBLIC_HOST || det.sftp_details?.ip, port: edge ?? det.sftp_details?.port, username: pu ? `${pu.username}.${s.pteroIdentifier}` : null, note: "비밀번호는 아래에서 SFTP 비밀번호를 설정해 사용합니다." };
});

/** SFTP 비밀번호(패널 계정 비밀번호) 설정 / LXC 는 SSH 계정 생성 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  const s = a.server;
  if (a.server.ownerId !== a.user.id && !a.isStaff) throw bad("소유자만 설정할 수 있어요.");
  if (s.backend === "LXC") {
    const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, s.nodeId!) });
    const r = await lxc.setupSsh(node!, s.lxcName!, s.sshUser ?? "aude");
    await db.update(t.servers).set({ sshUser: r.user }).where(eq(t.servers.id, id));
    await logActivity({ serverId: id, userId: a.user.id, action: "ssh.credentials_reset" });
    return r;
  }
  // 비밀번호를 직접 정하거나(password), 새로 받는다(generate: 만들어서 한 번만 보여 준다)
  const b = await body(req, z.object({ password: z.string().min(8).max(100).optional(), generate: z.boolean().optional() }));
  const password = b.generate ? randomToken(18).replace(/[^A-Za-z0-9]/g, "").slice(0, 16) : b.password;
  if (!password) throw bad("비밀번호를 넣어 주세요.");
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, s.ownerId) });
  if (!owner?.pteroUserId) throw bad("패널 계정이 없어요.");
  const pu = await ptero.getUser(owner.pteroUserId);
  await ptero.setUserPassword(owner.pteroUserId, pu, password);
  await logActivity({ serverId: id, userId: a.user.id, action: "sftp.password_set" }); // 비밀번호는 기록하지 않는다
  return b.generate ? { ok: true, password } : { ok: true };
});
