// 임시 음성채널: 로비 입장 → 개인 채널 생성/이동, 비면 삭제, 멤버들이 하는 게임으로 자동 이름 변경
import { ChannelType, PermissionFlagsBits, ActivityType, type VoiceState, type Client, type VoiceChannel } from "discord.js";
import { cfg } from "./util";

const temp = new Map<string, { owner: string; base: string; lastRename: number }>();

export async function onTempVoice(oldS: VoiceState, newS: VoiceState) {
  const lobby = await cfg("tempVoiceLobbyId");
  if (lobby && newS.channelId === lobby && newS.member) {
    const lobbyCh = newS.channel!;
    const base = `${newS.member.displayName}의 방`.slice(0, 90);
    const ch = await newS.guild.channels.create({
      name: base, type: ChannelType.GuildVoice, parent: lobbyCh.parentId ?? undefined,
      permissionOverwrites: [{ id: newS.member.id, allow: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.MuteMembers] }],
    });
    temp.set(ch.id, { owner: newS.member.id, base, lastRename: 0 });
    await newS.setChannel(ch).catch(() => ch.delete().catch(() => undefined));
  }
  if (oldS.channelId && temp.has(oldS.channelId) && oldS.channel && oldS.channel.members.size === 0) {
    temp.delete(oldS.channelId);
    await oldS.channel.delete().catch(() => undefined);
  }
}

/** 5분마다: 가장 많은 멤버가 하는 게임 이름으로 변경 (디스코드 이름 변경 제한: 10분에 2회) */
export async function smartRename(client: Client) {
  for (const [id, info] of temp) {
    const ch = client.channels.cache.get(id) as VoiceChannel | undefined;
    if (!ch) { temp.delete(id); continue; }
    if (ch.members.size === 0) { temp.delete(id); await ch.delete().catch(() => undefined); continue; }
    if (Date.now() - info.lastRename < 6 * 60_000) continue;
    const games = new Map<string, number>();
    for (const m of ch.members.values()) {
      const g = m.presence?.activities.find((a) => a.type === ActivityType.Playing)?.name;
      if (g) games.set(g, (games.get(g) ?? 0) + 1);
    }
    const top = [...games.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const name = (top ? `${top} · ${info.base}` : info.base).slice(0, 95);
    if (name !== ch.name) {
      info.lastRename = Date.now();
      await ch.setName(name).catch(() => undefined);
    }
  }
}
