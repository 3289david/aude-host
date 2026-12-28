"use client";
import { Children, isValidElement, useCallback, useEffect, useRef, useState, type ReactNode, type ReactElement, type ChangeEvent, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { copyText } from "@/lib/copy";

export function cx(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(" "); }

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "subtle"; size?: "sm" | "md"; loading?: boolean };
export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...rest }: BtnProps) {
  const v = { primary: "bg-brand hover:bg-brand2 text-white", ghost: "border border-line hover:bg-panel2", danger: "bg-bad hover:opacity-90 text-white", subtle: "bg-panel2 hover:bg-line" }[variant];
  const s = size === "sm" ? "px-4 py-2 text-xs" : "px-5 py-2.5 text-sm";
  return <button className={cx("inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition hover:-translate-y-px disabled:opacity-50 disabled:cursor-not-allowed", v, s, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>{loading ? <span className="relative inline-flex items-center justify-center gap-1.5"><span className="invisible inline-flex items-center gap-1.5">{children}</span><span role="status" aria-label="처리 중" className="absolute h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /></span> : children}</button>;
}

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx("w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30", p.className)} />;
}
export function Textarea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx("w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 font-mono", p.className)} />;
}
type Opt = { value: string; label: ReactNode; text: string; disabled: boolean };
const textOf = (n: ReactNode): string => typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : "";
/** <option> 들을 꺼내기 (배열 · Fragment 안에 있어도) */
function optionsOf(children: ReactNode): Opt[] {
  const out: Opt[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>;
    if (el.type === "option") out.push({ value: String(el.props.value ?? textOf(el.props.children)), label: el.props.children, text: textOf(el.props.children), disabled: !!el.props.disabled });
    else if (el.props.children) out.push(...optionsOf(el.props.children));
  });
  return out;
}

/**
 * 글자를 치면서 고르는 칸: 브라우저 기본 자동완성(datalist) 대신 쓰는 직접 만든 제안 목록.
 * options: [값, 설명]. 칸에 친 글자로 값 · 설명을 걸러서 보여 준다.
 */
