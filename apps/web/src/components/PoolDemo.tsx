/** 사양 나눠 쓰기 그림: 8GB 하나를 서버 여러 개로 (움직임 없이 한눈에) */
const PARTS = [
  { name: "마인크래프트", gb: 4, color: "#ff6a1a" },
  { name: "디스코드 봇", gb: 2, color: "#5865F2" },
  { name: "웹사이트", gb: 2, color: "#1f9d5c" },
];

export function PoolDemo() {
  return (
    <div className="rounded-3xl border border-line bg-panel p-6 md:p-8">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-muted">내 사양</span>
        <span className="text-3xl font-extrabold">8 GB</span>
      </div>
      <div className="mt-4 flex h-20 gap-1.5 rounded-2xl bg-panel2 p-1.5">
        {PARTS.map((p) => (
          <div key={p.name} className="flex flex-col items-center justify-center overflow-hidden rounded-xl text-white" style={{ width: `${(p.gb / 8) * 100}%`, background: p.color }}>
            <b className="text-base">{p.gb}GB</b>
            <span className="truncate px-1 text-xs opacity-90">{p.name}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-sm text-muted">하나 사서 서버 3개로 나눠 쓰기</p>
    </div>
  );
}
