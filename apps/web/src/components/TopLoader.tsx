"use client";
import { useEffect, useRef, useState } from "react";

/** 다른 곳에서 직접 시작할 때 (router.push 전에 부르면 된다) */
export function startLoading() { window.dispatchEvent(new Event("aude:loading")); }

/**
 * 페이지를 옮길 때 맨 위에 뜨는 보라색 진행 막대.
 * 시작: 링크 클릭 · 뒤로/앞으로 · startLoading(). 끝: 주소가 바뀌면 (Next 가 history.pushState/replaceState 를 부른 때).
 */
export function TopLoader() {
  const [p, setP] = useState(0); // 0 = 숨김, 0~100
  const [fade, setFade] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);

  useEffect(() => {
    const clear = () => { if (timer.current) clearInterval(timer.current); if (safety.current) clearTimeout(safety.current); timer.current = safety.current = null; };
    const done = () => {
      if (!running.current) return;
      running.current = false;
      clear();
      setP(100);
      setTimeout(() => setFade(true), 180);
      setTimeout(() => { setP(0); setFade(false); }, 520);
    };
    const start = () => {
      if (running.current) return;
      running.current = true;
      clear();
      setFade(false);
      setP(8);
      // 처음엔 빠르게, 끝(90%)에 가까울수록 천천히
      timer.current = setInterval(() => setP((v) => (v >= 90 ? v : v + (90 - v) * 0.08)), 120);
      safety.current = setTimeout(done, 15_000); // 무슨 일이 있어도 15초면 닫는다
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (!/^https?:$/.test(to.protocol)) return; // mailto:, sms: 등
      // 같은 페이지 안의 #이동은 로딩이 아니다
      if (to.origin === location.origin && to.pathname === location.pathname && to.search === location.search) return;
      start();
    };

    // Next 가 주소를 바꾸는 순간 = 새 화면이 그려진 때
    const push = history.pushState, replace = history.replaceState;
    history.pushState = function (...args) { const r = push.apply(this, args); queueMicrotask(done); return r; };
    history.replaceState = function (...args) {
      const r = replace.apply(this, args);
      // 같은 주소로 상태만 바꾸는 경우(스크롤 저장 등)는 무시
      if (running.current) queueMicrotask(done);
      return r;
    };
    const onPop = () => { start(); setTimeout(done, 400); };
    const onCustom = () => start();
    // 다른 사이트(audest.kr ↔ dash)로 넘어갈 때 페이지가 다시 보이면(bfcache) 닫는다
    const onShow = () => done();

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("aude:loading", onCustom);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("aude:loading", onCustom);
      window.removeEventListener("pageshow", onShow);
      history.pushState = push; history.replaceState = replace;
      clear();
    };
  }, []);

  if (p === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]" style={{ opacity: fade ? 0 : 1, transition: "opacity .3s" }}>
      <div className="h-full rounded-r-full bg-gradient-to-r from-[#8b6bff] via-[#b49cff] to-[#d9ccff] shadow-[0_0_12px_rgba(139,107,255,.9),0_0_4px_rgba(180,156,255,.9)]"
        style={{ width: `${p}%`, transition: p === 100 ? "width .18s ease-out" : "width .12s linear" }} />
    </div>
  );
}

/** router.push 대신: 막대를 먼저 띄우고 옮긴다 */
export function navTo(router: { push: (href: string, opts?: { scroll?: boolean }) => void }, href: string, opts?: { scroll?: boolean }) {
  startLoading();
  router.push(href, opts);
}