export function Combo({ value, onChange, options, placeholder, className, maxLength }: { value: string; onChange: (v: string) => void; options: [string, string][]; placeholder?: string; className?: string; maxLength?: number }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  const q = value.trim().toLowerCase();
  const shown = (q ? options.filter(([v, l]) => v.toLowerCase().includes(q) || l.toLowerCase().includes(q)) : options).slice(0, 50);
  const place = () => { const r = inp.current?.getBoundingClientRect(); if (r) setPos({ left: r.left, top: r.bottom + 6, width: Math.max(r.width, 220) }); };
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);
  const pick = (v: string) => { onChange(v); setOpen(false); };
  return (
    <>
      <input ref={inp} value={value} maxLength={maxLength} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={open} aria-autocomplete="list" className={className}
        onFocus={() => { place(); setOpen(true); setHi(0); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { onChange(e.target.value); place(); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (!open || !shown.length || e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(shown.length - 1, h + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          else if (e.key === "Enter" && shown[hi] && shown[hi]![0] !== value) { e.preventDefault(); pick(shown[hi]![0]); }
          else if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
        }} />
      {open && pos && shown.length > 0 && createPortal(
        <div role="listbox" style={{ left: pos.left, top: pos.top, width: pos.width }}
          className="sub-in fixed z-[60] max-h-64 origin-top overflow-y-auto rounded-2xl border border-white/15 bg-[#0f0d1a]/95 p-1.5 text-white shadow-[0_24px_60px_-12px_rgba(0,0,0,.8)] backdrop-blur-xl">
          {shown.map(([v, l], i) => (
            <button key={v} type="button" role="option" aria-selected={v === value} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => pick(v)}
              className={cx("flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition", i === hi ? "bg-white/[0.08] text-white" : "text-white/80")}>
              <span className="min-w-0 truncate font-mono">{v}</span>
              {l && <span className="shrink-0 text-xs text-muted">{l}</span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * 직접 만든 선택창. <select> 와 똑같이 쓴다: value · onChange(e => e.target.value) · <option> 자식.
 * 항목이 많으면 맨 위에 검색칸이 생긴다.
 */
export function Select({ value, onChange, children, disabled, className, placeholder, "aria-label": label }: SelectHTMLAttributes<HTMLSelectElement> & { placeholder?: string }) {
  const opts = optionsOf(children);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean; big: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cur = opts.find((o) => o.value === String(value ?? ""));
  const search = opts.length > 8;
  const shown = q ? opts.filter((o) => o.text.toLowerCase().includes(q.toLowerCase())) : opts;

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const up = window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom;
    setPos({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: Math.max(r.width, 200), up, big: !!btn.current?.closest(".easy-ui") });
  };
  const show = () => { if (disabled) return; place(); setQ(""); setHi(Math.max(0, opts.findIndex((o) => o === cur))); setOpen(true); };
  const pick = (o: Opt) => {
    if (o.disabled) return;
    setOpen(false);
    btn.current?.focus();
    if (o.value !== String(value ?? "")) onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } } as unknown as ChangeEvent<HTMLSelectElement>);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const move = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", move);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("scroll", move, true); window.removeEventListener("resize", move); };
  }, [open]);
  useEffect(() => { if (open) box.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" }); }, [hi, open]);

  const key = (e: React.KeyboardEvent) => {
    if (!open) { if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); show(); } return; }
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(shown.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const o = shown[hi]; if (o) pick(o); }
  };

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key} aria-label={label ? `${label}: ${cur?.text ?? "선택"}` : undefined} aria-haspopup="listbox" aria-expanded={open}
        className={cx("flex w-full items-center justify-between gap-2 rounded-xl border bg-white/[0.04] px-3.5 py-2.5 text-left text-sm outline-none transition disabled:cursor-not-allowed disabled:opacity-50", open ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-white/30 focus:border-accent focus:ring-2 focus:ring-accent/30", className)}>
        <span className={cx("min-w-0 truncate", !cur?.value && "text-white/40")}>{cur ? cur.label : placeholder ?? "선택"}</span>
        <svg viewBox="0 0 20 20" className={cx("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} fill="currentColor" aria-hidden><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" /></svg>
      </button>
      {open && pos && createPortal(
        <div ref={box} role="listbox" onKeyDown={key}
          style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          className={cx(pos.big && "easy-ui", "fixed z-[60] overflow-hidden rounded-2xl text-white border border-white/15 bg-[#0f0d1a]/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,.8)] backdrop-blur-xl", pos.up ? "origin-bottom" : "origin-top", "sub-in")}>
          {search && (
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder="검색"
              className="mb-1.5 w-full rounded-xl bg-white/[0.06] px-3 py-2 text-sm outline-none placeholder:text-white/30" />
          )}
          <div className={cx(pos.big ? "max-h-80" : "max-h-64", "overflow-y-auto [color-scheme:dark] [scrollbar-color:rgba(255,255,255,.2)_transparent] [scrollbar-width:thin]")}>
            {shown.length === 0 && <div className="px-3 py-3 text-sm text-muted">없어요</div>}
            {shown.map((o, i) => {
              const sel = o.value === String(value ?? "");
              return (
                <button key={o.value + i} type="button" data-i={i} role="option" aria-selected={sel} disabled={o.disabled}
                  onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
                  className={cx("flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition disabled:opacity-40", i === hi ? "bg-white/[0.08] text-white" : "text-white/80", sel && "font-semibold text-white")}>
                  <span className="min-w-0 truncate">{o.label}</span>
                  {sel && <span className="text-accent">✓</span>}
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-xs font-medium text-muted">{label}</span>{children}{hint && <span className="block text-xs text-muted">{hint}</span>}</label>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label || "켜고 끄기"} disabled={disabled} onClick={() => onChange(!checked)} className="flex items-center gap-3 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50">
      {/* 켜짐: 보라색 + 빛, 꺼짐: 회색 테두리 */}
      <span className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200", checked ? "bg-accent shadow-[0_0_16px_rgba(139,107,255,.6)]" : "bg-white/10 ring-1 ring-inset ring-white/20")}>
        <span className={cx("absolute left-1 top-1 h-5 w-5 rounded-full shadow transition-transform duration-200", checked ? "translate-x-5 bg-white" : "translate-x-0 bg-white/60")} />
      </span>
      {label && <span className={checked ? "text-white" : "text-muted"}>{label}</span>}
    </button>
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-white/[0.03] backdrop-blur-sm", className)}>
      {(title || actions) && <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5"><h3 className="min-w-0 font-semibold">{title}</h3><div className="flex flex-wrap gap-2">{actions}</div></header>}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "ok" | "warn" | "bad" | "muted" | "brand"; children: ReactNode }) {
  const c = { ok: "bg-ok/15 text-ok", warn: "bg-warn/15 text-warn", bad: "bg-bad/15 text-bad", muted: "bg-line text-muted", brand: "bg-brand/20 text-brand2" }[tone];
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", c)}>{children}</span>;
}

export function StatusBadge({ s }: { s: string }) {
  const tone = ({ running: "ok", ACTIVE: "ok", online: "ok", FULFILLED: "ok", APPROVED: "ok", SUCCESS: "ok", CONFIRMED: "ok", READY: "ok", APPLIED: "ok", starting: "warn", stopping: "warn", PENDING: "warn", PAID: "warn", PROVISIONING: "warn", QUEUED: "warn", RUNNING: "warn", DETECTED: "warn", REVIEW: "warn", OPEN: "warn", ANSWERED: "brand", offline: "bad", SUSPENDED: "bad", EXPIRED: "bad", FAILED: "bad", INSTALL_FAILED: "bad", REJECTED: "bad", CANCELLED: "muted", CLOSED: "muted" } as Record<string, "ok" | "warn" | "bad" | "brand" | "muted">)[s] ?? "muted";
  return <Badge tone={tone}>{STATUS_KO[s] ?? s}</Badge>;
}

/** 상태 코드 → 한국어 */
export const STATUS_KO: Record<string, string> = {
  running: "실행 중", starting: "켜는 중", stopping: "끄는 중", offline: "꺼짐", online: "온라인",
  ACTIVE: "준비됨", PROVISIONING: "만드는 중", SUSPENDED: "정지됨", EXPIRED: "만료됨", INSTALL_FAILED: "설치 실패", DELETED: "삭제됨",
  PENDING: "결제 대기", PAID: "결제 완료", FULFILLED: "완료", CANCELLED: "취소됨", FAILED: "실패",
  APPROVED: "승인", REJECTED: "거절", REVIEW: "검토 중", DETECTED: "입금 감지", AWAITING: "입금 대기", CONFIRMED: "확인됨",
  QUEUED: "대기 중", RUNNING: "진행 중", SUCCESS: "성공", ROLLED_BACK: "되돌림", READY: "준비됨", APPLIED: "적용됨",
  OPEN: "답변 대기", ANSWERED: "답변 완료", CLOSED: "종료", WAITING: "대기 중",
};

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">{children}</div>;
}

export function Table({ head, rows, empty = "아직 없어요." }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm max-sm:block">
      <thead className="max-sm:hidden"><tr className="border-b border-line text-left text-xs text-muted">{head.map((h, i) => <th key={i} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
      {/* 휴대폰: 줄마다 한 묶음으로 세워서 "이름: 값" 처럼 보여 준다 */}
      <tbody className="max-sm:block">{rows.map((r, i) => <tr key={i} className="border-b border-line/60 last:border-0 hover:bg-panel2/50 max-sm:block max-sm:space-y-1.5 max-sm:py-4">{r.map((c, j) => <td key={j} data-h={typeof head[j] === "string" ? head[j] : ""} className={cx("px-2 py-2 align-top max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-4 max-sm:break-all max-sm:py-0.5", j === 0 ? "max-sm:text-base max-sm:font-bold" : head[j] ? "max-sm:before:shrink-0 max-sm:before:text-xs max-sm:before:text-muted max-sm:before:content-[attr(data-h)]" : "max-sm:pt-2 max-sm:[&>*]:w-full")}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <nav className="no-bar flex max-w-full gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => <button key={t.id} type="button" aria-current={value === t.id ? "page" : undefined} onClick={() => onChange(t.id)} className={cx("shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition", value === t.id ? "border-brand text-white" : "border-transparent text-muted hover:text-white")}>{t.label}</button>)}
    </nav>
  );
}

/** 열린 창: Esc 로 닫히고, Tab 이 창 밖으로 나가지 않고, 닫으면 누르던 곳으로 돌아간다 */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose), down = useRef(false), back = useRef<Element | null>(null);
  // 창 안의 첫 칸이 초점을 가져가기 전에 누르던 곳을 기억한다
  if (!open) back.current = null; else if (!back.current && typeof document !== "undefined") back.current = document.activeElement;
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const from = back.current as HTMLElement | null, was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // 위에 확인 창이나 고르는 목록이 떠 있으면 그쪽이 먼저
      const dialogs = document.querySelectorAll("[role=dialog]"); if (e.defaultPrevented || document.querySelector("[role=alertdialog],[role=listbox]") || dialogs[dialogs.length - 1] !== box.current) return;
      if (e.key === "Escape") { close.current(); return; }
      if (e.key !== "Tab" || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent), a = document.activeElement;
      if (!f.length) return;
      if (e.shiftKey && (a === f[0] || a === box.current)) { e.preventDefault(); f[f.length - 1]!.focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0]!.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = was; from?.focus?.(); };
  }, [open]);
  if (!open || typeof document === "undefined") return null;
  // body 로 띄운다: 움직이는(transform) 부모 안에 있으면 fixed 가 화면이 아니라 부모 기준이 되어 버림
  // 글자를 끌어서 고르다가 창 밖에서 손을 떼도 닫히지 않게, 누르기 시작한 곳도 본다
  return createPortal(
    <div className="theme-dark easy-ui backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 text-white backdrop-blur-sm" onMouseDown={(e) => { down.current = e.target === e.currentTarget; }} onClick={(e) => { if (down.current && e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="modal-in flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-[0_30px_100px_-20px_rgba(139,107,255,.35)] outline-none">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-6 py-4"><h3 className="text-lg font-bold">{title}</h3><button type="button" onClick={onClose} aria-label="닫기" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-white"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
        <div className="no-bar overflow-y-auto p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ── 알림 토스트 ──
type Toast = { id: number; msg: string; tone: "ok" | "bad" };
let push: (t: Omit<Toast, "id">) => void = () => undefined;
export const toast = { ok: (msg: string) => push({ msg, tone: "ok" }), err: (e: unknown) => push({ msg: e instanceof Error ? e.message : String(e), tone: "bad" }) };
// ── 확인 · 입력 창 (브라우저 기본 창 대신) ──
type AskReq =
  | { kind: "confirm"; message: string; ok: string; danger: boolean; resolve: (v: boolean) => void }
  | { kind: "prompt"; message: string; placeholder: string; value: string; ok: string; resolve: (v: string | null) => void };
let askPush: (r: AskReq) => void = () => undefined;
/** await ask.confirm("지울까요?") · await ask.prompt("새 폴더 이름") */
export const ask = {
  confirm: (message: string, opts: { ok?: string; danger?: boolean } = {}) =>
    new Promise<boolean>((resolve) => askPush({ kind: "confirm", message, ok: opts.ok ?? "확인", danger: opts.danger ?? /지울|삭제|끊|끌|덮어|강제|재설치|제거|뺄|나갈/.test(message), resolve })),
  prompt: (message: string, value = "", opts: { placeholder?: string; ok?: string } = {}) =>
    new Promise<string | null>((resolve) => askPush({ kind: "prompt", message, value, placeholder: opts.placeholder ?? "", ok: opts.ok ?? "확인", resolve })),
};

function AskHost() {
  const [q, setQ] = useState<AskReq[]>([]);
  const [text, setText] = useState("");
  useEffect(() => { askPush = (r) => { setQ((l) => [...l, r]); if (r.kind === "prompt") setText(r.value); }; }, []);
  const cur = q[0];
  useEffect(() => {
    if (!cur) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!cur || typeof document === "undefined") return null;
  function done(ok: boolean) {
    if (!cur) return;
    if (cur.kind === "confirm") cur.resolve(ok);
    else cur.resolve(ok ? text.trim() : null); // 빈칸으로 확인 = "", 취소 = null
    setQ((l) => l.slice(1));
    const next = q[1];
    if (next?.kind === "prompt") setText(next.value);
  }
  return createPortal(
    <div className="theme-dark fixed inset-0 z-[70] grid place-items-center bg-black/70 p-4 text-white backdrop-blur-sm" onClick={() => done(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={cur.message} className="w-full max-w-sm rounded-3xl border border-line bg-panel p-6 shadow-[0_30px_100px_-20px_rgba(139,107,255,.35)]" onClick={(e) => e.stopPropagation()}>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{cur.message}</p>
        {cur.kind === "prompt" && (
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={cur.placeholder}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) done(true); }}
            className="mt-4 w-full rounded-2xl border border-line bg-white/[0.04] px-4 py-3 outline-none focus:border-accent" />
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={() => done(false)} className="rounded-full px-4 py-2.5 text-sm text-muted transition hover:text-white">취소</button>
          <button autoFocus={cur.kind === "confirm"} onClick={() => done(true)} className={cx("rounded-full px-5 py-2.5 text-sm font-bold transition hover:-translate-y-px", cur.kind === "confirm" && cur.danger ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{cur.ok}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Toaster() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    push = (t) => {
      const id = Date.now() + Math.random();
      setList((l) => [...l.filter((x) => x.msg !== t.msg), { ...t, id }].slice(-4));
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 4500);
    };
  }, []);
  const close = (id: number) => setList((l) => l.filter((x) => x.id !== id));
  return (
    <>
    <AskHost />
    <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[min(380px,calc(100vw-2.5rem))] flex-col gap-2.5">
      {list.map((t) => (
        <div key={t.id} role={t.tone === "bad" ? "alert" : "status"}
          className="toast-in pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-2xl border border-white/10 bg-[#11131c]/90 p-4 pr-10 text-sm text-white shadow-[0_20px_60px_-15px_rgba(0,0,0,.7)] backdrop-blur-xl">
          <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black", t.tone === "ok" ? "bg-ok/20 text-ok" : "bg-bad/20 text-bad")}>{t.tone === "ok" ? "✓" : "!"}</span>
          <span className="pt-1 leading-snug">{t.msg}</span>
          <button onClick={() => close(t.id)} aria-label="닫기" className="absolute right-3 top-3 text-white/40 transition hover:text-white">✕</button>
          <span className={cx("toast-bar absolute inset-x-0 bottom-0 h-0.5 origin-left", t.tone === "ok" ? "bg-ok" : "bg-bad")} />
        </div>
      ))}
    </div>
    </>
  );
}

/** GET 데이터 로더 */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false), turn = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const me = ++turn.current, mine = () => me === turn.current; // 늦게 온 예전 답은 버린다
    setLoading(true);
    try { const d = await api<T>(path); if (mine()) { setData(d); setError(null); } } catch (e) { if (mine()) setError(e instanceof Error ? e.message : String(e)); } finally { if (mine()) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { void reload(); const f = () => void reload(); window.addEventListener("aude:refresh", f); return () => window.removeEventListener("aude:refresh", f); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** 버튼 액션 래퍼: 로딩 + 토스트 */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> => {
    setBusy(key);
    try { const r = await fn(); if (okMsg) toast.ok(okMsg); return r; } catch (e) { toast.err(e); return undefined; } finally { setBusy(null); }
  }, []);
  return { busy, run };
}

export function Loading({ error }: { error?: string | null }) {
  if (error) return <div role="alert" className="pop-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm text-bad">{error}<button type="button" onClick={() => window.location.reload()} className="font-semibold underline underline-offset-4">다시 불러오기</button></div>;
  // 빛이 지나가는 빈 칸 (글자는 화면 읽기 프로그램용)
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-2">
      <span className="sr-only">불러오는 중이에요</span>
      <div className="skeleton h-8 w-1/3" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}</div>
    </div>
  );
}

export function Meter({ label, value, max, unit }: { label: string; value: number; max: number; unit: (n: number) => string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-xs"><span className="text-muted">{label}</span><span>{unit(value)} / {unit(max)}</span></div>
      <div role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-line"><div className={cx("h-2 rounded-full transition-[width] duration-700 ease-out", pct > 90 ? "bg-bad" : pct > 70 ? "bg-warn" : "bg-brand")} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export function Sparkline({ points, max, height = 60, color = "var(--color-brand)" }: { points: number[]; max?: number; height?: number; color?: string }) {
  if (points.length < 2) return <div className="text-xs text-muted" style={{ height }}>기록이 부족해요.</div>;
  const m = max ?? Math.max(...points, 1);
  const w = 400;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${(i / (points.length - 1)) * w},${height - (p / m) * (height - 4) - 2}`).join(" ");
  return <svg viewBox={`0 0 ${w} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none"><path d={`${d} L${w},${height} L0,${height} Z`} fill={color} opacity="0.12" /><path d={d} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

export function Copy({ text }: { text: string }) {
  return <button type="button" className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-brand2 transition hover:bg-white/10" onClick={async () => { if (await copyText(text)) toast.ok("복사했어요."); else toast.err("복사하지 못했어요. 글자를 길게 눌러 복사해 주세요."); }}>복사</button>;
}
