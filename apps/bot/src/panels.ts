// 자동 갱신 패널: 노드 상태, 플랫폼 통계(마일스톤), 링크트리, 규칙, 크래시 감시
import { type Client, type TextChannel, ButtonStyle } from "discord.js";
import { db, t, eq, and, ne, gt, count, inArray, asc } from "@aude/db";
import { ptero } from "@aude/core";
import { cfg, setCfg, panel, linkBtn, btn } from "./util";

async function upsertPanel(client: Client, channelKey: string, msgKey: string, payload: ReturnType<typeof panel>) {
  const chId = await cfg(channelKey);
  if (!chId) return;
  const ch = (await client.channels.fetch(chId).catch(() => null)) as TextChannel | null;
  if (!ch?.isTextBased()) return;
  const mid = await cfg(msgKey);
  const existing = mid ? await ch.messages.fetch(mid).catch(() => null) : null;
  if (existing) await existing.edit(payload).catch(() => undefined);
  else { const m = await ch.send(payload); await setCfg(msgKey, m.id); }
}

export async function nodePanel(client: Client) {
  const nodes = await db.select().from(t.nodes).orderBy(asc(t.nodes.name));
  const pn = process.env.PTERO_URL ? await ptero.listNodes().catch(() => []) : [];
  const lines: string[] = [];
  for (const n of nodes) {
    const [c] = await db.select({ n: count() }).from(t.servers).where(and(eq(t.servers.nodeId, n.id), eq(t.servers.status, "ACTIVE")));
    let ok = false, usage = "";
    if (n.backend === "PTERODACTYL") {
      const p = pn.find((x) => x.id === n.pteroNodeId);
      ok = !!p && !p.maintenance_mode;
      if (p) usage = ` · RAM ${Math.round((p.allocated_resources.memory / Math.max(1, n.memoryMb)) * 100)}% 할당`;
    } else if (n.agentUrl) {
      ok = await fetch(`${n.agentUrl.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok).catch(() => false);
    }
    const icon = n.maintenance ? "🟡" : ok ? "🟢" : "🔴";
    lines.push(`${icon} **${n.name}** (${n.location}) · 서버 ${c?.n ?? 0}개${usage}${n.maintenance ? " · 점검 중" : ""}`);
  }
  await upsertPanel(client, "nodePanelChannelId", "nodePanelMessageId", panel("호스팅 노드 상태", lines.join("\n") || "등록된 노드가 없습니다.", [], `마지막 갱신 <t:${Math.floor(Date.now() / 1000)}:R>`));
}

const MILESTONE_STEP = Number(process.env.MILESTONE_STEP ?? 100);
export async function statsPanel(client: Client) {
  const [u] = await db.select({ n: count() }).from(t.users);
  const [s] = await db.select({ n: count() }).from(t.servers).where(ne(t.servers.status, "DELETED"));
  const [a] = await db.select({ n: count() }).from(t.servers).where(eq(t.servers.status, "ACTIVE"));
  const users = u?.n ?? 0, servers = s?.n ?? 0;
  await upsertPanel(client, "statsChannelId", "statsMessageId", panel("Aude Host 통계", `회원 **${users.toLocaleString()}**명\n생성된 서버 **${servers.toLocaleString()}**개\n운영 중 서버 **${(a?.n ?? 0).toLocaleString()}**개`, [linkBtn("서버 만들기", "/order")], `마지막 갱신 <t:${Math.floor(Date.now() / 1000)}:R>`));
  for (const [kind, val, label] of [["users", users, "회원"], ["servers", servers, "서버"]] as const) {
    const reached = Math.floor(val / MILESTONE_STEP) * MILESTONE_STEP;
    const last = Number((await cfg(`milestone.${kind}`)) ?? 0);
    if (reached > 0 && reached > last) {
      await setCfg(`milestone.${kind}`, String(reached));
      if (last > 0) {
        const ch = (await cfg("announceChannelId")) ?? (await cfg("statsChannelId"));
        const c = ch ? ((await client.channels.fetch(ch).catch(() => null)) as TextChannel | null) : null;
        await c?.send(panel("마일스톤 달성", `Aude Host ${label} **${reached.toLocaleString()}** 돌파! 함께해 주셔서 감사합니다.`)).catch(() => undefined);
      }
    }
  }
}

export async function linktreePanel(client: Client) {
  const links = await db.select().from(t.linktreeLinks).orderBy(asc(t.linktreeLinks.sortOrder));
  if (!links.length) return;
  await upsertPanel(client, "linktreeChannelId", "linktreeMessageId", panel("Aude Host 링크", links.map((l) => `- [${l.label}](${l.url})`).join("\n"), links.slice(0, 5).map((l) => linkBtn(l.label.slice(0, 80), l.url))));
}

export async function rulesPanel(client: Client) {
  const text = await cfg("rulesText");
  if (!text) return;
  await upsertPanel(client, "rulesChannelId", "rulesMessageId", panel("서버 규칙", text.slice(0, 3800)));
}

/** 워커/웹이 남긴 크래시·헬스 이벤트를 감시 채널로 전달하고 소유자에게 DM */
let lastCheck = new Date();
export async function crashWatch(client: Client) {
  const since = lastCheck;
  lastCheck = new Date();
  const rows = await db.select({ a: t.activityLogs, server: t.servers }).from(t.activityLogs).innerJoin(t.servers, eq(t.servers.id, t.activityLogs.serverId))
    .where(and(gt(t.activityLogs.createdAt, since), inArray(t.activityLogs.action, ["server.crashed", "health.down", "health.recovered", "server.auto_restarted", "server.expired"])));
  if (!rows.length) return;
  const chId = await cfg("crashWatchChannelId");
  const ch = chId ? ((await client.channels.fetch(chId).catch(() => null)) as TextChannel | null) : null;
  const label: Record<string, string> = { "server.crashed": "크래시 감지", "health.down": "헬스체크 실패", "health.recovered": "복구됨", "server.auto_restarted": "자동 재시작", "server.expired": "만료 정지" };
  for (const { a, server } of rows) {
    await ch?.send(`**${label[a.action] ?? a.action}** · ${server.name} (\`${server.id.slice(0, 8)}\`)`).catch(() => undefined);
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, server.ownerId) });
    if (owner?.discordId && owner.discordNotify) {
      const user = await client.users.fetch(owner.discordId).catch(() => null);
      await user?.send(panel(`서버 알림: ${label[a.action] ?? a.action}`, `**${server.name}** 에서 이벤트가 발생했습니다.`, [linkBtn("서버 관리", `/servers/${server.id}`), btn("notify:off", "DM 알림 끄기", ButtonStyle.Secondary)])).catch(() => undefined);
    }
  }
}
