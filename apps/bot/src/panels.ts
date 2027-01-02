// 자동 갱신 패널: 노드 상태, 플랫폼 통계(마일스톤), 링크트리, 규칙, 크래시 감시
import { type Client, type TextChannel, ButtonStyle } from "discord.js";
import { db, t, eq, and, ne, gt, count, inArray, asc } from "@aude/db";
import { ptero } from "@aude/core";
import { statusUrl } from "@aude/core/env";
import { cfg, setCfg, card, linkBtn, btn, voxel, kindImg, ago, type V2, type Tone } from "./util";

async function upsertPanel(client: Client, channelKey: string, msgKey: string, payload: V2) {
  const chId = await cfg(channelKey);
  if (!chId) return;
  const ch = (await client.channels.fetch(chId).catch(() => null)) as TextChannel | null;
  if (!ch?.isTextBased()) return;
  const mid = await cfg(msgKey);
  const existing = mid ? await ch.messages.fetch(mid).catch(() => null) : null;
  if (existing) await existing.edit(payload).catch(() => undefined);
  else { const m = await ch.send(payload); await setCfg(msgKey, m.id); }
}

const now = () => ago(new Date());

export async function nodePanel(client: Client) {
  const nodes = await db.select().from(t.nodes).orderBy(asc(t.nodes.name));
  const pn = process.env.PTERO_URL ? await ptero.listNodes().catch(() => []) : [];
  const items: { text: string }[] = [];
  let down = 0;
  for (const n of nodes) {
    const [c] = await db.select({ n: count() }).from(t.servers).where(and(eq(t.servers.nodeId, n.id), eq(t.servers.status, "ACTIVE")));
    let ok = false, pct: number | null = null;
    if (n.backend === "PTERODACTYL") {
      const p = pn.find((x) => x.id === n.pteroNodeId);
      ok = !!p && !p.maintenance_mode;
      if (p) pct = Math.round((p.allocated_resources.memory / Math.max(1, n.memoryMb)) * 100);
    } else if (n.agentUrl) {
      ok = await fetch(`${n.agentUrl.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok).catch(() => false);
    }
    if (!ok && !n.maintenance) down++;
    const state = n.maintenance ? "🟡 점검 중" : ok ? "🟢 정상" : "🔴 응답 없음";
    const bar = pct === null ? "" : `\n${"▰".repeat(Math.round(Math.min(100, pct) / 10))}${"▱".repeat(10 - Math.round(Math.min(100, pct) / 10))} RAM ${pct}%`;
    items.push({ text: `### ${n.name}\n${state} · ${n.location} · 서버 ${c?.n ?? 0}개${bar}` });
  }
  const tone: Tone = !nodes.length ? "brand" : down ? "bad" : "ok";
  await upsertPanel(client, "nodePanelChannelId", "nodePanelMessageId", card({
    title: "노드 상태",
    body: !nodes.length ? "등록된 노드가 없어요." : down ? `🔴 ${down}곳이 응답하지 않아요. 확인하고 있어요.` : "🟢 모두 정상이에요.",
    thumb: voxel("vps"),
    items,
    tone,
    buttons: [linkBtn("서비스 상태 페이지", statusUrl("/"))],
    footer: `${now()} 갱신 · 1분마다`,
  }));
}

const MILESTONE_STEP = Number(process.env.MILESTONE_STEP ?? 100);
export async function statsPanel(client: Client) {
  const [u] = await db.select({ n: count() }).from(t.users);
  const [s] = await db.select({ n: count() }).from(t.servers).where(ne(t.servers.status, "DELETED"));
  const [a] = await db.select({ n: count() }).from(t.servers).where(eq(t.servers.status, "ACTIVE"));
  const users = u?.n ?? 0, servers = s?.n ?? 0;
  await upsertPanel(client, "statsChannelId", "statsMessageId", card({
    title: "Audest 지금",
    gallery: [voxel("minecraft"), voxel("discord-bot"), voxel("database")],
    body: `👥 회원 **${users.toLocaleString()}**명\n🧱 만든 서버 **${servers.toLocaleString()}**개\n🟢 돌아가는 서버 **${(a?.n ?? 0).toLocaleString()}**개`,
    buttons: [linkBtn("가입하기", "/trial"), linkBtn("요금제", "/order")],
    footer: `${now()} 갱신`,
  }));
  for (const [kind, val, label] of [["users", users, "회원"], ["servers", servers, "서버"]] as const) {
    const reached = Math.floor(val / MILESTONE_STEP) * MILESTONE_STEP;
    const last = Number((await cfg(`milestone.${kind}`)) ?? 0);
    if (reached > 0 && reached > last) {
      await setCfg(`milestone.${kind}`, String(reached));
      if (last > 0) {
        const ch = (await cfg("announceChannelId")) ?? (await cfg("statsChannelId"));
        const c = ch ? ((await client.channels.fetch(ch).catch(() => null)) as TextChannel | null) : null;
        await c?.send(card({ title: `🎉 ${label} ${reached.toLocaleString()} 돌파!`, body: "함께해 주셔서 고마워요.", gallery: [voxel(kind === "users" ? "sites" : "minecraft")], tone: "ok" })).catch(() => undefined);
      }
    }
  }
}

export async function linktreePanel(client: Client) {
  const links = await db.select().from(t.linktreeLinks).orderBy(asc(t.linktreeLinks.sortOrder));
  if (!links.length) return;
  await upsertPanel(client, "linktreeChannelId", "linktreeMessageId", card({
    title: "Audest 링크",
    thumb: voxel("sites"),
    items: links.slice(0, 10).map((l) => ({ text: `**${l.label}**`, button: linkBtn("열기", l.url) })),
  }));
}

export async function rulesPanel(client: Client) {
  const text = await cfg("rulesText");
  if (!text) return;
  await upsertPanel(client, "rulesChannelId", "rulesMessageId", card({ title: "서버 규칙", body: text.slice(0, 3800) }));
}

/** 워커/웹이 남긴 크래시·헬스 이벤트를 감시 채널로 전달하고 소유자에게 DM */
let lastCheck = new Date();
const EVENT: Record<string, [string, Tone]> = {
  "server.crashed": ["갑자기 꺼졌어요", "bad"], "health.down": ["응답이 없어요", "bad"], "health.recovered": ["다시 응답해요", "ok"],
  "server.auto_restarted": ["자동으로 다시 켰어요", "warn"], "server.expired": ["기간이 끝나 멈췄어요", "warn"],
};
export async function crashWatch(client: Client) {
  const since = lastCheck;
  lastCheck = new Date();
  const rows = await db.select({ a: t.activityLogs, server: t.servers }).from(t.activityLogs).innerJoin(t.servers, eq(t.servers.id, t.activityLogs.serverId))
    .where(and(gt(t.activityLogs.createdAt, since), inArray(t.activityLogs.action, Object.keys(EVENT))));
  if (!rows.length) return;
  const chId = await cfg("crashWatchChannelId");
  const ch = chId ? ((await client.channels.fetch(chId).catch(() => null)) as TextChannel | null) : null;
  for (const { a, server } of rows) {
    const [label, tone] = EVENT[a.action] ?? [a.action, "brand" as Tone];
    await ch?.send(card({ title: `${server.name} · ${label}`, body: `\`${server.id.slice(0, 8)}\` · ${ago(a.createdAt)}`, thumb: kindImg(server.category), tone, buttons: [linkBtn("관리", `/servers/${server.id}`)] })).catch(() => undefined);
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, server.ownerId) });
    if (owner?.discordId && owner.discordNotify && owner.mailPrefs?.[a.action === "server.expired" ? "expiry_dm" : "server_dm"] !== false) {
      const user = await client.users.fetch(owner.discordId).catch(() => null);
      await user?.send(card({
        title: `${server.name} ${label}`,
        body: tone === "ok" ? "이제 괜찮아요." : "웹에서 콘솔을 열어 원인을 볼 수 있어요.",
        thumb: kindImg(server.category),
        tone,
        buttons: [linkBtn("서버 열기", `/servers/${server.id}`), btn("notify:off", "DM 알림 끄기", ButtonStyle.Secondary)],
      })).catch(() => undefined);
    }
  }
}
