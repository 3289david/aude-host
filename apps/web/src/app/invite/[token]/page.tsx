import Link from "next/link";
import { db, t, eq, and, gt } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { InviteAccept } from "./InviteAccept";

const ROLE_KO: Record<string, string> = { OWNER: "주인", ADMIN: "관리자", OPERATOR: "운영자", DEVELOPER: "개발자", VIEWER: "보기만" };

export const metadata = { title: "서버 팀 초대" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // 링크부터 확인: 잘못됐거나 끝난 링크면 버튼 대신 이유를 보여 준다
  const inv = await db.query.serverInvites.findFirst({ where: and(eq(t.serverInvites.tokenHash, sha256(token)), gt(t.serverInvites.expiresAt, new Date())) });
  const server = inv ? await db.query.servers.findFirst({ where: eq(t.servers.id, inv.serverId), columns: { name: true } }) : null;
  const user = await getUser().catch(() => null);
  return (
    <Shell hero={{ title: "서버 팀 초대", accent: "함께 서버를 관리해요" }}>
      {!inv || !server ? (
        <div className="mx-auto max-w-md text-center">
          <p className="text-muted">링크가 끝났거나 잘못됐어요. 초대한 사람에게 다시 보내 달라고 해 주세요.</p>
          <Link href="/dashboard" className="mt-8 inline-block rounded-full border border-line px-6 py-3 text-sm font-semibold">대시보드로</Link>
        </div>
      ) : (
        <InviteAccept token={token} server={server.name} role={ROLE_KO[inv.role] ?? inv.role} email={inv.email} loggedIn={!!user} wrongAccount={!!user && user.email !== inv.email} />
      )}
    </Shell>
  );
}
