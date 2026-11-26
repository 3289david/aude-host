// 디스코드 문의 티켓 (웹 지원 티켓과 같은 테이블 사용)
import { ChannelType, PermissionFlagsBits, ButtonStyle, type ButtonInteraction, type Guild, type TextChannel } from "discord.js";
import { db, t, eq } from "@aude/db";
import { cfg, linkedUser, isStaff, panel, btn } from "./util";

export function ticketPanel() {
  return panel("문의하기", "아래 버튼을 누르면 운영진과 대화할 수 있는 비공개 채널이 열립니다.\n웹 계정과 연동되어 있으면 웹 고객센터에서도 같은 문의를 볼 수 있습니다.", [btn("ticket:open", "문의 열기", ButtonStyle.Primary)]);
}

export async function openTicket(i: ButtonInteraction) {
  const guild = i.guild as Guild;
  await i.deferReply({ ephemeral: true });
  const u = await linkedUser(i.user.id);
  if (!u) return i.editReply("문의는 웹 계정 연동 후 열 수 있습니다. /연동 을 사용하세요.");
  const category = await cfg("ticketCategoryId");
  const staffRole = await cfg("staffRoleId");
  const ch = await guild.channels.create({
    name: `문의-${i.user.username}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: category ?? undefined,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] },
      { id: i.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels] },
      ...(staffRole ? [{ id: staffRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : []),
    ],
  });
  const [tk] = await db.insert(t.supportTickets).values({ userId: u.id, subject: `디스코드 문의 (${i.user.username})`, discordChannelId: ch.id }).returning();
  await ch.send(panel("문의가 열렸습니다", `<@${i.user.id}> 님, 내용을 남겨 주세요.${staffRole ? ` <@&${staffRole}>` : ""}`, [btn(`ticket:claim:${tk!.id}`, "담당하기", ButtonStyle.Primary), btn(`ticket:close:${tk!.id}`, "닫기"), btn(`ticket:delete:${tk!.id}`, "삭제", ButtonStyle.Danger)]));
  await i.editReply(`문의 채널을 열었습니다: <#${ch.id}>`);
}

export async function ticketAction(i: ButtonInteraction, action: string, id: string) {
  const tk = await db.query.supportTickets.findFirst({ where: eq(t.supportTickets.id, id) });
  if (!tk) return i.reply({ content: "티켓을 찾을 수 없습니다.", ephemeral: true });
  const staff = await isStaff(i.guild?.members.cache.get(i.user.id));
  const ch = i.channel as TextChannel;
  if (action === "claim") {
    if (!staff) return i.reply({ content: "운영진만 담당할 수 있습니다.", ephemeral: true });
    await db.update(t.supportTickets).set({ claimedBy: i.user.id, status: "ANSWERED" }).where(eq(t.supportTickets.id, id));
    return i.reply(`<@${i.user.id}> 님이 이 문의를 담당합니다.`);
  }
  const owner = (await linkedUser(i.user.id))?.id === tk.userId;
  if (!staff && !owner) return i.reply({ content: "권한이 없습니다.", ephemeral: true });
  if (action === "close") {
    await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, id));
    // 대화 기록을 웹 티켓에 남김
    const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
    const transcript = msgs ? [...msgs.values()].reverse().filter((m) => !m.author.bot).map((m) => `[${m.createdAt.toISOString().slice(0, 16)}] ${m.author.username}: ${m.content}`).join("\n") : "";
    if (transcript) await db.insert(t.supportMessages).values({ ticketId: id, authorId: tk.userId, body: `디스코드 대화 기록\n\n${transcript.slice(0, 20000)}`, isStaff: false });
    for (const ow of ch.permissionOverwrites.cache.values()) if (ow.type === 1 && ow.id !== i.client.user.id) await ch.permissionOverwrites.edit(ow.id, { SendMessages: false }).catch(() => undefined);
    return i.reply("문의를 닫았습니다. 기록은 웹 고객센터에 저장되었습니다.");
  }
  if (action === "delete") {
    if (!staff) return i.reply({ content: "운영진만 삭제할 수 있습니다.", ephemeral: true });
    await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, id));
    await i.reply("5초 후 채널을 삭제합니다.");
    setTimeout(() => void ch.delete().catch(() => undefined), 5000);
  }
}
