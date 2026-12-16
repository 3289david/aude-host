"use client";
import { useEffect, useRef } from "react";

/**
 * 화면 전체 3D 별 배경 + 스크롤 워프.
 * - 스크롤 속도만큼 부드럽게 가속하고, 멈추면 미끄러지듯 감속한다.
 * - 빛줄기는 꼬리가 옅고 머리가 밝은 그라데이션, 가까운 별은 머리는 푸르고 꼬리는 붉게(색수차).
 * - 워프 중에는 가장자리가 어두워지는 터널감, 가운데 빛, 화면이 살짝 당겨지는 느낌(--warp 변수)을 더한다.
 */
export function Stars() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    type Star = { x: number; y: number; z: number; pz: number; c: string; tw: number };
    const COLORS = ["255,255,255", "255,255,255", "220,232,255", "200,220,255", "255,232,214"];
    const IDLE = 0.0012, MAX_WARP = 0.026;
    let stars: Star[] = [];
    let w = 0, h = 0, cx = 0, cy = 0, f = 0, raf = 0, t = 0, lastK = -1;
    let lastY = window.scrollY, warp = 0, target = 0;

    const spawn = (s: Star, far = true) => {
      s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1;
      s.z = far ? 0.8 + Math.random() * 0.2 : 0.05 + Math.random() * 0.95; s.pz = s.z;
      s.c = COLORS[(Math.random() * COLORS.length) | 0]!; s.tw = Math.random() * Math.PI * 2;
    };
    const resize = () => {
      if (w === cv.clientWidth && Math.abs(h - cv.clientHeight) < 160 && stars.length) return; // 휴대폰 주소창이 숨거나 나올 때
      w = cv.clientWidth; h = cv.clientHeight; cx = w / 2; cy = h * 0.45; f = Math.max(w, h) * 0.5;
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(900, Math.round((w * h) / 1900));
      stars = Array.from({ length: n }, () => { const s = { x: 0, y: 0, z: 1, pz: 1, c: "", tw: 0 }; spawn(s, false); return s; });
    };
    const onScroll = () => {
      const y = window.scrollY;
      target = Math.min(MAX_WARP, target + Math.abs(y - lastY) * 0.000035);
      lastY = y;
    };

    const frame = () => {
      t += 1 / 60;
      target *= 0.95;                                   // 스크롤을 멈추면 천천히 감속
      const ease = target > warp ? 0.06 : 0.04;         // 가속도 감속도 부드럽게
      warp += (target - warp) * ease;
      const speed = IDLE + warp;
      const k = Math.min(1, warp / MAX_WARP);
      if (target > MAX_WARP) target = Math.max(MAX_WARP, target * 0.97); // 순간 워프는 빨리 가라앉음           // 0~1 워프 강도

      ctx.fillStyle = `rgba(5,6,10,${0.9 - k * 0.25})`; // 워프가 강할수록 잔상이 길게
      ctx.fillRect(0, 0, w, h);

      for (const s of stars) {
        s.pz = s.z;
        s.z -= speed;
        if (s.z <= 0.03) { spawn(s); continue; }
        const sx = cx + (s.x / s.z) * f, sy = cy + (s.y / s.z) * f;
        if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) { spawn(s); continue; }
        const depth = 1 - s.z;
        const twinkle = k < 0.1 ? 0.75 + 0.25 * Math.sin(t * 2 + s.tw) : 1;
        const a = Math.min(1, (0.12 + depth * 1.05) * twinkle);
        const size = 0.3 + depth * 1.5;
        const px = cx + (s.x / s.pz) * f, py = cy + (s.y / s.pz) * f;
        const tail = 1 + k * 2.2;
        const tx = sx - (sx - px) * tail, ty = sy - (sy - py) * tail;
        const len = Math.hypot(sx - tx, sy - ty);
        if (len > 3) {
          const g = ctx.createLinearGradient(tx, ty, sx, sy);
          if (depth > 0.55 && k > 0.25) { // 가까운 별: 꼬리 붉게, 머리 푸르게
            g.addColorStop(0, "rgba(255,120,90,0)"); g.addColorStop(0.6, `rgba(255,170,150,${a * 0.35})`); g.addColorStop(1, `rgba(200,225,255,${a})`);
          } else {
            g.addColorStop(0, `rgba(${s.c},0)`); g.addColorStop(1, `rgba(${s.c},${a})`);
          }
          ctx.strokeStyle = g; ctx.lineWidth = size; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(sx, sy); ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(${s.c},${a})`;
          ctx.beginPath(); ctx.arc(sx, sy, size * 0.55, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (k > 0.05) {
        // 가운데에서 새어 나오는 빛
        const R = Math.max(w, h);
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.35);
        glow.addColorStop(0, `rgba(170,205,255,${0.09 * k})`); glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
        // 가장자리가 어두워지는 터널감
        const vig = ctx.createRadialGradient(cx, cy, R * 0.25, cx, cy, R * 0.75);
        vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, `rgba(0,0,0,${0.35 * k})`);
        ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
      }
      // 화면 콘텐츠도 아주 살짝 당겨지게 (CSS 에서 --warp 사용)
      if (Math.abs(k - lastK) > 0.01) { root.style.setProperty("--warp", k.toFixed(3)); root.classList.toggle("warping", k > 0.03); lastK = k; }
      raf = requestAnimationFrame(frame);
    };

    resize();
    ctx.fillStyle = "#05060a"; ctx.fillRect(0, 0, w, h);
    if (reduce) {
      for (const s of stars) { const sx = cx + (s.x / s.z) * f, sy = cy + (s.y / s.z) * f; ctx.fillStyle = `rgba(${s.c},${0.2 + (1 - s.z)})`; ctx.fillRect(sx, sy, 1, 1); }
    } else raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    const onBurst = () => { target = MAX_WARP * 1.6; };
    window.addEventListener("warp-burst", onBurst);
    return () => { window.removeEventListener("warp-burst", onBurst); cancelAnimationFrame(raf); root.style.removeProperty("--warp"); root.classList.remove("warping"); window.removeEventListener("resize", resize); window.removeEventListener("scroll", onScroll); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0 h-full w-full" aria-hidden="true" />;
}
