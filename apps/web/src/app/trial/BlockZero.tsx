"use client";
import { useEffect, useRef } from "react";

/** "0원" 글자를 칸으로 나눈 모양 */
const GLYPH = [
  "...........................#######.......#####.",
  ".......######............############....#####.",
  ".....##########.........##############...#####.",
  "...#############.......###############...#####.",
  "...##############......#####.....#####...#####.",
  "..######...######......#####.....#####...#####.",
  ".######.....######.....###############...#####.",
  ".#####.......#####......##############...#####.",
  ".#####.......#####.......############....#####.",
  ".#####.......######........########......#####.",
  "######........#####......................#####.",
  "#####.........#####..###################.#####.",
  "#####.........#####..###################.#####.",
  "#####.........#####..###################.#####.",
  "#####.........#####..#################...#####.",
  "#####.........#####.........#####........#####.",
  "######........#####.........#####..###########.",
  ".#####.......######.........#####..###########.",
  ".#####.......#####.....##########..###########.",
  ".#####.......#####.....######......###########.",
  ".######.....######.....######..................",
  "..######...######......######..................",
  "...##############......########################",
  "...#############.......########################",
  ".....##########........########################",
  ".......######..........########################",
];
const COLS = GLYPH[0]!.length, ROWS = GLYPH.length, FALL = 420, SPREAD = 1500;
const on = (x: number, y: number) => GLYPH[y]?.[x] === "#";
const rnd = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
const shade = ([r, g, b]: number[], f: number) => `rgb(${[r!, g!, b!].map((v) => Math.min(255, v * f) | 0).join(",")})`;

/** 첫 화면 배경: 네모난 달이 뜬 밤, 잔디 위에 블록이 떨어져 "0원"이 쌓인다. 움직임을 줄인 기기에서는 다 쌓인 모습만 */
export function BlockZero({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current, c = el?.getContext("2d"); if (!el || !c) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, t0 = 0, W = 0, H = 0;
    // 움직이지 않는 밤하늘과 땅은 한 번만 그려 둔다
    const back = document.createElement("canvas"), b = back.getContext("2d")!;
    const size = () => {
      // 위쪽 제목과 버튼(약 250px)을 가리지 않는 크기
      const ground = Math.round(H * 0.86), room = ground - 250 - innerHeight * 0.07;
      const q = Math.max(4, Math.floor(Math.min((W * 0.86) / (COLS + 1), room / (ROWS + 1))));
      return { q, e: q * 0.55, ground };
    };
    const scene = (dpr: number) => {
      back.width = el.width; back.height = el.height; b.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { q, e, ground } = size(), night = b.createLinearGradient(0, 0, 0, ground);
      night.addColorStop(0, "#05060a"); night.addColorStop(0.45, "#10123a"); night.addColorStop(1, "#33277f");
      b.fillStyle = night; b.fillRect(0, 0, W, H);
      for (let i = 0; i < (W * H) / 9000; i++) { b.fillStyle = `rgba(255,255,255,${0.15 + rnd(i, 3) * 0.55})`; const z = rnd(i, 4) < 0.15 ? 3 : 1.5; b.fillRect(rnd(i, 1) * W, rnd(i, 2) * ground * 0.85, z, z); }
      const m = Math.min(W, H) * (W < 640 ? 0.1 : 0.12), n = 9, u = m / n, mx = W * (W < 640 ? 0.84 : 0.88), my = H * (W < 640 ? 0.4 : 0.22);
      for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) if ((i + 0.5) ** 2 + (j + 0.5) ** 2 < n * n) { b.fillStyle = shade([255, 228, 156], 0.93 + rnd(i, j) * 0.1); b.fillRect(mx + i * u, my + j * u, u + 0.6, u + 0.6); }
      for (const [col, base, amp, k] of [["#241d68", 0.2, 0.08, 0], ["#1a1550", 0.1, 0.06, 2]] as const) {
        const w = Math.max(14, q * 3); b.fillStyle = col;
        for (let x = 0; x < W; x += w) { const h = Math.round(((base + amp * Math.sin((x / W) * 9 + k)) * H) / w) * w; b.fillRect(x, ground - h, w + 1, h); }
      }
      const g = q * 1.7;
      for (let x = 0; x < W; x += g) for (let y = ground, i = 0; y < H; y += g, i++) { b.fillStyle = shade(i ? [72, 49, 33] : [88, 158, 56], (0.9 + rnd(x, y) * 0.16) * (i ? Math.max(0.35, 1 - i * 0.14) : 1)); b.fillRect(x, y, g + 0.6, g + 0.6); }
      b.fillStyle = "#74bd50"; b.fillRect(0, ground - e, W, e + 0.6);
    };
    const draw = (now: number) => {
      if (!t0) t0 = now;
      const t = still ? 1e9 : now - t0, { q, e, ground } = size(), x0 = (W - COLS * q - e) / 2, y0 = ground - ROWS * q;
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(back, 0, 0);
      const dpr = el.width / W; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let y = ROWS - 1; y >= 0; y--) for (let x = 0; x < COLS; x++) {
        if (!on(x, y)) continue;
        const p = (t - ((ROWS - 1 - y) / ROWS) * SPREAD - rnd(x, y) * 260) / FALL; if (p <= 0) continue;
        const X = x0 + x * q, Y = y0 + y * q - (p < 1 ? (1 - p * p) * H * 0.55 : 0), f = 0.93 + rnd(x, y) * 0.14, col = [139, 107, 255];
        c.fillStyle = shade(col, f); c.fillRect(X, Y, q + 0.5, q + 0.5);
        if (p < 1 || !on(x, y - 1)) { c.fillStyle = shade(col, f * 1.35); c.beginPath(); c.moveTo(X, Y); c.lineTo(X + e, Y - e); c.lineTo(X + q + e, Y - e); c.lineTo(X + q, Y); c.fill(); }
        if (p < 1 || !on(x + 1, y)) { c.fillStyle = shade(col, f * 0.6); c.beginPath(); c.moveTo(X + q, Y); c.lineTo(X + q + e, Y - e); c.lineTo(X + q + e, Y + q - e); c.lineTo(X + q, Y + q); c.fill(); }
      }
      if (t < SPREAD + FALL + 300) raf = requestAnimationFrame(draw);
    };
    const fit = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); if (!r.width || !r.height) return;
      W = r.width; H = r.height; el.width = Math.round(W * dpr); el.height = Math.round(H * dpr);
      scene(dpr); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw);
    };
    const ob = new ResizeObserver(fit); ob.observe(el);
    return () => { ob.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full ${className}`} />;
}
