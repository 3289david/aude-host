"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, toast, Select, ask, Modal } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { Avatar } from "@/components/Avatar";
import { MsLogo } from "@/components/MsLogo";
import { startRegistration } from "@simplewebauthn/browser";
import { BackupCodes, ChangeEmail, LoginHistory, ConnectedApps } from "./Extra";

type Me = { id: string; email: string; name: string; emailVerified: boolean; phoneVerified: boolean; totpEnabled: boolean; discord: { username: string } | null; github: { login: string } | null; google: boolean; kakao: boolean; naver: boolean; social: { kakao: boolean; naver: boolean; minecraft: boolean }; enterprise: boolean; hasPassword: boolean; referralCode: string; avatar: string | null; mcName: string | null; mcVerified: boolean; loginAlerts: boolean; discordNotify: boolean; mailPrefs: Record<string, boolean>; oauthAvatars: Partial<Record<"discord" | "github" | "google", string>> };
type Tok = { id: string; name: string; prefix: string; scopes: string[]; serverId: string | null; lastUsedAt: string | null; createdAt: string };
type Srv = { id: string; name: string; owner: boolean };
type Tab = "me" | "security" | "alerts" | "pay" | "links" | "dev";
type Sess = { id: string; browser: string; os: string; mobile: boolean; ip: string; createdAt: string; lastSeenAt: string; current: boolean };
type Ord = { id: string; type: string; status: string; method: string; amountKrw: number; createdAt: string; paidAt: string | null };

declare global { interface Window { IMP?: { init: (c: string) => void; certification: (p: Record<string, unknown>, cb: (r: { success: boolean; imp_uid: string; error_msg?: string }) => void) => void } } }

const TABS: [Tab, string][] = [["me", "내 정보"], ["security", "보안"], ["alerts", "알림"], ["pay", "결제"], ["links", "연결"], ["dev", "개발자"]];

