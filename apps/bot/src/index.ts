// Aude Host 디스코드 봇
import { Client, GatewayIntentBits, Partials, Events, REST, Routes, type TextChannel } from "discord.js";
import { db, t, eq } from "@aude/db";
import { env } from "@aude/core";
import { COMMANDS, handleCommand, autocomplete, power } from "./commands";
import { moderate, onAuditLog } from "./moderation";
import { openTicket, ticketAction } from "./tickets";
import { onTempVoice, smartRename } from "./voice";
import { nodePanel, statsPanel, linktreePanel, rulesPanel, crashWatch } from "./panels";
import { linkedUser } from "./util";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildPresences, GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.User, Partials.Channel],
});

const safe = (name: string, fn: () => Promise<unknown>) => fn().catch((e) => console.error(`[${name}]`, e));
const loop = (name: string, ms: number, fn: () => Promise<unknown>) => { setTimeout(() => void safe(name, fn), 5000); setInterval(() => void safe(name, fn), ms); };

client.once(Events.ClientReady, async (c) => {
  console.log(`[bot] ${c.user.tag} 로그인`);
  const rest = new REST().setToken(env("DISCORD_BOT_TOKEN"));
  await rest.put(Routes.applicationGuildCommands(c.user.id, env("DISCORD_GUILD_ID")), { body: COMMANDS.map((x) => x.toJSON()) });
  for (const g of c.guilds.cache.values()) await g.members.fetch().catch(() => undefined);
  loop("nodePanel", 60_000, () => nodePanel(c));
  loop("statsPanel", 5 * 60_000, () => statsPanel(c));
  loop("linktree", 10 * 60_000, () => linktreePanel(c));
  loop("rules", 10 * 60_000, () => rulesPanel(c));
  loop("crashWatch", 30_000, () => crashWatch(c));
  loop("smartRename", 5 * 60_000, () => smartRename(c));
});

client.on(Events.MessageCreate, (m) => void safe("message", async () => {
  if (await moderate(m)) return;
}));
client.on(Events.VoiceStateUpdate, (o, n) => { void safe("tempVoice", () => onTempVoice(o, n)); });
client.on(Events.GuildAuditLogEntryCreate, (e, g) => void safe("audit", () => onAuditLog(e, g)));

client.on(Events.InteractionCreate, (i) => void safe("interaction", async () => {
  if (i.isAutocomplete()) return autocomplete(i);
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isButton()) {
    const [kind, a, b] = i.customId.split(":");
    if (kind === "ticket" && a === "open") return openTicket(i);
    if (kind === "ticket" && a && b) return ticketAction(i, a, b);
    if (kind === "srv" && a && b) return power(i, b, a as "start");
    if (kind === "notify" && a === "off") {
      const u = await linkedUser(i.user.id);
      if (u) await db.update(t.users).set({ discordNotify: false }).where(eq(t.users.id, u.id));
      return i.reply({ content: "DM 알림을 껐습니다. /알림설정 으로 다시 켤 수 있습니다." });
    }
  }
  if (i.isStringSelectMenu() && i.customId.startsWith("survey:")) {
    const id = i.customId.slice(7);
    const u = await linkedUser(i.user.id);
    if (!u) return i.reply({ content: "웹 계정 연동 후 참여할 수 있습니다. /연동", ephemeral: true });
    const s = await db.query.surveys.findFirst({ where: eq(t.surveys.id, id) });
    if (!s?.active || (s.closesAt && s.closesAt < new Date())) return i.reply({ content: "마감된 설문입니다.", ephemeral: true });
    const ins = await db.insert(t.surveyResponses).values({ surveyId: id, userId: u.id, choices: i.values.map(Number) }).onConflictDoNothing().returning();
    if (!ins.length) return i.reply({ content: "이미 응답했습니다.", ephemeral: true });
    return i.reply({ content: "응답해 주셔서 감사합니다.", ephemeral: true });
  }
}));

process.on("unhandledRejection", (e) => console.error("[bot] unhandled", e));
void client.login(env("DISCORD_BOT_TOKEN"));
void (null as unknown as TextChannel);
