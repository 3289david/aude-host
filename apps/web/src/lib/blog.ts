import { t, and, or, eq, lte, isNull } from "@aude/db";
const COVERS = ["minecraft", "vps", "sites", "discord-bot", "apps", "database", "games", "teamspeak"];

/** 글마다 대표 그림 (제목에 맞는 단어가 있으면 그 그림, 없으면 슬러그로 고정 선택) */
export function coverOf(slug: string, title: string) {
  const s = `${slug} ${title}`.toLowerCase();
  const hit = ([["audest-ai", "ai"], ["free-plan", "c-free-plan"], ["free-website", "c-web"], ["auto-backup", "c-backup"], ["ai-domain", "c-attach"], ["remote-manage", "c-anywhere"], ["mcp-", "c-confirm"], ["phone-verify", "c-verify"], ["도메인", "sites"], ["주소", "sites"], ["사양", "vps"], ["pool", "vps"], ["봇", "discord-bot"], ["db", "database"], ["데이터베이스", "database"], ["마크", "minecraft"], ["마인크래프트", "minecraft"], ["문자", "telegram-bot"], ["storage", "database"], ["sftp", "vps"], ["친구", "games"]] as const).find(([w]) => s.includes(w));
  if (hit) return hit[1];
  let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length]!;
}

export const postDate = (d: Date | null) => d?.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }) ?? "";

/** 대표 그림 주소: 고른 그림이 있으면 그것, 없으면 제목에 맞는 그림 */
export const coverSrc = (p: { slug: string; title: string; cover: string | null }, thumb = false) => (p.cover?.startsWith("/") ? p.cover : `/img/${thumb ? "thumb/" : ""}${p.cover || coverOf(p.slug, p.title)}.webp`);
/** 지금 보이는 글: 공개했고 예약 시각이 지난 것 */
export const visible = (kind: "blog" | "notice") => and(eq(t.blogPosts.kind, kind), eq(t.blogPosts.published, true), or(isNull(t.blogPosts.publishedAt), lte(t.blogPosts.publishedAt, new Date())));
