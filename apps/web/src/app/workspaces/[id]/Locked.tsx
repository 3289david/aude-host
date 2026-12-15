/** 기업 고객만 쓰는 기능의 안내 */
export function Locked({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-3xl border border-accent/40 bg-accent/10 p-6">
      <div className="text-xs font-bold text-[#c4b5fd]">기업 기능</div>
      <h2 className="mt-1 text-lg font-bold">{title}</h2>
      <p className="mt-1 text-sm text-white/75">{text}</p>
      <a href="/about/business#contact" target="_blank" rel="noopener" className="mt-4 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">도입 문의하기</a>
    </section>
  );
}
