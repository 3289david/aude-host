// 디스코드에서 서버 관리: 콘솔 명령 · 로그 · 백업 · 문제 찾기.
// 콘솔에는 남이 보면 안 되는 내용이 섞일 수 있어서 결과는 언제나 나에게만 보인다.
import {
  ActionRowBuilder, AttachmentBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction,
} from "discord.js";
import { db, t, eq, and, gte, sql } from "@aude/db";
import { ops, getServerAccess, can, logActivity, stripAnsi, diagnose, assertAiQuota, recordAiUse, type Permission, type ServerAccess } from "@aude/core";
import { remoteBlock } from "@aude/core/workspaces";
import { channelOff } from "@aude/core/phoneIvr";
import { card, note, eph, btn, linkBtn, linkedUser, kindImg } from "./util";

type I = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction;
type User = typeof t.users.$inferSelect;
const CODE = "```";

/** 이 사람이 이 서버에 이 일을 해도 되는지. 안 되면 이유를 답하고 null */
export async function gate(i: I, serverId: string, perm: Permission): Promise<(ServerAccess & { user: User }) | null> {
  const no = async (m: string) => { await i.reply(eph(note(m, "bad"))); return null; };
  const user = await linkedUser(i.user.id);
  if (!user) return no("먼저 `/연동` 으로 웹 계정과 연결해 주세요.");
  if (user.banned || user.deletedAt) return no("이용할 수 없는 계정이에요.");
  // 계정에서 "디스코드로 서버 관리" 를 껐으면 바꾸는 일은 하지 않는다
  const off = await channelOff(user.id, "discord");
  if (off) return no(off);
  const a = await getServerAccess(serverId, user);
  if (!a) return no("서버를 찾을 수 없어요.");
  if (!can(a.role, perm)) return no("이 서버에서 그 일을 할 권한이 없어요.");
  // 회사 정책(정해진 IP · 2단계 인증 필수)은 디스코드에서도 지킨다
  const why = await remoteBlock(a.server.workspaceId, user);
  if (why) return no(why);
  if (a.server.status !== "ACTIVE") return no("사용 중인 서버가 아니에요. 기간이 끝났는지 확인해 주세요.");
  return { ...a, user };
}

/** 콘솔 출력을 카드에 담을 만큼만 (뒤쪽이 최신) */
const block = (lines: string[], max: number) => {
  const s = lines.map(stripAnsi).filter((l) => l.trim()).join("\n").replace(/`{3}/g, "'''");
  return s ? `${CODE}\n${s.length > max ? `…${s.slice(-max)}` : s}\n${CODE}` : "";
};
const wait = (i: I) => i.deferReply(eph({ flags: 0 }));

/** 콘솔 명령 창 */
export async function askCommand(i: ButtonInteraction, serverId: string) {
  const a = await gate(i, serverId, "console.write");
  if (!a) return;
  await i.showModal(new ModalBuilder().setCustomId(`srvcmd:${serverId}`).setTitle(`${a.server.name} 콘솔`.slice(0, 45)).addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("cmd").setLabel("보낼 명령").setStyle(TextInputStyle.Short).setMaxLength(500).setRequired(true)
      .setPlaceholder(a.server.category === "MINECRAFT" ? "say 안녕하세요" : "명령을 적어 주세요")),
  ));
}

export async function runCommand(i: ChatInputCommandInteraction | ModalSubmitInteraction, serverId: string, raw: string) {
  const a = await gate(i, serverId, "console.write");
  if (!a) return;
  const cmd = raw.replace(/[\r\n]+/g, " ").trim().replace(a.server.category === "MINECRAFT" ? /^\// : /^$/, "");
  if (!cmd) return i.reply(eph(note("보낼 명령을 적어 주세요.", "warn")));
  await wait(i);
  try {
    const out = await ops.commandWithOutput(a.server, cmd, 2000);
    await logActivity({ serverId, userId: a.user.id, action: "console.command", meta: { command: cmd.slice(0, 200), via: "discord" } });
    const body = block(out, 3200);
    await i.editReply(card({
      title: `${a.server.name} 콘솔`, body: `\`${cmd.replace(/`/g, "'").slice(0, 300)}\`\n${body || "명령을 보냈어요. 서버가 따로 답하지는 않았어요."}`, tone: "ok",
      buttons: [btn(`srv:cmd:${serverId}`, "다른 명령 보내기", ButtonStyle.Primary), btn(`srv:logs:${serverId}`, "로그 보기")],
    }));
  } catch { await i.editReply(note("명령을 보내지 못했어요. 서버가 켜져 있는지 확인해 주세요.", "bad")); }
}

