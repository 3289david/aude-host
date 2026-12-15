"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, fingerprint } from "@/lib/api";
import { Button, Input, Field, toast, ask } from "./ui";
import { Captcha, type CaptchaHandle } from "./Captcha";
import { startAuthentication } from "@simplewebauthn/browser";
import { QrLogin } from "./QrLogin";

const ERRORS: Record<string, string> = {
  oauth_state: "로그인 요청이 만료됐어요.", oauth_token: "디스코드 인증에 실패했어요.", banned: "이용이 제한된 계정이에요.",
  totp_required: "2단계 인증 계정은 이메일로 로그인하세요.", discord_no_email: "인증된 이메일이 없어요.", invalid: "잘못되었거나 만료된 링크예요.",
  oauth_disabled: "이 로그인 방법은 아직 준비 중이에요.", oauth_no_email: "인증된 이메일이 있는 계정만 가입할 수 있어요.",
};

export function AuthForm({ mode, go, social, service }: { /** 로그인하면 열리는 서비스 이름 */ service: string; mode: "login" | "register"; /** 로그인 뒤 갈 전체 주소 (서버에서 우리 주소인지 확인한 것) */ go: string; social: { kakao: boolean; naver: boolean } }) {
  const sp = useSearchParams();
  const next = go;
  const keep = sp.get("next") ? `?next=${encodeURIComponent(sp.get("next")!)}` : "";
  // 같은 와이파이의 휴대폰으로 개발 서버를 볼 때는 주소를 바꾸지 않는다
  const leave = () => { const u = new URL(next); window.location.href = u.hostname === "localhost" && location.hostname !== "localhost" ? u.pathname + u.search : next; };
  const [qr, setQr] = useState(false), [sent, setSent] = useState(false);
  const [f, setF] = useState({ email: "", password: "", name: "", totp: "", agree: false });
  const [needTotp, setNeedTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const err = sp.get("error") ?? (sp.get("verify") === "invalid" ? "invalid" : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const [fp, altcha] = await Promise.all([fingerprint(), captcha.current?.token()]);
      if (mode === "login") {
        const r = await api<{ needsTotp?: boolean }>("/api/auth/login", { body: { email: f.email, password: f.password, totp: f.totp || undefined, fingerprint: fp, altcha } });
        if (r.needsTotp) { setNeedTotp(true); return; }
      } else {
        await api("/api/auth/register", { body: { email: f.email, password: f.password, name: f.name, fingerprint: fp, agree: f.agree, altcha } });
        toast.ok("가입했어요. 인증 메일도 보냈어요.");
      }
      leave();
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };

  // 패스키 로그인: 지문 · 얼굴 · 기기 잠금으로
  const passkey = async () => {
    setBusy(true);
    try {
      const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/api/auth/passkey/login");
      const response = await startAuthentication({ optionsJSON });
      await api("/api/auth/passkey/login", { body: { response, fingerprint: await fingerprint() } });
      leave();
    } catch (e) {
      // 사용자가 창을 닫은 것은 오류로 보이지 않는다
      if (!(e instanceof Error && /NotAllowedError|AbortError|cancel/i.test(`${e.name} ${e.message}`))) toast.err(e);
    } finally { setBusy(false); }
  };

  // 비밀번호 없이 메일 링크로
  const magic = async () => {
    const email = (f.email.includes("@") ? f.email : await ask.prompt("로그인 링크를 받을 이메일을 적어 주세요", "", { placeholder: "name@example.com", ok: "링크 받기" }))?.trim();
    if (!email) return;
    setBusy(true);
    try { await api("/api/auth/magic", { body: { email, next: sp.get("next") ?? undefined, altcha: await captcha.current?.token() } }); setSent(true); } catch (e) { toast.err(e); } finally { setBusy(false); }
  };

  // 회사 SSO: 회사 이메일을 받아 그 회사의 로그인 화면으로
  const sso = async () => {
    const email = (f.email.includes("@") ? f.email : await ask.prompt("회사 이메일을 적어 주세요", "", { placeholder: "name@company.co.kr", ok: "계속" }))?.trim();
    if (!email) return;
    setBusy(true);
    try { const r = await api<{ url: string }>("/api/auth/sso/start", { body: { email } }); window.location.href = r.url; }
    catch (e) { toast.err(e); setBusy(false); }
  };

  return (
    <div className="mx-auto grid max-w-4xl items-center gap-14 md:grid-cols-2"><div>
      <h1 className="text-3xl font-extrabold tracking-tight">{mode === "login" ? `${service}에 로그인해요` : "계정 만들기"}</h1>
      <p className="mt-2 text-sm text-muted">{mode === "login" ? "Audest 계정 하나로 모든 서비스를 쓸 수 있어요." : `가입하면 ${service}(으)로 바로 돌아가요.`}</p>
      {err && <p className="mt-4 rounded-lg bg-bad/10 p-3 text-sm text-bad">{ERRORS[err] ?? err}</p>}
      <div className="mt-7 space-y-2.5">
        <Social href={`/api/auth/discord?next=${encodeURIComponent(next)}`} label="Discord" glow="88,101,242" tile="bg-[#5865F2] text-white" icon={<DiscordIcon />} />
        {social.kakao && <Social href={`/api/auth/kakao?next=${encodeURIComponent(next)}`} label="카카오" glow="254,229,0" tile="bg-[#FEE500] text-[#191600]" icon={<b className="text-sm">K</b>} />}
        {social.naver && <Social href={`/api/auth/naver?next=${encodeURIComponent(next)}`} label="네이버" glow="3,199,90" tile="bg-[#03C75A] text-white" icon={<b className="text-lg">N</b>} />}
        <Social href={`/api/auth/google?next=${encodeURIComponent(next)}`} label="Google" glow="66,133,244" tile="bg-white" icon={<GoogleIcon />} />
        <Social href={`/api/auth/github/login?next=${encodeURIComponent(next)}`} label="GitHub" glow="200,210,230" tile="bg-[#24292f] text-white ring-1 ring-white/15" icon={<GithubIcon />} />
        {mode === "login" && (
          <button type="button" onClick={() => void passkey()} disabled={busy} style={{ ["--glow" as string]: "139,108,255" }}
            className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[rgba(var(--glow),.55)] hover:bg-white/[0.06] disabled:opacity-60">
            <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><KeyIcon /></span>
            <span className="relative flex-1 text-[15px] tracking-tight"><b className="font-semibold">패스키</b><span className="text-muted">로 로그인 (지문 · 얼굴)</span></span>
            <span className="relative mr-2 text-muted transition group-hover:translate-x-1 group-hover:text-white">→</span>
          </button>
        )}
      </div>
      {mode === "login" && (
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
          <button type="button" onClick={() => void magic()} className="font-semibold text-[#c4b5fd] hover:text-white">메일 링크로 로그인</button>
          <button type="button" onClick={() => setQr(true)} className="font-semibold text-[#c4b5fd] hover:text-white">QR 로 로그인</button>
          <button type="button" onClick={() => void sso()} className="font-semibold text-[#c4b5fd] hover:text-white">회사 계정(SSO)으로 로그인</button>
          {process.env.NEXT_PUBLIC_CERT_LOGIN_URL && <a href={process.env.NEXT_PUBLIC_CERT_LOGIN_URL} className="font-semibold text-[#c4b5fd] hover:text-white">인증서로 로그인</a>}
        </div>
      )}
      {sent && <p role="status" className="pop-in mt-4 rounded-2xl border border-ok/40 bg-ok/10 p-4 text-sm">가입된 이메일이면 로그인 링크를 보냈어요. 메일함을 확인해 주세요. 링크는 10분 동안 쓸 수 있어요.</p>}
      <QrLogin open={qr} onClose={() => setQr(false)} onDone={leave} />
      <div className="my-7 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />또는 이메일로<span className="h-px flex-1 bg-line" /></div>
      <form onSubmit={submit} className="space-y-4">
        {mode === "register" && <Field label="이름"><Input className="auth-input" required minLength={2} maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>}
        <Field label="이메일"><Input className="auth-input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
        <Field label="비밀번호"><Input className="auth-input" type="password" required minLength={mode === "register" ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === "login" ? "current-password" : "new-password"} /></Field>
        {needTotp && <Field label="2단계 인증 코드"><Input className="auth-input" autoComplete="one-time-code" placeholder="6자리 숫자 또는 백업 코드" maxLength={12} autoFocus value={f.totp} onChange={(e) => setF({ ...f, totp: e.target.value })} /></Field>}
        {mode === "register" && (
          <>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white/[0.03] p-3.5 text-sm transition hover:border-accent/40"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} className="mt-0.5" /><span><Link href="/legal/terms" className="underline" target="_blank">약관</Link>과 <Link href="/legal/privacy" className="underline" target="_blank">개인정보처리방침</Link>에 동의</span></label>
          </>
        )}
        <Captcha ref={captcha} />
        <Button className="w-full !py-3 !text-base" loading={busy} disabled={mode === "register" && !f.agree}>{mode === "login" ? "로그인" : "가입하기"}</Button>
      </form>
      <div className="mt-6 flex justify-between text-sm text-muted">
        {/* 가입 ↔ 로그인을 오가도 돌아갈 곳(next)은 그대로 */}
        {mode === "login" ? <><Link href={`/register${keep}`}>계정 만들기</Link><Link href="/forgot-password">비밀번호 찾기</Link></> : <Link href={`/login${keep}`}>로그인</Link>}
      </div>
      </div>
      <div className="hidden aspect-[3/4] overflow-hidden rounded-3xl border border-line bg-[#05060a] shadow-[0_30px_100px_-30px_rgba(139,107,255,.45)] md:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img fetchPriority="high" decoding="async" src={mode === "login" ? "/img/auth-login.webp" : "/img/auth-register.webp"} alt="" className="h-full w-full object-cover" width={1000} height={1333} />
      </div>
    </div>
  );
}

function Social({ href, label, icon, tile, glow }: { href: string; label: string; icon: React.ReactNode; tile: string; glow: string }) {
  return (
    <a href={href} style={{ ["--glow" as string]: glow }}
      className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] px-3 py-2.5 transition duration-200 hover:-translate-y-0.5 hover:border-[rgba(var(--glow),.55)] hover:bg-white/[0.06] hover:shadow-[0_10px_40px_-12px_rgba(var(--glow),.55)]">
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_120%_at_0%_50%,rgba(var(--glow),.16),transparent)] opacity-0 transition group-hover:opacity-100" />
      <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-sm ${tile}`}>{icon}</span>
      <span className="relative flex-1 text-[15px] tracking-tight"><b className="font-semibold">{label}</b><span className="text-muted">로 계속하기</span></span>
      <span className="relative mr-2 text-muted transition group-hover:translate-x-1 group-hover:text-white">→</span>
    </a>
  );
}
const KeyIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4" /><path d="M10.85 12.15 19 4M18 5l2 2M15 8l2 2" /></svg>
);
const DiscordIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189z"/></svg>
);
const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24z"/>
    <path fill="#FBBC05" d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.11z"/>
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z"/>
  </svg>
);
const GithubIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.82-.26.82-.57v-2.02c-3.34.73-4.04-1.6-4.04-1.6-.55-1.4-1.34-1.77-1.34-1.77-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3"/></svg>
);
