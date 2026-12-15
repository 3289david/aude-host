import { redirect } from "next/navigation";
import { readAuthorize, denyReason, needsConsent, approve, backWith, OAuthError, SCOPE_KO, type AuthQuery } from "@aude/core/identity";
import { getUser, currentSession, clientIp } from "@/lib/session";
import { Plain } from "../Plain";
import { SwitchAccount } from "../SwitchAccount";

export const metadata = { title: "로그인 허용", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string")) as AuthQuery;
  const self = `/oauth/authorize?${new URLSearchParams(q as Record<string, string>)}`;
  let to: string | null = null, problem: string | null = null;
  let view: { name: string; logo: string | null; color: string | null; scopes: string[]; host: string; sandbox: boolean; me: string } | null = null;
  try {
    const r = await readAuthorize(q);
    const silent = r.prompt.includes("none");
    const user = await getUser(), session = await currentSession();
    const age = session ? (Date.now() - session.createdAt.getTime()) / 1000 : Infinity;
    // 다시 로그인하라는 요청이면, 방금(2분 안) 로그인한 것만 인정한다
    const stale = (r.prompt.includes("login") && age > 120) || (r.maxAge !== undefined && age > Math.max(r.maxAge, 30));
    if (!user || !session || stale) {
      if (silent) throw backWith(r, "login_required", "user is not signed in");
      to = `/login?next=${encodeURIComponent(self)}${user ? "&force=1" : ""}`;
    } else {
      const why = await denyReason(r, user, await clientIp());
      if (why) { if (silent) throw backWith(r, "access_denied", "user is not allowed to use this client"); problem = why; }
      else if (await needsConsent(r, user.id)) {
        if (silent) throw backWith(r, "consent_required", "user consent is required");
        view = { name: r.app.name, logo: r.app.logoUrl, color: r.app.brandColor, scopes: r.scopes, host: new URL(r.redirectUri).host, sandbox: r.app.sandbox, me: user.email };
      } else to = await approve(r, user, session, await clientIp());
    }
  } catch (e) {
    if (!(e instanceof OAuthError)) throw e;
    if (e.redirect) to = e.redirect; else problem = e.message;
  }
  if (to) redirect(to);
  if (!view) return <Plain title="로그인할 수 없어요"><p className="text-sm text-muted">{problem}</p><SwitchAccount next={self} /></Plain>;
  return (
    <Plain title={`${view.name}에 로그인할까요?`} logo={view.logo} color={view.color}>
      <p className="text-sm text-muted"><b className="text-white">{view.me}</b> 계정으로 로그인해요. 허용하면 이 서비스가 아래 정보를 볼 수 있어요.</p>
      <ul className="mt-4 space-y-2 rounded-2xl border border-line bg-white/[0.02] p-4 text-sm">{view.scopes.map((s) => <li key={s} className="flex items-center gap-2"><span className="text-ok" aria-hidden="true">✓</span>{SCOPE_KO[s] ?? s}</li>)}</ul>
      <p className="mt-3 text-xs text-muted">허용하면 {view.host}(으)로 돌아가요. 계정 화면의 &apos;연결된 서비스&apos;에서 언제든 끊을 수 있어요.</p>
      {view.sandbox && <p className="mt-2 text-xs text-warn">아직 시험 중인 서비스예요.</p>}
      <form method="POST" action="/api/oauth/authorize" className="mt-6 grid grid-cols-2 gap-2">
        {Object.entries(q).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <button name="decision" value="deny" className="rounded-full border border-line py-3 font-semibold text-muted transition hover:text-white">취소</button>
        <button name="decision" value="allow" className="rounded-full bg-white py-3 font-bold text-[#05060a] transition hover:-translate-y-px">허용하기</button>
      </form>
      <SwitchAccount next={self} />
    </Plain>
  );
}
