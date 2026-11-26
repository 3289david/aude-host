import type { ReactNode } from "react";

export type Hero = { title: ReactNode; accent?: ReactNode; sub?: ReactNode; actions?: ReactNode; size?: "lg" | "md" };

/** 모든 페이지 위쪽의 랜딩 스타일 머리말: 보라빛 배경 + 큰 그라데이션 제목 */
export function PageHero({ title, accent, sub, actions, size = "md" }: Hero) {
  return (
    <section className="relative overflow-hidden border-b border-line">
      <div className="absolute inset-0 bg-[radial-gradient(55%_70%_at_50%_0%,rgba(139,107,255,.22),transparent)]" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" />
      <div className={`fade-up relative mx-auto max-w-5xl px-5 text-center ${size === "lg" ? "py-20 md:py-28" : "py-14 md:py-20"}`}>
        <h1 className={`font-extrabold tracking-tight ${size === "lg" ? "fp-h" : "text-[clamp(2.2rem,5.2vw,4.4rem)] leading-[1.08]"}`}>
          <span className="text-grad">{title}</span>
          {accent && <><br /><span className="text-grad-accent">{accent}</span></>}
        </h1>
        {sub && <p className="mx-auto mt-5 max-w-2xl text-base text-muted md:text-lg">{sub}</p>}
        {actions && <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
      </div>
    </section>
  );
}
