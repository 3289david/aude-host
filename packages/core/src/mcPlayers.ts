// 플레이어 목록(화이트리스트 · OP · 밴 · IP 밴) 고치기.
// 켜져 있으면 명령어로(바로 적용), 꺼져 있으면 목록 파일을 직접 고친다(다음에 켤 때 적용).
import { createHash } from "node:crypto";
import { ops, type ServerRow } from "./serverOps";
import { playerActions, assertPlayerName, assertIp } from "./minecraft";
import { getProperty, setProperty } from "./mcExtras";

export type PlayerAction = "kick" | "ban" | "pardon" | "banIp" | "pardonIp" | "whitelistAdd" | "whitelistRemove" | "whitelistOn" | "whitelistOff" | "op" | "deop";
type Row = { uuid?: string; name?: string; ip?: string } & Record<string, unknown>;

const FILE: Partial<Record<PlayerAction, string>> = {
  whitelistAdd: "/whitelist.json", whitelistRemove: "/whitelist.json", op: "/ops.json", deop: "/ops.json",
  ban: "/banned-players.json", pardon: "/banned-players.json", banIp: "/banned-ips.json", pardonIp: "/banned-ips.json",
};

export const dashed = (id: string) => id.replace(/-/g, "").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

/** 정품이 아닌 서버(online-mode=false)는 이름으로 만든 고정 UUID 를 쓴다 */
export function offlineUuid(name: string) {
  const h = createHash("md5").update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x30; h[8] = (h[8]! & 0x3f) | 0x80;
  return dashed(h.toString("hex"));
}

async function profileOf(s: ServerRow, name: string): Promise<{ uuid: string; name: string }> {
  if ((await getProperty(s, "online-mode").catch(() => null)) === "false") return { uuid: offlineUuid(name), name };
  const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (r?.status === 404 || r?.status === 204) throw new Error("없는 마인크래프트 닉네임이에요. 철자를 확인해 주세요.");
  if (!r?.ok) throw new Error("닉네임을 확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
  const p = (await r.json()) as { id: string; name: string };
  return { uuid: dashed(p.id), name: p.name };
}

/** 마인크래프트가 쓰는 시각 모양: 2026-01-02 03:04:05 +0000 */
const stamp = () => `${new Date().toISOString().slice(0, 19).replace("T", " ")} +0000`;

/** 목록 파일 읽기. 파일이 없으면 빈 목록, 깨졌으면 덮어쓰지 않으려고 멈춘다 */
async function readList(s: ServerRow, file: string): Promise<Row[]> {
  const exists = (await ops.files.list(s, "/")).some((f) => `/${f.name}` === file);
  if (!exists) return [];
  const text = await ops.files.read(s, file);
  if (!text.trim()) return [];
  try { const v = JSON.parse(text) as unknown; if (Array.isArray(v)) return v as Row[]; } catch { /* 아래에서 알린다 */ }
  throw new Error("목록 파일이 깨져 있어요. 파일 원문을 먼저 확인해 주세요.");
}

/** 고치고 지금 적용됐는지 돌려준다 */
export async function playerAct(s: ServerRow, action: PlayerAction, value = "", reason = ""): Promise<{ live: boolean; name: string }> {
  const v = value.trim();
  if (action === "banIp" || action === "pardonIp") assertIp(v);
  else if (action !== "whitelistOn" && action !== "whitelistOff") assertPlayerName(v);
  const { state } = await ops.resources(s);
  if (state === "running") {
    if (action === "whitelistOn" || action === "whitelistOff") await playerActions.whitelistToggle(s, action === "whitelistOn");
    else await (playerActions[action] as (s: ServerRow, v: string, reason?: string) => Promise<unknown>)(s, v, reason);
    return { live: true, name: v };
  }
  if (state !== "offline") throw new Error("서버가 켜지거나 꺼지는 중이에요. 잠시 뒤 다시 해 주세요.");
  if (action === "kick") throw new Error("서버가 꺼져 있어요.");
  if (action === "whitelistOn" || action === "whitelistOff") { await setProperty(s, "white-list", String(action === "whitelistOn")); return { live: false, name: "" }; }
  const file = FILE[action]!, list = await readList(s, file);
  const save = (next: Row[]) => ops.files.write(s, file, JSON.stringify(next, null, 2));
  const why = reason.replace(/[\r\n]/g, " ").slice(0, 100);
  const ban = { created: stamp(), source: "Server", expires: "forever", reason: why || "Banned by an operator." };
  if (action === "banIp") { await save([...list.filter((x) => x.ip !== v), { ip: v, ...ban }]); return { live: false, name: v }; }
  if (action === "pardonIp") { await save(list.filter((x) => x.ip !== v)); return { live: false, name: v }; }
  const same = (x: Row) => String(x.name ?? "").toLowerCase() === v.toLowerCase();
  if (action === "whitelistRemove" || action === "deop" || action === "pardon") { await save(list.filter((x) => !same(x))); return { live: false, name: v }; }
  const p = await profileOf(s, v);
  const extra = action === "op" ? { level: 4, bypassesPlayerLimit: false } : action === "ban" ? ban : {};
  await save([...list.filter((x) => !same(x) && x.uuid !== p.uuid), { ...p, ...extra }]);
  return { live: false, name: p.name };
}
