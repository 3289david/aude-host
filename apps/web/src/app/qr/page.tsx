import { redirect } from "next/navigation";
import { db, t, eq } from "@aude/db";
import { getUser } from "@/lib/session";
import { deviceLine } from "@/lib/device";
import { Plain } from "../oauth/Plain";
import { QrApprove } from "./QrApprove";

export const metadata = { title: "QR 로그인", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id = "" } = await searchParams;
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(`/qr?id=${id}`)}`);
  const q = id ? await db.query.qrLogins.findFirst({ where: eq(t.qrLogins.id, id) }) : null;
  if (!q || q.status !== "PENDING" || q.expiresAt < new Date()) return <Plain title="만료된 QR 이에요"><p className="text-sm text-muted">컴퓨터의 로그인 화면에서 QR 을 새로 만들어 주세요.</p></Plain>;
  return (
    <Plain title="컴퓨터에서 로그인할까요?">
      <p className="text-sm text-muted"><b className="text-white">{u.email}</b> 계정으로 아래 기기를 로그인시켜요. 내가 지금 쓰는 컴퓨터가 아니면 취소해 주세요.</p>
      <div className="mt-4 rounded-2xl border border-line bg-white/[0.02] p-4 text-sm"><div className="font-semibold">{deviceLine(q.userAgent)}</div><div className="mt-1 font-mono text-xs text-muted">{q.ip}</div></div>
      <QrApprove id={q.id} />
    </Plain>
  );
}
