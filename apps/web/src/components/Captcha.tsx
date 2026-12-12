"use client";
import type {} from "altcha/types/react"; // <altcha-widget> 타입
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

/** 폼에서 보내기 직전에 부른다: 사람 확인 풀이(문자열). 아직 계산 중이면 끝날 때까지 기다린다 */
export type CaptchaHandle = { token: () => Promise<string | undefined> };

type Widget = HTMLElement & {
  verify: () => Promise<{ payload: string } | null>;
  reset: () => void;
  configure: (c: Record<string, unknown>) => Promise<void>;
};

/** 우리 말투로 바꾼 한국어 문구 */
const KO = {
  label: "사람인지 확인할게요",
  verifying: "확인하는 중이에요…",
  verified: "확인됐어요",
  error: "확인하지 못했어요. 다시 눌러 주세요.",
  expired: "확인 시간이 지났어요. 다시 눌러 주세요.",
  verificationRequired: "사람인지 먼저 확인해 주세요.",
  waitAlert: "확인하는 중이에요. 잠시만 기다려 주세요.",
  loading: "불러오는 중이에요…",
  verify: "확인",
};

/**
 * Altcha 캡챠. 그림 고르기 없이 브라우저가 잠깐 계산해서 확인한다 (화면을 열면 바로 시작).
 * 풀이는 한 번만 쓸 수 있어서, 보낼 때마다 새로 받는다.
 */
export const Captcha = forwardRef<CaptchaHandle>(function Captcha(_, ref) {
  const el = useRef<Widget | null>(null);
  const ready = useRef<string | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    (async () => {
      await import("altcha");
      await import("altcha/i18n/ko");
      const g = globalThis as unknown as { $altcha?: { i18n?: { get?: () => Record<string, Record<string, string>>; set: (k: string, v: Record<string, string>) => void } } };
      const cur = g.$altcha?.i18n?.get?.()?.ko ?? {};
      g.$altcha?.i18n?.set("ko", { ...cur, ...KO });
      if (!alive || !el.current) return;
      await el.current.configure({ hideLogo: true, hideFooter: true });
      // 화면을 열자마자 계산을 시작한다 (auto=onload 가 빠지는 경우가 있어서 직접)
      const st = (el.current as unknown as { getState?: () => string }).getState?.();
      if (st !== "verified" && st !== "verifying") void el.current.verify().catch(() => undefined);
    })().catch(() => undefined);
    const w = el.current;
    // 위젯 안의 체크박스가 required 라서, 확인이 끝나기 전에 엔터를 누르면 브라우저 기본 경고창이 떠서 보내기가 막혔다.
    // 보낼 때 token() 이 확인을 마저 끝내니 required 는 늘 뗀다 (위젯이 다시 그려도)
    const unrequire = () => w?.querySelectorAll("input[required]").forEach((i) => i.removeAttribute("required"));
    const mo = w ? new MutationObserver(unrequire) : null;
    if (w && mo) { unrequire(); mo.observe(w, { subtree: true, childList: true, attributes: true, attributeFilter: ["required"] }); }
    const onState = (e: Event) => {
      const d = (e as CustomEvent<{ state: string; payload?: string }>).detail;
      if (d?.state === "verified" && d.payload) ready.current = d.payload;
    };
    w?.addEventListener("statechange", onState);
    return () => { alive = false; mo?.disconnect(); w?.removeEventListener("statechange", onState); };
  }, []);

  useImperativeHandle(ref, () => ({
    async token() {
      const w = el.current;
      if (!w) return undefined;
      let p = ready.current;
      ready.current = undefined;
      if (!p) p = (await w.verify().catch(() => null))?.payload;
      // 다음 번 보내기(2단계 인증 등)를 위해 새 풀이를 미리 계산해 둔다
      setTimeout(() => { w.reset(); void w.verify().catch(() => undefined); }, 0);
      return p;
    },
  }), []);

  // altcha-widget 은 기본이 인라인이라 폼의 간격(space-y)이 먹지 않는다: 블록으로 감싼다
  return (
    <div className="block w-full">
    <altcha-widget
      ref={el as React.Ref<HTMLElement>}
      challenge="/api/altcha"
      auto="onload"
      language="ko"
      name="altcha"
      suppressHydrationWarning
      style={{
        "--altcha-max-width": "100%",
        "--altcha-border-radius": "12px",
        "--altcha-border-color": "rgba(255,255,255,0.10)",
        "--altcha-color-base": "rgba(255,255,255,0.03)",
        "--altcha-color-base-content": "#e5e7eb",
        "--altcha-color-primary": "#8b6cff",
        "--altcha-color-primary-content": "#ffffff",
        "--altcha-color-success": "#22c55e",
        "--altcha-color-error": "#ef4444",
        "--altcha-color-neutral": "#9ca3af",
        display: "block",
      } as React.CSSProperties}
    />
    </div>
  );
});
