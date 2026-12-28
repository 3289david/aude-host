/** 서버 화면에서 쓰는 움직이는 그림 (모두 CSS 라 가볍고, 움직임을 줄인 기기에서는 멈춘다) */
const COLORS = ["#8b6bff", "#22c55e", "#f59e0b", "#38bdf8", "#ec4899"];

/** 둥실둥실 떠 있는 그림. cubes: 작은 블록이 떠오른다, dim: 흐리게 */
export function FloatArt({ src, className = "", cubes, dim }: { src: string; className?: string; cubes?: boolean; dim?: boolean }) {
  return (
    <span className={`relative block shrink-0 ${className}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className={`art h-full w-full object-contain transition duration-700 ${dim ? "opacity-45 grayscale" : "bob"}`} />
      {cubes && [12, 34, 58, 80].map((x, i) => <i key={x} className="cube-rise" style={{ left: `${x}%`, bottom: "22%", animationDelay: `${i * 0.8}s`, background: COLORS[i] }} />)}
    </span>
  );
}

/** 블록이 하나씩 쌓이는 "하는 중" 표시 */
export function Blocks({ className = "" }: { className?: string }) {
  return <span className={`inline-flex items-end gap-1.5 ${className}`} aria-hidden>{["#7a5230", "#5b9a3c", "#8b6bff", "#c9a227"].map((c, i) => <i key={c} className="block-drop block" style={{ background: c, animationDelay: `${i * 0.18}s` }} />)}</span>;
}

/** 다 됐을 때 한 번 떨어지는 색종이 */
export function Confetti() {
  return <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} className="confetti" style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 5], animationDelay: `${(i % 9) * 0.12}s` }} />)}</span>;
}