/** 최근 로그: 끝부분은 카드로, 전체는 파일로 */
export async function showLogs(i: I, serverId: string) {
  const a = await gate(i, serverId, "console.read");
  if (!a) return;
  await wait(i);
  const lines = await ops.recentLogs(a.server).catch(() => null);
  if (!lines) return i.editReply(note("로그를 읽지 못했어요. 잠시 뒤 다시 해 주세요.", "bad"));
  const body = block(lines, 3200);
  if (!body) return i.editReply(note("아직 로그가 없어요. 서버를 켜면 여기서 볼 수 있어요.", "warn"));
  await i.editReply(card({
    title: `${a.server.name} 로그`, body,
    buttons: [btn(`srv:logs:${serverId}`, "최신 로그 다시 보기"), btn(`srv:why:${serverId}`, "AI 로 문제 찾기", ButtonStyle.Primary), linkBtn("웹 콘솔", `/servers/${serverId}`)],
  }));
  await i.followUp({ files: [new AttachmentBuilder(Buffer.from(lines.map(stripAnsi).join("\n")), { name: "log.txt" })], ...eph({ flags: 0 }) }).catch(() => undefined);
}

export async function makeBackup(i: I, serverId: string) {
  const a = await gate(i, serverId, "backups");
  if (!a) return;
  await wait(i);
  // 버튼을 여러 번 눌러 백업 자리를 다 채우지 않게
  const [recent] = await db.select({ n: sql<number>`count(*)::int` }).from(t.activityLogs)
    .where(and(eq(t.activityLogs.serverId, serverId), eq(t.activityLogs.action, "backup.create"), gte(t.activityLogs.createdAt, new Date(Date.now() - 60_000))));
  if (recent?.n) return i.editReply(note("방금 백업을 만들었어요. 1분 뒤에 다시 만들 수 있어요.", "warn"));
  try {
    await ops.backups.create(a.server, `디스코드 ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })}`);
    await logActivity({ serverId, userId: a.user.id, action: "backup.create", meta: { via: "discord" } });
    await i.editReply(card({ title: "백업을 만들고 있어요", body: "서버가 크면 몇 분 걸려요. 되돌리기는 웹의 백업 화면에서 할 수 있어요.", thumb: kindImg(a.server.category), tone: "ok", buttons: [linkBtn("백업 보기", `/servers/${serverId}`)] }));
  } catch (e) { await i.editReply(note(e instanceof Error && /최대/.test(e.message) ? `${e.message} 웹에서 오래된 백업을 지워 주세요.` : "백업을 만들지 못했어요. 잠시 뒤 다시 해 주세요.", "bad")); }
}

/** AI 가 최근 로그를 읽고 무엇이 문제인지 알려 준다 */
export async function findProblem(i: I, serverId: string) {
  const a = await gate(i, serverId, "ai");
  if (!a) return;
  await wait(i);
  try {
    await assertAiQuota(a.user.id);
    const r = await diagnose(a.server);
    if (!r) return i.editReply(note("읽을 로그가 없거나 지금은 AI 를 쓸 수 없어요.", "warn"));
    await recordAiUse(a.user.id, serverId, r.units);
    await i.editReply(card({ title: `${a.server.name} 상태를 살펴봤어요`, body: `${r.summary}${r.fix ? `\n\n**해 볼 일**\n${r.fix}` : ""}`, thumb: kindImg(a.server.category), footer: "AI 가 로그를 읽고 쓴 답이라 틀릴 수 있어요.", buttons: [btn(`srv:restart:${serverId}`, "재시작"), btn(`srv:logs:${serverId}`, "로그 보기")] }));
  } catch (e) { await i.editReply(note(e instanceof Error && e.message.startsWith("AI 사용량") ? e.message : "지금은 AI 가 답하지 못했어요. 잠시 뒤 다시 해 주세요.", "bad")); }
}