/* 공통 모양 */
const input = "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 outline-none transition placeholder:text-white/25 focus:border-accent";
const primary = "shrink-0 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "shrink-0 rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-white/30 hover:text-white";
/** open 이 아니면 한 줄로 접혀 있고, 버튼을 눌러 창에서 바꾼다 */
function Box({ title, sub, open, value, actions, children }: { title: string; sub?: string; open?: boolean; value?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  if (!open) return <Fold title={title} sub={sub} value={value}>{children}</Fold>;
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{actions}</div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex min-h-[56px] items-center justify-between gap-4 py-2">{label}<div className="shrink-0">{children}</div></div>;
}
const Ok = ({ children }: { children: React.ReactNode }) => <span className="rounded-full bg-ok/15 px-3 py-1 text-sm font-semibold text-ok">{children}</span>;

export function Account({ portoneCode }: { portoneCode: string | null }) {
  const me = useApi<Me>("/api/me");
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>(TABS.find(([k]) => k === sp.get("tab"))?.[0] ?? "me");
  // #tokens 로 들어오면 개발자 탭
  useEffect(() => {
    const check = () => { if (window.location.hash === "#tokens") setTab("dev"); };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  if (!me.data) return <Loading error={me.error} />;
  const u = me.data;
  const linked = sp.get("linked"), err = sp.get("error");
  const msg = sp.get("email") === "changed" ? "이메일을 바꿨어요." : err === "email" ? "만료됐거나 이미 쓰는 이메일이라 바꾸지 못했어요." : linked ? `${PROVIDER[linked] ?? linked} 계정을 연결했어요.` : err ? (err.endsWith("_taken") ? `이 ${PROVIDER[err.replace("_taken", "")] ?? ""} 계정은 이미 다른 계정에 연결돼 있어요.` : "연결하지 못했어요. 다시 해 주세요.") : null;

  return (
    <div className="space-y-8">
      {/* 한 줄: 나 · 탭 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={u.name} src={u.avatar} size={56} />
          <div><div className="text-2xl font-extrabold">{u.name}</div><div className="text-sm text-muted">{u.email}</div></div>
        </div>
        <div className="flex w-full rounded-full border border-line bg-white/[0.03] p-1 text-sm sm:w-auto">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={cx("whitespace-nowrap rounded-full py-2 font-semibold transition max-sm:flex-auto sm:px-5", tab === id ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{label}</button>
          ))}
        </div>
      </div>
      {msg && <div className="rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">{msg}</div>}
      <div key={tab} className="tab-in-r mx-auto max-w-3xl space-y-5">
        {tab === "me" && <Profile u={u} reload={me.reload} portoneCode={portoneCode} />}
        {tab === "security" && <Security u={u} reload={me.reload} />}
        {tab === "alerts" && <Alerts u={u} reload={me.reload} />}
        {tab === "pay" && <Payments />}
        {tab === "links" && <Links u={u} reload={me.reload} />}
        {tab === "dev" && <Tokens />}
      </div>
    </div>
  );
}

function Profile({ u, reload, portoneCode }: { u: Me; reload: () => Promise<unknown>; portoneCode: string | null }) {
  const { busy, run } = useAction();
  const [name, setName] = useState(u.name);
  const phone = async () => {
    if (!portoneCode) throw new Error("본인인증이 아직 준비되지 않았어요.");
    if (!window.IMP) await new Promise<void>((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdn.iamport.kr/v1/iamport.js"; sc.onload = () => res(); sc.onerror = () => rej(new Error("인증 모듈을 불러오지 못했어요.")); document.head.appendChild(sc); });
    window.IMP!.init(portoneCode);
    const impUid = await new Promise<string>((res, rej) => window.IMP!.certification({ popup: true }, (r) => (r.success ? res(r.imp_uid) : rej(new Error(r.error_msg ?? "인증을 취소했어요.")))));
    await api("/api/me/phone", { body: { impUid, purpose: "payment" } });
    await reload();
  };
  return (<>
    <Box open title="내 정보">
      <Photo u={u} reload={reload} />
      <label className="text-sm text-muted">이름</label>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
        <button disabled={!name.trim() || name === u.name || busy === "n"} className={primary} onClick={() => run("n", async () => { await api("/api/me", { method: "PATCH", body: { name } }); await reload(); }, "저장했어요.")}>저장</button>
      </div>
      <div className="mt-6 divide-y divide-line border-t border-line">
        <Row label={<div><div className="font-semibold">이메일</div><div className="text-sm text-muted">{u.email}</div></div>}>
          {u.emailVerified ? <Ok>인증됨</Ok> : <button className={ghost} onClick={() => run("rs", () => api("/api/auth/resend", { method: "POST" }), "인증 메일을 다시 보냈어요.")}>인증 메일 보내기</button>}
        </Row>
        <Row label={<div><div className="font-semibold">휴대폰 인증</div><div className="text-sm text-muted">무료 서버 · 결제할 때 필요해요</div>{!u.phoneVerified && <a href="/verify?next=/account" className="mt-3 inline-block rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a]">인증하기 →</a>}</div>}>
          {u.phoneVerified ? <Ok>완료</Ok> : null}
        </Row>
      </div>
    </Box>
    <Folds>
      <ChangeEmail email={u.email} hasPassword={u.hasPassword} />
      <MyData />
      <DeleteAccount hasPassword={u.hasPassword} />
    </Folds>
  </>);
}

const PROVIDER: Record<string, string> = { kakao: "카카오", naver: "네이버", discord: "디스코드", github: "GitHub", google: "Google" };

/** 사진 줄이기: 가운데를 정사각형으로 잘라 256px webp */
async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const n = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 256, 256);
  return c.toDataURL("image/webp", 0.85);
}

/** 프로필 사진: 소셜 계정 사진을 고르거나 직접 올리기 */
function Photo({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const save = async (avatar: string | null) => {
    setBusy(true);
    try { await api("/api/me", { method: "PATCH", body: { avatar } }); await reload(); toast.ok("사진을 바꿨어요."); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const social = Object.entries(u.oauthAvatars ?? {}).filter(([, v]) => !!v) as [string, string][];
  const choice = (key: string, src: string | null, label: string) => (
    <button key={key} disabled={busy} onClick={() => void save(src)} title={label}
      className={cx("flex flex-col items-center gap-1.5 rounded-2xl p-2 text-xs transition", u.avatar === src ? "bg-accent/15 text-white ring-2 ring-accent" : "text-muted hover:bg-white/5 hover:text-white")}>
      <Avatar name={u.name} src={src} size={48} />{label}
    </button>
  );
  return (
    <div className="mb-6 flex flex-wrap items-center gap-5 border-b border-line pb-6">
      <Avatar name={u.name} src={u.avatar} size={88} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">프로필 사진</div>
        <div className="mt-2 flex flex-wrap items-end gap-1">
          {social.map(([k, v]) => choice(k, v, PROVIDER[k] ?? k))}
          {choice("none", null, "기본")}
          <label className={cx("flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl p-2 text-xs text-muted transition hover:bg-white/5 hover:text-white", busy && "pointer-events-none opacity-50")}>
            <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-dashed border-white/25 text-xl">+</span>올리기
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f) return;
              if (f.size > 10 * 1024 * 1024) return toast.err(new Error("10MB 이하 사진만 올릴 수 있어요."));
              try { await save(await shrink(f)); } catch (err) { toast.err(err); }
            }} />
          </label>
        </div>
        
      </div>
    </div>
  );
}

function Security({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const { run } = useAction();
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [totp, setTotp] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  return (
    <Folds>
      <Box title={u.hasPassword ? "비밀번호 바꾸기" : "비밀번호 만들기"}>
        <div className="space-y-2">
          {u.hasPassword && <input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} placeholder="지금 비밀번호" className={input} />}
          <div className="flex gap-2">
            <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} placeholder="새 비밀번호 (8자 이상)" className={input} />
            <button disabled={pw.newPassword.length < 8} className={primary} onClick={() => run("pw", async () => { await api("/api/me", { method: "PATCH", body: pw }); setPw({ currentPassword: "", newPassword: "" }); await reload(); }, "바꿨어요.")}>저장</button>
          </div>
        </div>
      </Box>
      <Box title="2단계 인증" sub="로그인할 때 6자리 코드를 한 번 더 확인해요." value={u.totpEnabled ? "켜짐" : "꺼짐"}>
        {u.totpEnabled ? (
          <div className="flex flex-wrap items-center gap-2">
            <Ok>켜짐</Ok>
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="코드 6자리" inputMode="numeric" className={cx(input, "max-w-[180px]")} />
            <button disabled={code.length !== 6} className={ghost} onClick={() => run("off", async () => { await api("/api/auth/totp/disable", { body: { code } }); setCode(""); await reload(); }, "껐어요.")}>끄기</button>
          </div>
        ) : totp ? (
          <div className="flex flex-wrap items-start gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src={totp.qr} alt="QR" className="h-40 w-40 rounded-2xl bg-white p-2" />
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm text-muted">인증 앱으로 QR 을 찍고 나온 숫자를 적어 주세요.</p>
              <p className="break-all font-mono text-xs text-white/50">{totp.secret}</p>
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="코드 6자리" inputMode="numeric" className={input} />
                <button disabled={code.length !== 6} className={primary} onClick={() => run("on", async () => { await api("/api/auth/totp/enable", { body: { code } }); setTotp(null); setCode(""); await reload(); }, "2단계 인증을 켰어요.")}>켜기</button>
              </div>
            </div>
          </div>
        ) : <button className={primary} onClick={() => run("setup", async () => setTotp(await api("/api/auth/totp/setup", { method: "POST" })))}>켜기</button>}
      </Box>
      <Passkeys />
      {u.totpEnabled && <BackupCodes />}
      {u.enterprise && <Certs />}
      <Sessions />
      <LoginHistory />
    </Folds>
  );
}

/** 알림: 받을 메일을 스위치로 고른다. 결제 · 보안 · 만료로 정지 · 삭제 직전 메일은 끌 수 없다 */
/** 알림 종류: [이름, 설명, 메일 설정, 디스코드 설정]. 설정이 null 이면 늘 보내거나 없는 것 */
const ALERTS: [string, string, string | null, string | null][] = [
  ["서버 기간", "기간이 곧 끝날 때와 자동으로 연장됐을 때", "expiry", "expiry_dm"],
  ["서버 문제", "서버가 멈추거나 백업에 실패했을 때", "server", "server_dm"],
  ["고객지원 답변", "문의에 답변이 왔을 때", "support", "support_dm"],
  ["쿠폰", "쿠폰을 받았을 때", "events", "events_dm"],
  ["새 기기 로그인", "처음 보는 기기에서 로그인했을 때", "login", "login_dm"],
  ["결제", "결제가 끝났을 때", null, "pay_dm"],
];
function Alerts({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const save = (key: string, body: object, on: boolean) => void run(key, async () => { await api("/api/me", { method: "PATCH", body }); await reload(); }, on ? "알림을 켰어요." : "알림을 껐어요.");
  const isOn = (k: string) => (k === "login" ? u.loginAlerts : !!u.mailPrefs[k]);
  const flip = (k: string) => save(k, k === "login" ? { loginAlerts: !u.loginAlerts } : { mailPrefs: { [k]: !isOn(k) } }, !isOn(k));
  const cell = "grid w-14 shrink-0 place-items-center sm:w-20", dc = !!u.discord;
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
        <div className="flex items-end gap-2 border-b border-line px-4 py-4 text-xs font-semibold text-muted sm:px-6"><span className="flex-1 text-base font-bold text-white">어디로 알려 드릴까요?</span><span className={cell}>메일</span><span className={cell}>디스코드</span></div>
        <div className="divide-y divide-line">
          {ALERTS.map(([label, sub, mail, dm]) => (
            <div key={label} className="flex items-center gap-2 px-4 py-4 sm:px-6">
              <div className="min-w-0 flex-1"><div className="font-bold">{label}</div><p className="mt-0.5 break-keep text-sm text-muted">{sub}</p></div>
              <span className={cell}>{mail ? <Switch label={`${label} 메일`} on={isOn(mail)} disabled={busy === mail} onClick={() => flip(mail)} /> : <span className="text-xs text-muted">항상</span>}</span>
              <span className={cell}>{dm && <Switch label={`${label} 디스코드`} on={dc && u.discordNotify && isOn(dm)} disabled={!dc || !u.discordNotify || busy === dm} onClick={() => flip(dm)} />}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-4 py-4 text-sm text-muted sm:px-6">
          {!dc ? <>디스코드로 받으려면 <a href="/account?tab=links" className="font-semibold text-accent">계정을 연결해 주세요.</a></>
            : u.discordNotify ? <button className="font-semibold hover:text-white" disabled={busy === "dm"} onClick={() => save("dm", { discordNotify: false }, false)}>디스코드 알림 모두 끄기</button>
            : <button className="font-semibold text-accent" disabled={busy === "dm"} onClick={() => save("dm", { discordNotify: true }, true)}>디스코드 알림 다시 켜기</button>}
        </div>
      </section>
      <Folds><Fold title="이벤트 · 할인 소식 (광고)" sub="새 이벤트와 할인 소식을 메일과 문자로 받아요." actions={<Switch label="이벤트 · 할인 소식" on={!!u.mailPrefs.marketing} disabled={busy === "marketing"} onClick={() => flip("marketing")} />} /></Folds>
      <p className="px-1 text-sm text-muted">비밀번호, 서버 만료와 삭제처럼 중요한 메일은 꺼도 보내 드려요.</p>
    </div>
  );
}

function Switch({ label, on, disabled, onClick }: { label: string; on: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}
      className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200", on ? "bg-accent shadow-[0_0_16px_rgba(139,107,255,.6)]" : "bg-white/10 ring-1 ring-inset ring-white/20")}>
      <span className={cx("absolute left-1 top-1 h-5 w-5 rounded-full shadow transition-transform duration-200", on ? "translate-x-5 bg-white" : "translate-x-0 bg-white/60")} />
    </button>
  );
}

type Cert = { id: string; name: string; fingerprint: string; createdAt: string; lastUsedAt: string | null };
/** 인증서 로그인: 브라우저에 설치하는 클라이언트 인증서 */
function Certs() {
  const d = useApi<{ loginUrl: string | null; certs: Cert[] }>("/api/me/certs");
  const { busy, run } = useAction();
  const [made, setMade] = useState<{ password: string; url: string } | null>(null);
  const make = () => run("cert", async () => {
    const r = await api<{ file: string; password: string }>("/api/me/certs", { body: { name: navigator.platform || "인증서" } });
    const bin = Uint8Array.from(atob(r.file), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bin], { type: "application/x-pkcs12" }));
    const a = document.createElement("a"); a.href = url; a.download = "audest-certificate.p12"; a.click();
    setMade({ password: r.password, url });
    await d.reload();
  });
  return (
    <Box title="인증서 로그인" sub="인증서를 설치한 컴퓨터에서 비밀번호 없이 로그인해요.">
      {(d.data?.certs ?? []).map((c) => (
        <Row key={c.id} label={<div><div className="font-semibold">{c.name}</div><div className="font-mono text-xs text-muted">{c.fingerprint}… · {c.lastUsedAt ? `마지막 사용 ${dt(c.lastUsedAt)}` : `만든 날 ${dt(c.createdAt)}`}</div></div>}>
          <button className={ghost} onClick={() => void (async () => { if (await ask.confirm(`"${c.name}" 인증서를 지울까요? 그 인증서로는 더 로그인할 수 없어요.`)) await run(`c${c.id}`, async () => { await api(`/api/me/certs/${c.id}`, { method: "DELETE" }); await d.reload(); }, "지웠어요."); })()}>지우기</button>
        </Row>
      ))}
      {made && (
        <div className="pop-in my-3 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm">
          <div className="font-semibold">인증서 파일을 받았어요. 설치할 때 아래 비밀번호를 넣어 주세요.</div>
          <div className="mt-2 flex items-center gap-2 font-mono text-base"><span className="rounded-lg bg-black/40 px-3 py-1.5">{made.password}</span><Copy text={made.password} /></div>
          <p className="mt-2 text-xs text-muted">비밀번호는 지금 한 번만 보여요.</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={primary} disabled={busy === "cert"} onClick={() => void make()}>{busy === "cert" ? "만드는 중…" : "새 인증서 만들기"}</button>
        {d.data?.loginUrl && <a href={d.data.loginUrl} className={ghost}>인증서로 로그인해 보기</a>}
      </div>
    </Box>
  );
}

type Pk = { id: string; name: string; createdAt: string; lastUsedAt: string | null };
/** 패스키: 비밀번호 없이 지문 · 얼굴 · 기기 잠금으로 로그인 */
function Passkeys() {
  const list = useApi<Pk[]>("/api/me/passkeys");
  const { busy, run } = useAction();
  const add = () => run("pk-add", async () => {
    const optionsJSON = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/api/auth/passkey/register");
    let response;
    try { response = await startRegistration({ optionsJSON }); } catch (e) {
      if (e instanceof Error && /NotAllowedError|AbortError|cancel/i.test(`${e.name} ${e.message}`)) return;
      if (e instanceof Error && /InvalidStateError/.test(e.name)) throw new Error("이 기기는 이미 패스키를 등록했어요.");
      throw e;
    }
    const ua = navigator.userAgent;
    const name = /iPhone|iPad/.test(ua) ? "iPhone · iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "이 기기";
    await api("/api/auth/passkey/register", { body: { response, name } });
    await list.reload();
    toast.ok("패스키를 등록했어요. 다음부터 로그인 화면에서 '패스키로 로그인'을 누르면 돼요.");
  });
  return (
    <Box title="패스키" sub="지문이나 얼굴로 로그인해요.">
      {(list.data ?? []).map((p) => (
        <Row key={p.id} label={<div><div className="font-semibold">{p.name}</div><div className="text-xs text-muted">{p.lastUsedAt ? `마지막 사용 ${dt(p.lastUsedAt)}` : `등록 ${dt(p.createdAt)}`}</div></div>}>
          <button className={ghost} disabled={busy === `pk${p.id}`} onClick={() => void (async () => { if (await ask.confirm(`"${p.name}" 패스키를 지울까요?`)) await run(`pk${p.id}`, async () => { await api(`/api/me/passkeys/${p.id}`, { method: "DELETE" }); await list.reload(); }, "지웠어요."); })()}>지우기</button>
        </Row>
      ))}
      <button className={cx(primary, (list.data?.length ?? 0) > 0 && "mt-3")} disabled={busy === "pk-add"} onClick={() => void add()}>{busy === "pk-add" ? "등록하는 중…" : "이 기기로 패스키 등록"}</button>
    </Box>
  );
}

/** 내 정보 받기 (개인정보 열람) */
function MyData() {
  return (
    <Box title="내 정보 받기" sub="내 정보를 파일 하나로 받아요.">
      <a href="/api/me/export" className={cx(primary, "inline-block")}>내려받기</a>
    </Box>
  );
}

/** 회원 탈퇴 */
function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [pv, setPv] = useState<{ servers: string[]; paidActive: number; points: number } | null>(null);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, run } = useAction();
  const show = () => run("del-pv", async () => { setPv(await api("/api/me/delete")); setOpen(true); });
  return (
    <Box title="회원 탈퇴" sub="계정과 서버, 개인정보를 지워요. 지운 뒤에는 되돌릴 수 없어요.">
      {!open ? <button className={ghost} onClick={() => void show()}>탈퇴하기</button> : (
        <div className="space-y-3">
          <ul className="space-y-1.5 rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm">
            <li>{pv?.servers.length ? `서버 ${pv.servers.length}개(${pv.servers.slice(0, 3).join(", ")}${pv.servers.length > 3 ? " 등" : ""})가 바로 지워져요.` : "지울 서버는 없어요."}</li>
            {!!pv?.paidActive && <li>기간이 남은 유료 서버 {pv.paidActive}개도 지워지고, 남은 기간은 환불되지 않아요.</li>}
            {!!pv?.points && <li>남은 포인트 {pv.points.toLocaleString()}점이 사라져요.</li>}
            <li>결제 기록은 전자상거래법에 따라 5년 동안 이름 · 이메일 없이 보관해요.</li>
          </ul>
          {hasPassword && <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="비밀번호" className={input} autoComplete="current-password" />}
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="확인을 위해 '탈퇴' 를 적어 주세요" className={input} />
          <div className="flex gap-2">
            <button className={ghost} onClick={() => setOpen(false)}>그만두기</button>
            <button disabled={confirm.trim() !== "탈퇴" || (hasPassword && !pw) || busy === "del"} className="shrink-0 rounded-full bg-bad px-5 py-3 text-sm font-bold text-white transition disabled:opacity-40"
              onClick={() => run("del", async () => { await api("/api/me/delete", { body: { password: pw || undefined, confirm } }); window.location.href = "/"; })}>
              {busy === "del" ? "지우는 중…" : "탈퇴하기"}
            </button>
          </div>
        </div>
      )}
    </Box>
  );
}

/** 로그인한 기기: 모르는 기기는 바로 로그아웃 */
function Sessions() {
  const list = useApi<Sess[]>("/api/account/sessions");
  const { busy, run } = useAction();
  const others = (list.data ?? []).filter((x) => !x.current).length;
  const out = async (id?: string) => {
    if (!(await ask.confirm(id ? "이 기기에서 로그아웃할까요?" : `이 기기를 빼고 ${others}곳에서 모두 로그아웃할까요?`, { ok: "로그아웃", danger: true }))) return;
    await run(id ?? "all", async () => { await api(`/api/account/sessions${id ? `?id=${id}` : ""}`, { method: "DELETE" }); await list.reload(); }, "로그아웃했어요.");
  };
  return (
    <Box title="로그인한 기기" sub="모르는 기기가 있으면 로그아웃하고 비밀번호를 바꾸세요.">
      {!list.data ? <Loading error={list.error} /> : (
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {list.data.map((x) => (
            <div key={x.id} className="flex items-center gap-3 px-4 py-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.05] text-muted">
                {x.mobile
                  ? <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
                  : <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold">{x.browser} · {x.os}{x.current && <span className="rounded-full bg-ok/15 px-2 py-0.5 text-xs font-bold text-ok">이 기기</span>}</div>
                <div className="truncate text-xs text-muted">{x.ip} · {x.current ? "지금 쓰는 중" : `마지막 ${dt(x.lastSeenAt)}`} · 로그인 {dt(x.createdAt)}</div>
              </div>
              {!x.current && <button disabled={busy === x.id} onClick={() => void out(x.id)} className={ghost}>로그아웃</button>}
            </div>
          ))}
        </div>
      )}
      {others > 0 && <button disabled={busy === "all"} onClick={() => void out()} className={cx(ghost, "mt-4 border-bad/40 text-bad hover:border-bad hover:text-bad")}>다른 기기 모두 로그아웃</button>}
    </Box>
  );
}

const ORDER_KO: Record<string, string> = { DOMAIN: "도메인 구매", NEW_SERVER: "서버 구매", RENEWAL: "기간 연장", UPGRADE: "업그레이드", AI_CREDIT: "AI 사용량", POINT_CHARGE: "포인트 충전", POOL: "서버 구매", POOL_RENEWAL: "기간 연장", POOL_UPGRADE: "업그레이드" };
const METHOD_KO: Record<string, string> = { BANK_TRANSFER: "무통장", GROBLE: "카드", CARD: "카드", CRYPTO: "가상화폐", POINTS: "포인트", FREE: "무료" };

/** 결제 내역 + 증빙 (거래명세서 · 현금영수증 · 세금계산서는 주문 화면에서) */
function Payments() {
  const list = useApi<Ord[]>("/api/orders");
  const paid = (list.data ?? []).filter((o) => (o.status === "PAID" || o.status === "FULFILLED") && o.amountKrw > 0);
  return (
    <Box open title="결제 내역">
      {!list.data ? <Loading error={list.error} /> : paid.length === 0 ? <p className="text-sm text-muted">아직 결제한 내역이 없어요.</p> : (
        <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {paid.map((o) => (
            <a key={o.id} href={`/orders/${o.id}`} className="group flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-white/[0.03]">
              <div className="min-w-0"><div className="font-semibold">{ORDER_KO[o.type] ?? o.type}</div><div className="text-xs text-muted">{dt(o.paidAt ?? o.createdAt)} · {METHOD_KO[o.method] ?? o.method}</div></div>
              <span className="flex shrink-0 items-center gap-3"><b className="tabular-nums">{o.amountKrw.toLocaleString()}원</b><span className="text-muted transition group-hover:translate-x-1">→</span></span>
            </a>
          ))}
        </div>
      )}
    </Box>
  );
}

/** Microsoft 로그인으로 확인한 마크 계정 */
function McLink({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  if (!u.mcName) return <a href="/api/auth/minecraft" className="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]"><MsLogo />Microsoft 계정으로 연결</a>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" decoding="async" src={`https://mc-heads.net/avatar/${u.mcName}/48`} alt="" className="h-12 w-12 rounded-xl" />
      <div className="min-w-0 flex-1"><div className="font-bold">{u.mcName}</div><div className={cx("text-xs", u.mcVerified ? "text-ok" : "text-muted")}>{u.mcVerified ? "확인된 계정" : "확인되지 않은 이름"}</div></div>
      <a href="/api/auth/minecraft" className={ghost}>{u.mcVerified ? "다른 계정으로" : "계정 연결"}</a>
      <button disabled={busy === "mcx"} onClick={() => void run("mcx", async () => { await api("/api/me", { method: "PATCH", body: { mcName: null } }); await reload(); }, "연결을 끊었어요.")} className="text-xs text-muted hover:text-bad">끊기</button>
    </div>
  );
}

function Links({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const [mc, setMc] = useState(u.mcName ?? ""), [mcErr, setMcErr] = useState("");
  useEffect(() => { setMcErr(new URLSearchParams(location.search).get("mcError") ?? ""); }, []);
  const { busy, run } = useAction();
  return (
    <div className="space-y-5">
      <Box open title="연결된 계정">
        <div className="divide-y divide-line">
          {([["discord", "디스코드", u.discord?.username, "/api/auth/discord?next=/account?tab=links", true], ["google", "Google", u.google && "연결됨", "/api/auth/google?next=/account", true], ["github", "GitHub", u.github?.login, "/api/auth/github", true], ["kakao", "카카오", u.kakao && "연결됨", "/api/auth/kakao?next=/account", u.social.kakao], ["naver", "네이버", u.naver && "연결됨", "/api/auth/naver?next=/account", u.social.naver]] as const).filter(([, , on, , can]) => on || can).map(([id, label, on, href]) => (
            <Row key={id} label={<div className="font-semibold">{label}</div>}>{on ? <span className="flex items-center gap-3"><Ok>{on}</Ok><button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${label} 연결을 끊을까요?`)) await run(`un${id}`, async () => { await api("/api/me/links", { method: "DELETE", body: { provider: id } }); await reload(); }, "연결을 끊었어요."); })()}>끊기</button></span> : <a href={href} className={ghost}>연결하기</a>}</Row>
          ))}
        </div>
      </Box>
      <ConnectedApps />
      <Folds><Box title="마인크래프트 계정" sub="디스코드 역할로 OP 를 줄 때 · 채팅 연동에서 써요.">
        {mcErr && <p className="mb-3 text-sm text-bad">{mcErr}</p>}
        {u.social.minecraft ? <McLink u={u} reload={reload} /> :
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {/^[A-Za-z0-9_]{3,16}$/.test(mc) && <img loading="lazy" decoding="async" src={`https://mc-heads.net/avatar/${mc}/48`} alt="" className="h-12 w-12 rounded-xl" />}
          <input value={mc} onChange={(e) => setMc(e.target.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16))} placeholder="Steve" className={input + " max-w-xs font-mono"} />
          <button disabled={busy === "mc" || mc === (u.mcName ?? "") || (mc !== "" && mc.length < 3)} onClick={() => void run("mc", async () => { await api("/api/me", { method: "PATCH", body: { mcName: mc || null } }); await reload(); }, "저장했어요.")} className={primary}>저장</button>
        </div>}
      </Box></Folds>
    </div>
  );
}

const SCOPE: Record<string, string> = { "servers:read": "서버 보기", "servers:power": "전원", "servers:console": "콘솔 · 로그", "servers:backup": "백업", "servers:deploy": "배포", "domains:read": "도메인 보기", "domains:write": "DNS 바꾸기", "usage:read": "사용량", "mail:send": "메일 보내기" };

function Tokens() {
  const d = useApi<{ tokens: Tok[]; scopes: string[] }>("/api/me/tokens");
  const servers = useApi<Srv[]>("/api/servers");
  const { run } = useAction();
  const [f, setF] = useState({ name: "", scopes: ["servers:read"] as string[], serverId: "" });
  const [created, setCreated] = useState<string | null>(null), [win, setWin] = useState(false);
  const tokens = d.data?.tokens ?? [];
  return (
    <div id="tokens">
      <Box open title="API 토큰" actions={<button className={primary} onClick={() => { setCreated(null); setWin(true); }}>만들기</button>}>
        <Modal open={win} onClose={() => setWin(false)} title="API 토큰 만들기">
        <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="토큰 이름" className={input} />
          <Select value={f.serverId} onChange={(e) => setF({ ...f, serverId: e.target.value })} className="rounded-2xl py-3 text-base">
            <option value="">모든 서버</option>{servers.data?.filter((x) => x.owner).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <button disabled={!f.name.trim() || !f.scopes.length} className={primary} onClick={() => run("c", async () => { const r = await api<{ token: string }>("/api/me/tokens", { body: { name: f.name, scopes: f.scopes, serverId: f.serverId || undefined } }); setCreated(r.token); setF({ ...f, name: "" }); await d.reload(); })}>만들기</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {d.data?.scopes.map((sc) => {
            const on = f.scopes.includes(sc);
            return <button key={sc} onClick={() => setF({ ...f, scopes: on ? f.scopes.filter((x) => x !== sc) : [...f.scopes, sc] })} className={cx("rounded-full border px-3 py-1.5 text-sm transition", on ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{on ? "✓ " : ""}{SCOPE[sc] ?? sc}</button>;
          })}
        </div>
        {created && (
          <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
            <div className="flex items-center gap-3"><span className="min-w-0 flex-1 break-all font-mono">{created}</span><Copy text={created} /></div>
            <div className="mt-1 text-xs text-warn">지금만 보여요. 꼭 복사해 두세요.</div>
          </div>
        )}
        </Modal>
        {!tokens.length && <p className="py-8 text-center text-sm text-muted">아직 토큰이 없어요.</p>}
        {tokens.length > 0 && (
          <div className="divide-y divide-line border-t border-line">
            {tokens.map((t) => (
              <Row key={t.id} label={<div className="min-w-0"><div className="font-semibold">{t.name} <span className="font-mono text-xs text-muted">{t.prefix}…</span></div><div className="truncate text-xs text-muted">{t.scopes.map((s) => SCOPE[s] ?? s).join(" · ")}{t.serverId ? " · 서버 하나만" : ""} · {t.lastUsedAt ? `${dt(t.lastUsedAt)} 사용` : "아직 안 씀"}</div></div>}>
                <button className="text-sm text-muted hover:text-bad" onClick={async () => { if (await ask.confirm(`"${t.name}" 토큰을 지울까요?`)) void run("d", async () => { await api(`/api/me/tokens/${t.id}`, { method: "DELETE" }); await d.reload(); }); }}>지우기</button>
              </Row>
            ))}
          </div>
        )}
      </Box>
    </div>
  );
}
