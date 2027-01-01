"use client";
import Link from "next/link";
import { useState } from "react";
import { tiersFor } from "@/lib/plans";
import { cx } from "@/components/ui";

// 인원별 램은 요금제 안내(tiers.ts: 5명 2GB · 10명 4GB · 20명 8GB)와 같게 둔다
const MC_TYPES = [
  { id: "paper", name: "야생 · 플러그인 조금", base: 0, per: 0.4 },
  { id: "plugins", name: "플러그인 많이 (경제 · RPG)", base: 1, per: 0.4 },
  { id: "mods", name: "모드 몇 개 (Fabric · Forge)", base: 2, per: 0.4 },
  { id: "pack", name: "모드팩", base: 4, per: 0.5 },
  { id: "heavy", name: "큰 모드팩 (ATM 등)", base: 6, per: 0.6 },
] as const;
/** 무료 서버 크기: 마크 2GB 1개, 또는 작은 서버 512MB 2개 */
const FREE_GB = { game: 2, light: 0.5 };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const gb = (n: number) => (n < 1 ? `${n * 1024}MB` : `${n}GB`);

export function Calculator({ early, freeMonthKrw }: { /** 아직 서버를 열기 전 */ early: boolean; /** 미리 가입하면 첫 달이 무료인 가격 */ freeMonthKrw: number }) {
  const [kind, setKind] = useState<"mc" | "bot">("mc");
  const [type, setType] = useState<(typeof MC_TYPES)[number]["id"]>("paper");
  const [players, setPlayers] = useState(8);
  const [bots, setBots] = useState(1);
  const [music, setMusic] = useState(false);
  const [web, setWeb] = useState(false);

  const t = MC_TYPES.find((x) => x.id === type)!;
  const need = kind === "mc" ? Math.max(1, t.base + t.per * players) : 0.25 * bots + (music ? 0.75 : 0) + (web ? 0.5 : 0);
  const tiers = tiersFor(kind === "mc" ? "MINECRAFT" : "DISCORD_BOT");
  const line = kind === "mc" ? "MINECRAFT" : "DISCORD_BOT";
  const fit = tiers.find((x) => x.memoryMb / 1024 >= need), pick = fit ?? tiers[tiers.length - 1]!;
  // 작은 서버는 두 개에 나눠 담을 수 있다 (음악 봇은 하나로 512MB 를 넘어서 안 된다)
  const split = kind === "bot" && !music && need > FREE_GB.light && need <= FREE_GB.light * 2;
  const free = split || need <= (kind === "mc" ? FREE_GB.game : FREE_GB.light);
  const monthFree = early && !free && !!fit && pick.priceKrw <= freeMonthKrw;
  const href = !fit ? "/support" : early ? "/trial" : free ? `/order?mode=free&line=${line}` : `/order?mode=pool&line=${line}&ram=${pick.memoryMb / 1024}`;
  const tab = (on: boolean) => cx("rounded-full border px-4 py-2 text-sm font-semibold transition", on ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white");

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.2fr_1fr]">
      <section className="space-y-6 rounded-3xl border border-line bg-white/[0.03] p-6">
        <div className="flex gap-2"><button onClick={() => setKind("mc")} className={tab(kind === "mc")}>마인크래프트</button><button onClick={() => setKind("bot")} className={tab(kind === "bot")}>디스코드 봇 · 웹</button></div>
        {kind === "mc" ? (
          <>
            <div>
              <div className="mb-2 text-sm font-semibold text-muted">어떤 서버인가요?</div>
              <div className="flex flex-wrap gap-1.5">{MC_TYPES.map((x) => <button key={x.id} onClick={() => setType(x.id)} className={tab(type === x.id)}>{x.name}</button>)}</div>
            </div>
            <div>
              <div className="mb-2 flex justify-between text-sm"><span className="font-semibold text-muted">같이 접속하는 사람</span><b className="text-lg">{players}명</b></div>
              <input type="range" min={1} max={80} value={players} onChange={(e) => setPlayers(Number(e.target.value))} className="w-full accent-[#8b6cff]" />
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="mb-2 flex justify-between text-sm"><span className="font-semibold text-muted">봇 개수</span><b className="text-lg">{bots}개</b></div>
              <input type="range" min={1} max={12} value={bots} onChange={(e) => setBots(Number(e.target.value))} className="w-full accent-[#8b6cff]" />
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} />음악 봇 (Lavalink 포함)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={web} onChange={(e) => setWeb(e.target.checked)} />웹사이트 · 대시보드도 같이</label>
          </>
        )}
        <p className="text-xs text-muted">대략적인 값이에요. 나중에 올릴 수 있어요.</p>
      </section>
      <section className="flex flex-col rounded-3xl border border-accent/40 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.25),transparent)] p-6">
        <div className="text-sm font-semibold text-muted">필요한 램</div>
        <div className="mt-1 text-5xl font-extrabold">약 {gb(Math.ceil(need * 4) / 4)}</div>
        <div className="mt-6 rounded-2xl bg-black/30 p-5">
          {free ? (
            <><div className="text-2xl font-extrabold text-[#a3e68c]">무료 서버로 충분해요</div><p className="mt-1 text-sm text-white/75">{kind === "mc" ? "무료 마크 서버는 램 2GB예요. 7일마다 버튼을 누르면 계속 무료로 쓸 수 있어요." : split ? "무료 작은 서버 2개(램 512MB씩)에 나눠서 돌릴 수 있어요." : "무료 작은 서버(램 512MB) 하나로 돌릴 수 있어요."}</p></>
          ) : !fit ? (
            <><div className="text-2xl font-extrabold">더 큰 서버가 필요해요</div><p className="mt-1 text-sm text-white/75">가장 큰 요금제는 {gb(pick.memoryMb / 1024)}예요. 고객지원에 알려 주세요.</p></>
          ) : (
            <><div className="text-sm text-muted">추천 요금제</div><div className="mt-1 text-2xl font-extrabold">{pick.name} · {gb(pick.memoryMb / 1024)}</div><div className="mt-1 text-white/75">30일 {monthFree ? <s className="text-muted">{won(pick.priceKrw)}</s> : <b className="text-white">{won(pick.priceKrw)}</b>} · {pick.fit}</div>{monthFree && <p className="mt-2 font-bold text-[#a3e68c]">지금 가입하면 첫 달은 0원이에요.</p>}</>
          )}
        </div>
        <Link href={href} className="mt-auto pt-6"><span className="block rounded-full bg-white px-6 py-3 text-center font-bold text-[#05060a]">{!fit ? "문의하기" : monthFree ? "1개월 무료 받기" : early ? "미리 가입하기" : free ? "무료로 만들기" : "이 크기로 만들기"}</span></Link>
      </section>
    </div>
  );
}
