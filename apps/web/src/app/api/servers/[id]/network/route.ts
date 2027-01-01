import { db, t, eq } from "@aude/db";
import { pteroClient } from "@aude/core/pterodactyl";
import { applyLimits } from "@aude/core/provisioning";
import { effectiveLimits } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { defaultHost, autoSubdomain, connectKind } from "@aude/core/domains";
import { gatewaysActive } from "@aude/core/shield";
import { baseFor } from "@aude/core/cloudflare";
import { purposeHost } from "@aude/core/shieldEdge";
import { route, requireServer, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "network");
  let domains = await db.select().from(t.domains).where(eq(t.domains.serverId, id));
  // 주소는 이름으로만 보여 준다. 예전에 만든 서버도 처음 열 때 주소를 받는다
  if (a.server.status === "ACTIVE" && !domains.some((d) => d.type === "SUBDOMAIN") && (await autoSubdomain(a.server).catch(() => null))) domains = await db.select().from(t.domains).where(eq(t.domains.serverId, id));
  const kind = await connectKind(a.server);
  // 마크 자바 · 팀스피크는 SRV, 웹은 https 라 포트가 필요 없다. 봇은 들어오는 주소를 쓰지 않는다
  const needsPort = (kind === "bedrock" || kind === "tcp") && a.server.category !== "DISCORD_BOT" && a.server.category !== "TELEGRAM_BOT";
  // 게임 패널에 닿지 않아도 주소(도메인)는 보여 준다
  const allocations = a.server.backend === "PTERODACTYL" && a.server.pteroIdentifier ? await pteroClient.allocations(a.server.pteroIdentifier).catch(() => []) : [];
  const node = a.server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, a.server.nodeId) }) : null;
  return { allocations, domains, needsPort, connectHost: a.server.category !== "APP" && (await gatewaysActive().catch(() => false)) ? purposeHost(a.server.category) : defaultHost(node), publicIp: node?.publicIp ?? null, lxcIp: a.server.lxcIp, dedicatedIp: a.server.dedicatedIp, portStart: a.server.portStart, portCount: a.server.portCount, baseDomain: baseFor(a.server.category), cnameTarget: process.env.CF_SAAS_CNAME_TARGET ?? null };
});

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "network");
  // 포트 개수: 요금제 기준(무료 5개 · 유료 100개). 게임 패널 쪽 한도가 예전 값이면 먼저 맞춘다
  const max = (await effectiveLimits(a.server)).plan.allocations;
  const have = (await pteroClient.allocations(a.server.pteroIdentifier!)).length;
  if (have >= max) throw bad(`포트는 ${max}개까지 쓸 수 있어요.`);
  await applyLimits(a.server).catch(() => undefined);
  const r = await pteroClient.assignAllocation(a.server.pteroIdentifier!);
  await logActivity({ serverId: id, userId: a.user.id, action: "network.allocation_add", meta: { port: r.port } });
  return r;
});
