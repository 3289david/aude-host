import Link from "next/link";
import { db, t, eq, and, gt, isNull } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { TransferAccept } from "./TransferAccept";

export const metadata = { title: "서버 소유권 받기" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tr = await db.query.serverTransfers.findFirst({ where: and(eq(t.serverTransfers.tokenHash, sha256(token)), gt(t.serverTransfers.expiresAt, new Date()), isNull(t.serverTransfers.acceptedAt)) });
  const server = tr ? await db.query.servers.findFirst({ where: eq(t.servers.id, tr.serverId), columns: { name: true } }) : null;
  const user = await getUser().catch(() => null);
  return (
    <Shell hero={{ title: "서버 소유권 받기", accent: "받으면 이 서버의 주인이 돼요" }}>
      {!tr || !server ? (
        <div className="mx-auto max-w-md text-center">
          <p className="text-muted">링크가 끝났거나 이미 쓴 링크예요. 보낸 사람에게 다시 보내 달라고 해 주세요.</p>
          <Link href="/dashboard" className="mt-8 inline-block rounded-full border border-line px-6 py-3 text-sm font-semibold">대시보드로</Link>
        </div>
      ) : (
        <TransferAccept token={token} server={server.name} email={tr.toEmail} loggedIn={!!user} wrongAccount={!!user && user.email !== tr.toEmail} />
      )}
    </Shell>
  );
}
