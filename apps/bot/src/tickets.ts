// 디스코드 문의 티켓 (웹 지원 티켓과 같은 테이블 사용)
import { ChannelType, PermissionFlagsBits, ButtonStyle, type ButtonInteraction, type Guild, type TextChannel } from "discord.js";
import { db, t, eq } from "@aude/db";
import { cfg, linkedUser, isStaff, card, note, eph, btn, linkBtn, voxel } from "./util";

export function ticketPanel() {
  return card({
    title: "문의하기",
    body: "버튼을 누르면 운영진과 나만 보는 채널이 열려요.\n웹 고객지원에서도 같은 문의를 볼 수 있어요.",
    thumb: voxel("sites"),
    buttons: [btn("ticket:open", "문의 열기", ButtonStyle.Primary), linkBtn("웹 고객지원", "/support")],
  });
}

export async function openTicket(i: ButtonInteraction) {
  const guild = i.guild as Guild;
  await i.deferReply(eph({ flags: 0 }));
  const u = await linkedUser(i.user.id);
  if (!u) return i.editReply(card({ title: "먼저 연동해 주세요", body: "문의는 웹 계정과 연동한 뒤에 열 수 있어요.", buttons: [linkBtn("연동하기", "/api/auth/discord?next=/account")], tone: "warn" }));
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
  await ch.send(card({
    title: "문의가 열렸어요",
    body: `<@${i.user.id}> 님, 무엇을 도와드릴까요? 편하게 남겨 주세요.${staffRole ? `\n<@&${staffRole}>` : ""}`,
    thumb: i.user.displayAvatarURL({ size: 128 }),
    buttons: [btn(`ticket:claim:${tk!.id}`, "담당하기", ButtonStyle.Primary), btn(`ticket:close:${tk!.id}`, "닫기"), btn(`ticket:delete:${tk!.id}`, "삭제", ButtonStyle.Danger)],
  }));
  await i.editReply(note(`✅ 문의 채널을 열었어요: <#${ch.id}>`, "ok"));
}

export async function ticketAction(i: ButtonInteraction, action: string, id: string) {
  const tk = await db.query.supportTickets.findFirst({ where: eq(t.supportTickets.id, id) });
  if (!tk) return i.reply(eph(note("문의를 찾을 수 없어요.", "bad")));
  const staff = await isStaff(i.guild?.members.cache.get(i.user.id));
  const ch = i.channel as TextChannel;
  if (action === "claim") {
    if (!staff) return i.reply(eph(note("운영진만 담당할 수 있어요.", "bad")));
    await db.update(t.supportTickets).set({ claimedBy: i.user.id, status: "ANSWERED" }).where(eq(t.supportTickets.id, id));
    return i.reply(note(`🙋 <@${i.user.id}> 님이 이 문의를 맡았어요.`, "ok"));
  }
  const owner = (await linkedUser(i.user.id))?.id === tk.userId;
  if (!staff && !owner) return i.reply(eph(note("권한이 없어요.", "bad")));
  if (action === "close") {
    await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, id));
    // 대화 기록을 웹 티켓에 남김
    const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
    const transcript = msgs ? [...msgs.values()].reverse().filter((m) => !m.author.bot).map((m) => `[${m.createdAt.toISOString().slice(0, 16)}] ${m.author.username}: ${m.content}`).join("\n") : "";
    if (transcript) await db.insert(t.supportMessages).values({ ticketId: id, authorId: tk.userId, body: `디스코드 대화 기록\n\n${transcript.slice(0, 20000)}`, isStaff: false });
    for (const ow of ch.permissionOverwrites.cache.values()) if (ow.type === 1 && ow.id !== i.client.user.id) await ch.permissionOverwrites.edit(ow.id, { SendMessages: false }).catch(() => undefined);
    return i.reply(card({ title: "문의를 닫았어요", body: "대화 기록은 웹 고객지원에 저장했어요.", buttons: [linkBtn("기록 보기", `/support/${id}`)] }));
  }
  if (action === "delete") {
    if (!staff) return i.reply(eph(note("운영진만 지울 수 있어요.", "bad")));
    await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, id));
    await i.reply(note("🗑️ 5초 뒤 이 채널을 지울게요.", "warn"));
    setTimeout(() => void ch.delete().catch(() => undefined), 5000);
  }
}
