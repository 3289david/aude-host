"use client";
import { useState } from "react";
import { cx } from "@/components/ui";
import { Item } from "./Item";

const SIZES = [["square", "정사각", "1080x1080"], ["wide", "가로", "1200x630"], ["story", "스토리 · 쇼츠", "1080x1920"], ["discord", "디스코드", "960x540"]] as const;
const full = (t: string) => SIZES.map(([id, name, px]) => [name, `${t}-${id}-${px}`] as const);
const THEMES = [
  ["대화", full("chat")], ["영수증", full("receipt")], ["밤하늘", full("night")], ["비교", full("compare")], ["블록", full("block")], ["AI", full("ai")],
  ["봇 · 공격 차단", [["디스코드 봇", "bot-discord-960x540"], ["공격 차단", "protection-square-1080x1080"]] as const],
] as const;

/** 광고 이미지: 테마를 고르면 그 테마의 크기별 그림만 보인다 (marketing/promo-kit/pack.py 가 만든 파일) */
export function Ads() {
  const [n, setN] = useState(0), [theme, list] = THEMES[n]!;
  return (
    <>
      <div role="group" aria-label="광고 테마" className="mb-5 flex flex-wrap gap-2">{THEMES.map(([name], i) => <button key={name} type="button" aria-pressed={i === n} onClick={() => setN(i)} className={cx("rounded-full border px-5 py-2.5 font-semibold transition", i === n ? "border-accent bg-accent text-white" : "border-line text-white/70 hover:border-white/40 hover:text-white")}>{name}</button>)}</div>
      <div className="grid gap-4 sm:grid-cols-2">{list.map(([name, f]) => <Item key={f} lazy name={theme.includes("·") ? name : `${theme} ${name}`} src={`/img/brand/ads/audest-${f}.png`} box="h-80 bg-black/30" img="max-h-[17.5rem] rounded-xl" />)}</div>
    </>
  );
}
