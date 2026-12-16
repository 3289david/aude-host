"use client";
import { useEffect, useRef, useState } from "react";

/** 화면에 보일 때마다 0 에서 목표 숫자까지 올라가는 숫자 */
export function CountUp({ to, suffix = "", duration = 1400 }: { to: number; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(to); return; }
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); // 끝에서 천천히
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const reset = () => { cancelAnimationFrame(raf); setN(0); };
    // 랜딩의 따로따로 페이지 안이면: 그 페이지가 지금 페이지가 될 때마다 다시 센다
    const page = el.closest(".fp-page");
    if (page) {
      let on = page.classList.contains("is-current");
      if (on) run(); else reset();
      const mo = new MutationObserver(() => {
        const now = page.classList.contains("is-current");
        if (now && !on) setTimeout(run, 350); // 넘어가는 연출이 끝날 즈음 시작
        if (!now && on) reset();
        on = now;
      });
      mo.observe(page, { attributes: true, attributeFilter: ["class"] });
      return () => { mo.disconnect(); cancelAnimationFrame(raf); };
    }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) run(); else reset(); }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, duration]);
  return <span ref={ref} className="tabular-nums"><span className="sr-only">{to.toLocaleString()}{suffix}</span><span aria-hidden="true">{n.toLocaleString()}{suffix}</span></span>;
}
