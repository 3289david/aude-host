"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { useApi, useAction, Copy, ask, Button, Input } from "@/components/ui";

function Box({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return <section className="rounded-3xl border border-line bg-white/[0.02] p-6"><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}<div className="mt-5">{children}</div></section>;
}

/** 휴대폰을 잃어버렸을 때 쓰는 백업 코드 */
export function BackupCodes() {
  const d = useApi<{ left: number }>("/api/me/backup-codes");
  const { busy, run } = useAction();
  const [codes, setCodes] = useState<string[] | null>(null), [code, setCode] = useState("");
  return (
    <Box title="백업 코드" sub="인증 앱을 쓰는 휴대폰을 잃어버렸을 때 6자리 숫자 대신 쓰는 코드예요. 한 코드는 한 번만 쓸 수 있어요.">
      {codes ? (
        <div className="pop-in rounded-2xl border border-accent/40 bg-accent/10 p-4">
          <p className="text-sm font-semibold">지금 한 번만 보여 드려요. 안전한 곳에 적어 두세요.</p>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="mt-3"><Copy text={codes.join("\n")} /></div>
        </div>
      ) : (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run("bc", async () => { const r = await api<{ codes: string[] }>("/api/me/backup-codes", { body: { code } }); setCodes(r.codes); setCode(""); await d.reload(); }); }}>
          <span className="mr-2 text-sm text-muted">남은 코드 {d.data?.left ?? "-"}개</span>
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="인증 앱의 6자리 숫자" inputMode="numeric" autoComplete="one-time-code" className="!w-52" />
          <Button loading={busy === "bc"} disabled={code.length < 6}>{d.data?.left ? "새로 만들기" : "백업 코드 만들기"}</Button>
        </form>
      )}
    </Box>
  );
}

export function ChangeEmail({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ email: "", password: "" });
  return (
    <Box title="이메일 바꾸기" sub={`지금 이메일은 ${email} 이에요. 새 주소로 보낸 메일의 버튼을 눌러야 바뀌어요.`}>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("em", async () => { await api("/api/me/email", { body: { email: f.email, password: f.password || undefined } }); setF({ email: "", password: "" }); }, "새 주소로 확인 메일을 보냈어요."); }}>
        <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="새 이메일" autoComplete="email" className="min-w-[200px] flex-1" />
        {hasPassword && <Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="비밀번호" autoComplete="current-password" className="!w-44" />}
        <Button loading={busy === "em"} disabled={!f.email.includes("@") || (hasPassword && !f.password)}>확인 메일 받기</Button>
      </form>
    </Box>
  );
}

const METHOD: Record<string, string> = { password: "비밀번호", magic: "메일 링크", passkey: "패스키", qr: "QR", cert: "인증서", sso: "회사 SSO", discord: "디스코드", google: "Google", github: "GitHub", kakao: "카카오", naver: "네이버", register: "회원가입" };
/** 최근 로그인 기록 */
export function LoginHistory() {
  const d = useApi<{ id: string; at: string; ip: string; device: string; method: string | null }[]>("/api/me/logins");
  return (
    <Box title="로그인 기록" sub="최근 30번까지 보여요. 모르는 기록이 있으면 비밀번호를 바꾸고 모든 기기에서 로그아웃해 주세요.">
      <ul className="max-h-72 divide-y divide-line overflow-y-auto text-sm">
        {(d.data ?? []).map((r) => <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2"><span className="w-36 shrink-0 text-xs text-muted">{dt(r.at)}</span><span>{r.device}</span><span className="text-muted">{METHOD[r.method ?? ""] ?? ""}</span><span className="ml-auto font-mono text-xs text-muted">{r.ip}</span></li>)}
        {d.data?.length === 0 && <li className="py-2 text-muted">아직 기록이 없어요.</li>}
      </ul>
    </Box>
  );
}

/** Audest 계정으로 로그인한 다른 서비스 */
export function ConnectedApps() {
  const d = useApi<{ id: string; name: string; company: string; scopes: string[]; since: string }[]>("/api/me/apps");
  const { run } = useAction();
  return (
    <Box title="연결된 서비스" sub="Audest 계정으로 로그인한 다른 서비스예요. 연결을 끊으면 그 서비스에서 로그아웃돼요.">
      {d.data?.length ? (
        <ul className="divide-y divide-line">{d.data.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-3"><div><div className="font-semibold">{a.name} <span className="text-xs font-normal text-muted">{a.company}</span></div><div className="text-xs text-muted">{a.scopes.join(", ")} · {dt(a.since)}부터</div></div>
            <Button size="sm" variant="ghost" onClick={() => void (async () => { if (await ask.confirm(`${a.name} 연결을 끊을까요?`)) await run(a.id, async () => { await api("/api/me/apps", { method: "DELETE", body: { id: a.id } }); await d.reload(); }, "연결을 끊었어요."); })()}>연결 끊기</Button></li>
        ))}</ul>
      ) : <p className="text-sm text-muted">아직 연결된 서비스가 없어요.</p>}
    </Box>
  );
}
