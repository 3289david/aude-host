const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const EDGE = `polygon(0 0,100% 0,${Array.from({ length: 21 }, (_, i) => `${100 - i * 5}% ${i % 2 ? "100%" : "calc(100% - 12px)"}`).join(",")})`;

/** 마크 서버 첫 달 요금 영수증 */
export function Receipt({ ram, fit, krw }: { ram: string; fit: string; krw: number }) {
  return (
    <div className="reveal">
      <div className="h-4 rounded-full bg-accent/70" />
      <div className="mx-4 -mt-2 bg-[#fffdf6] px-6 pb-10 pt-8 text-[#22163f] sm:mx-6 sm:px-8" style={{ clipPath: EDGE }}>
        <p className="text-center text-lg font-extrabold">Audest 첫 달 요금</p>
        <div className="my-4 border-t-2 border-dashed border-[#22163f]/30" />
        <dl className="space-y-3">
          <div className="flex items-start justify-between gap-4"><dt className="break-keep">마크 서버 1개월<span className="block text-sm opacity-60">램 {ram} · {fit}</span></dt><dd className="shrink-0">{won(krw)}</dd></div>
          <div className="flex justify-between gap-4"><dt>서버 공격 차단</dt><dd>0원</dd></div>
          <div className="flex justify-between gap-4 font-bold text-[#6a45e8]"><dt>미리 가입 혜택</dt><dd>-{won(krw)}</dd></div>
        </dl>
        <div className="my-4 border-t-2 border-dashed border-[#22163f]/30" />
        <div className="flex items-center justify-between"><span className="text-lg font-extrabold">낼 돈</span><span className="text-6xl font-extrabold tracking-tight text-[#6a45e8] sm:text-7xl">0원</span></div>
      </div>
    </div>
  );
}
