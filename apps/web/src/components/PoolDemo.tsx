/** 사양 나눠 쓰기 그림: 8GB 하나를 서버 여러 개로 (움직임 없이 한눈에) */
const PARTS = [
  { name: "마인크래프트", gb: 4, color: "#ff6a1a" },
  { name: "디스코드 봇", gb: 2, color: "#5865F2" },
  { name: "웹사이트", gb: 2, color: "#1f9d5c" },
];

export function PoolDemo() {
  return (
    <div className="rounded-3xl border border-line bg-panel p-5 md:p-8">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-muted">내 사양</span>
        <span className="text-3xl font-extrabold">8 GB</span>
      </div>
      <div className="mt-4 flex h-16 gap-1.5 rounded-2xl bg-panel2 p-1.5 md:h-20">
        {PARTS.map((p) => (
          <div key={p.name} className="flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl text-white" style={{ width: `${(p.gb / 8) * 100}%`, background: p.color }}>
            <b className="text-base">{p.gb}GB</b>
            {/* 좁은 화면에선 이름을 아래 범례로 */}
            <span className="hidden max-w-full truncate px-1 text-xs opacity-90 md:block">{p.name}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted md:hidden">
        {PARTS.map((p) => <span key={p.name} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.name}</span>)}
      </div>
      <p className="mt-4 text-center text-sm text-muted">하나 사서 서버 3개로 나눠 쓰기</p>
    </div>
  );
}
