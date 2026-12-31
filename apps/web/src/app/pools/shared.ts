export { mb } from "@/lib/api";
export { cx } from "@/components/ui";

export type PoolSpec = { memoryMb: number; diskMb: number; cpuPercent: number };
export type PoolServer = PoolSpec & { id: string; name: string; status: string; category: string; egg: string | null; ownerName: string; mine: boolean; canResize: boolean };
export type PoolMember = { id: string; name: string; email: string | null; me: boolean };
export type Pool = PoolSpec & { category: string | null; diskUsedMb: number; id: string; expiresAt: string; autoRenew: boolean; renewKrw: number; used: PoolSpec; servers: PoolServer[]; isOwner: boolean; ownerName: string; members: PoolMember[]; storagePending: boolean; storageMaxed: boolean };

/** 남은 자원 (except 서버 몫은 다시 돌려받은 것으로 계산) */
export const freeOf = (p: Pool, except?: PoolSpec): PoolSpec => ({
  memoryMb: p.memoryMb - p.used.memoryMb + (except?.memoryMb ?? 0),
  diskMb: p.diskMb - p.used.diskMb + (except?.diskMb ?? 0),
  cpuPercent: p.cpuPercent - p.used.cpuPercent + (except?.cpuPercent ?? 0),
});

/** 서버 종류: 이름 + 썸네일 */
export const KINDS: { id: string; name: string; img: string; desc: string }[] = [
  { id: "MINECRAFT", name: "마인크래프트", img: "minecraft", desc: "친구들과 함께하는 마크 서버 (Java · Bedrock)" },
  { id: "DISCORD_BOT", name: "디스코드 봇", img: "discord-bot", desc: "내가 만든 디스코드 봇을 24시간 켜 두기" },
  { id: "TELEGRAM_BOT", name: "텔레그램 봇", img: "telegram-bot", desc: "텔레그램 봇을 24시간 켜 두기" },
  { id: "DATABASE", name: "데이터베이스", img: "database", desc: "MySQL · PostgreSQL · Redis 저장소" },
  { id: "APP", name: "앱", img: "apps", desc: "Node.js · Python · Java 프로그램을 24시간 켜 두기" },
  { id: "GAME", name: "다른 게임", img: "games", desc: "테라리아 · 발헤임 등 게임 서버" },
  { id: "GENERAL", name: "VPS", img: "vps", desc: "내 마음대로 쓰는 리눅스 컴퓨터" },
  { id: "LAVALINK", name: "음악 봇 노드", img: "lavalink", desc: "디스코드 음악 봇용 Lavalink" },
  { id: "VOICE", name: "TeamSpeak", img: "teamspeak", desc: "음성 채팅 서버" },
];
/** 버전 · 언어마다 그림 (public/img/variant/<variant>.webp). 없으면 종류 그림 */
const VARIANT_IMG = ["paper", "purpur", "spigot", "vanilla", "forge", "fabric", "neoforge", "bedrock", "modpack", "nodejs", "python", "java", "rust", "bun", "mysql", "postgresql", "redis"];
export const eggImg = (variant: string | null | undefined, category: string) =>
  variant && VARIANT_IMG.includes(variant.toLowerCase()) ? `/img/variant/${variant.toLowerCase()}.webp` : `/img/thumb/${KINDS.find((k) => k.id === category)?.img ?? "vps"}.webp`;

/** 새로 만들 때 보여 줄 종류 (음악 봇 노드 · TeamSpeak 는 숨김, 이미 있는 서버 표시는 KINDS 그대로) */
export const MAKEABLE = KINDS.filter((k) => ["MINECRAFT", "DISCORD_BOT", "APP", "DATABASE"].includes(k.id));
