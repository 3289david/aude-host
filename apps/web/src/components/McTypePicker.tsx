"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { mcGroups, type McPick } from "@/lib/mcTypes";

type Egg = { id: string; name: string; category: string; variant: string | null };
const box = (on: boolean) => cx("rounded-3xl border text-left transition", on ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:-translate-y-0.5 hover:border-white/25");

/** 마인크래프트 서버 종류 고르기: 하고 싶은 것부터 고르고, 모드 서버일 때만 모드 종류를 더 묻는다 */
export function McTypePicker({ eggs, value, onPick }: { eggs: Egg[]; value: string; onPick: (id: string) => void }) {
  const g = mcGroups(eggs);
  const modOn = g.mods.some((x) => x.egg.id === value);
  const [more, setMore] = useState(() => g.rest.some((x) => x.egg.id === value));
  // 모드 서버를 누르면 아래에 생긴 고르기가 보이게 내려간다 (휴대폰에서는 화면 밖에 있다)
  const modRef = useRef<HTMLElement>(null), clicked = useRef(false);
  useEffect(() => { if (modOn && clicked.current) { clicked.current = false; modRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); } }, [modOn]);
  const Big = ({ img, title, program, sub, on, best, onClick }: { img: string; title: string; program: string; sub: string; on: boolean; best?: boolean; onClick: () => void }) => (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx("flex items-center gap-4 p-4 sm:gap-5 sm:p-5", box(on))}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/img/variant/${img}.webp`} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover sm:h-24 sm:w-24" />
      <span className="min-w-0 flex-1 break-keep">
        <span className="flex flex-wrap items-center gap-2"><span className="text-lg font-extrabold sm:text-xl">{title}</span>{best && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white">추천</span>}</span>
        <span className="mt-1 block text-sm text-white/75">{sub}</span>
        {!title.includes(program) && <span className="mt-1 block text-xs text-muted">{program}</span>}
      </span>
    </button>
  );
  const Small = ({ x }: { x: McPick<Egg> }) => (
    <button type="button" aria-pressed={x.egg.id === value} onClick={() => onPick(x.egg.id)} className={cx("break-keep px-5 py-4", box(x.egg.id === value))}>
      <span className="block font-bold">{x.title}</span>{x.sub && <span className="mt-0.5 block text-sm text-muted">{x.sub}</span>}
    </button>
  );
  const [plugin, ...others] = g.main[0]?.key === "paper" ? g.main : [undefined, ...g.main];
  const big = (x: McPick<Egg>) => <Big key={x.egg.id} img={x.key!} title={x.title} program={x.program} sub={x.sub} on={x.egg.id === value} best={x.key === "paper"} onClick={() => onPick(x.egg.id)} />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        {plugin && big(plugin)}
        {g.mods.length > 0 && <Big img={g.mods[0]!.key!} title="모드 서버" program={g.mods.map((x) => x.program).join(" · ")} sub="새로운 아이템, 몹, 기계를 모드로 더해요." on={modOn} onClick={() => { if (!modOn) { clicked.current = true; onPick(g.mods[0]!.egg.id); } }} />}
        {others.map((x) => x && big(x))}
      </div>
      {modOn && g.mods.length > 1 && (
        <section ref={modRef} className="tab-in-r rounded-3xl border border-line p-4 sm:p-5">
          <h3 className="font-bold">어떤 모드를 쓰나요?</h3>
          <p className="mt-0.5 text-sm text-muted">쓰려는 모드의 설명에 적힌 이름을 고르세요.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">{g.mods.map((x) => <Small key={x.egg.id} x={x} />)}</div>
        </section>
      )}
      {g.rest.length > 0 && (more
        ? <div className="grid gap-3 md:grid-cols-2">{g.rest.map((x) => <Small key={x.egg.id} x={x} />)}</div>
        : <button type="button" onClick={() => setMore(true)} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-muted transition hover:border-white/40 hover:text-white">다른 종류 보기</button>)}
    </div>
  );
}
