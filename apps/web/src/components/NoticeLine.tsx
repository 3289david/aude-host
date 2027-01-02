import { cookies } from "next/headers";
import { currentNotice, siteUrl } from "@/lib/notice";
import { NoticeRow } from "./NoticeRow";

/** 새 공지 한 줄: 대시보드 내용 위와 홈 첫 화면에. 없거나 닫았으면 아무것도 안 그린다 */
export async function NoticeLine({ home }: { home?: boolean }) {
  const n = await currentNotice().catch(() => null);
  if (!n || (await cookies()).get("aude_notice")?.value === n.key) return null;
  return <NoticeRow text={n.text} href={home ? `/notice/${n.slug}` : siteUrl(`/notice/${n.slug}`)} k={n.key} home={home} />;
}
