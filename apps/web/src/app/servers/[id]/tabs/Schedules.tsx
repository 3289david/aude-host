"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Input, Modal, Select, Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";

type Task = { id: number; sequence_id: number; action: string; payload: string; time_offset: number };
type Sch = { id: number; name: string; cron: { minute: string; hour: string; day_of_month: string; month: string; day_of_week: string }; is_active: boolean; last_run_at: string | null; next_run_at: string | null; tasks: Task[] };

const WHAT = [
  { id: "restart", label: "재시작" },
  { id: "backup", label: "백업" },
  { id: "start", label: "켜기" },
  { id: "stop", label: "끄기" },
  { id: "command", label: "명령어" },
] as const;
type What = (typeof WHAT)[number]["id"];
const WHEN = [
  { id: "daily", label: "매일" },
  { id: "weekly", label: "매주" },
  { id: "hourly", label: "매시간" },
  { id: "every", label: "몇 시간마다" },
] as const;
type When = (typeof WHEN)[number]["id"];
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

const hourLabel = (h: number) => `${h < 6 ? "새벽" : h < 12 ? "오전" : h < 18 ? "오후" : "밤"} ${h % 12 || 12}시`;
const timeLabel = (h: number, m: number) => `${hourLabel(h)}${m ? ` ${m}분` : ""}`;
const isNum = (x: string) => /^\d+$/.test(x);

/** cron 을 사람이 읽는 말로. 못 읽으면 null */
function describe(c: Sch["cron"]): string | null {
  if (!isNum(c.minute) || c.day_of_month !== "*" || c.month !== "*") return null;
  const m = Number(c.minute);
  if (c.hour === "*" && c.day_of_week === "*") return `매시간 ${m}분`;
  const every = c.hour.match(/^\*\/(\d+)$/);
  if (every && c.day_of_week === "*") return `${every[1]}시간마다`;
  if (!isNum(c.hour)) return null;
  const t = timeLabel(Number(c.hour), m);
  if (c.day_of_week === "*") return `매일 ${t}`;
  if (/^[0-6](,[0-6])*$/.test(c.day_of_week)) return `매주 ${c.day_of_week.split(",").map((d) => DAYS[Number(d)]).join("·")} ${t}`;
  return null;
}
function taskLabel(t: { action: string; payload: string }) {
  if (t.action === "backup") return "백업";
  if (t.action === "power") return ({ restart: "재시작", start: "켜기", stop: "끄기", kill: "강제 종료" } as Record<string, string>)[t.payload] ?? t.payload;
  return t.payload;
}
/** 여러 단계를 한마디로: "재시작 · 1분 전 알림" */
function summary(tasks: { action: string; payload: string }[]) {
  const main = tasks.filter((t) => t.action !== "command").map(taskLabel), cmds = tasks.filter((t) => t.action === "command").map((t) => t.payload);
  if (!main.length) return cmds.length > 1 ? `명령어 ${cmds.length}개` : cmds[0] ?? "";
  if (cmds.some((c) => /^say /.test(c))) main.push("1분 전 알림");
  return main.join(" · ");
}

const chip = (on: boolean) => cx("rounded-full border px-4 py-2 text-sm transition", on ? "border-accent bg-accent/15 text-white ring-2 ring-accent/30" : "border-line text-muted hover:border-white/30 hover:text-white");

export function Schedules({ s }: TabProps) {
  const list = useApi<Sch[]>(`/api/servers/${s.id}/schedules`);
  const { busy, run } = useAction();
  const [what, setWhat] = useState<What>("restart");
  const [cmd, setCmd] = useState("");
  const [when, setWhen] = useState<When>("daily");
  const [hour, setHour] = useState(4);
  const [minute, setMinute] = useState(0);
  const [days, setDays] = useState<number[]>([1]);
  const [gap, setGap] = useState(6);
  const [warn, setWarn] = useState(true);
  const [kick, setKick] = useState(true);
  const mc = s.category === "MINECRAFT";
  const [open, setOpen] = useState(false);

  const whenText = when === "daily" ? `매일 ${timeLabel(hour, minute)}` : when === "weekly" ? `매주 ${[...days].sort().map((d) => DAYS[d]).join("·")} ${timeLabel(hour, minute)}` : when === "hourly" ? `매시간 ${minute}분` : `${gap}시간마다`;
  const whatText = what === "command" ? `명령어 ${cmd || "…"}` : WHAT.find((w) => w.id === what)!.label;
  const ready = (what !== "command" || cmd.trim()) && (when !== "weekly" || days.length > 0);

  const create = () => run("c", async () => {
    const cron = {
      minute: String(when === "every" ? 0 : minute),
      hour: when === "hourly" ? "*" : when === "every" ? `*/${gap}` : String(hour),
      day_of_month: "*", month: "*",
      day_of_week: when === "weekly" ? [...days].sort().join(",") : "*",
    };
    const task = what === "backup" ? { action: "backup", payload: "" } : what === "command" ? { action: "command", payload: cmd.trim() } : { action: "power", payload: what };
    // 마크 재시작 · 끄기는 1분 전에 게임 안에 알려 준다
    const notice = mc && warn && (what === "restart" || what === "stop");
    const tasks = notice
      ? [
        { action: "command", payload: `say 1분 뒤 서버를 ${what === "restart" ? "다시 켜요" : "꺼요"}. 하던 일을 저장해 주세요!`, time_offset: 0 },
        { action: "command", payload: "save-all", time_offset: 50 },
        // 접속한 사람 내보내기 (저장한 뒤)
        ...(kick ? [{ action: "command", payload: `kick @a 서버를 ${what === "restart" ? "다시 켜요" : "꺼요"}. 잠시 뒤 다시 들어와 주세요!`, time_offset: 8 }] : []),
        { ...task, time_offset: kick ? 2 : 10 },
      ]
      : [{ ...task, time_offset: 0 }];
    await api(`/api/servers/${s.id}/schedules`, { body: { name: `${whenText} ${whatText}`, ...cron, is_active: true, only_when_online: what === "restart" || what === "command" || what === "stop", tasks } });
    setCmd(""); setOpen(false);
    await list.reload();
  }, "만들었어요.");

  return (
    <div className="space-y-3">
      <Modal open={open} onClose={() => setOpen(false)} title="예약 추가하기">
        <div className="space-y-5">
          <div>
            <div className="mb-2 text-sm text-muted">무엇을</div>
            <div className="flex flex-wrap gap-2">{WHAT.filter((w) => w.id !== "command" || s.category !== "DATABASE").map((w) => <button key={w.id} onClick={() => setWhat(w.id)} className={chip(what === w.id)}>{w.label}</button>)}</div>
            {mc && (what === "restart" || what === "stop") && (
              <div className="mt-3 space-y-1.5 text-sm text-muted">
                <label className="flex items-center gap-2"><input type="checkbox" checked={warn} onChange={(e) => setWarn(e.target.checked)} className="accent-[#8b6bff]" />1분 전에 게임 안 · 디스코드에 알리고 저장하기</label>
                {warn && <label className="flex items-center gap-2"><input type="checkbox" checked={kick} onChange={(e) => setKick(e.target.checked)} className="accent-[#8b6bff]" />그때 접속한 사람 모두 내보내기</label>}
              </div>
            )}
            {what === "command" && <Input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder={s.category === "MINECRAFT" ? "say 곧 재시작해요" : "실행할 명령어"} className="mt-3 font-mono" />}
          </div>
          <div>
            <div className="mb-2 text-sm text-muted">언제</div>
            <div className="flex flex-wrap gap-2">{WHEN.map((w) => <button key={w.id} onClick={() => setWhen(w.id)} className={chip(when === w.id)}>{w.label}</button>)}</div>
            {when === "weekly" && (
              <div className="mt-3 flex gap-1.5">{DAYS.map((d, i) => <button key={d} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])} className={cx("grid h-10 w-10 place-items-center rounded-full border text-sm transition", days.includes(i) ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{d}</button>)}</div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {(when === "daily" || when === "weekly") && (
                <div className="w-40"><Select value={String(hour)} onChange={(e) => setHour(Number(e.target.value))}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</Select></div>
              )}
              {when !== "every" && (
                <div className="w-28"><Select value={String(minute)} onChange={(e) => setMinute(Number(e.target.value))}>{[0, 10, 15, 20, 30, 40, 45, 50].map((m) => <option key={m} value={m}>{m}분</option>)}</Select></div>
              )}
              {when === "every" && (
                <div className="w-40"><Select value={String(gap)} onChange={(e) => setGap(Number(e.target.value))}>{[2, 3, 4, 6, 8, 12].map((g) => <option key={g} value={g}>{g}시간마다</option>)}</Select></div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <div className="flex-1 text-sm"><b className="text-white">{whenText}</b> <span className="text-muted">에</span> <b className="text-white">{whatText}</b></div>
            <button disabled={!ready || busy === "c"} onClick={() => void create()} className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy === "c" ? "만드는 중…" : "만들기"}</button>
          </div>
        </div>
      </Modal>
      <button onClick={() => setOpen(true)} className="flex w-full items-center gap-4 rounded-3xl border border-line bg-white/[0.02] px-5 py-4 text-left transition hover:border-white/30 sm:px-6">
        <span className="min-w-0 flex-1"><span className="block font-bold">예약 추가하기</span><span className="mt-0.5 block text-sm text-muted">정한 시간에 재시작이나 백업을 대신 해요.</span></span>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-xl font-bold text-[#05060a]" aria-hidden>+</span>
      </button>

      {!list.data ? <Loading error={list.error} /> : list.data.length === 0 ? null : (
        <div className="space-y-2">
          {list.data.map((sc) => {
            const tasks = [...sc.tasks].sort((a, b) => a.sequence_id - b.sequence_id);
            return (
              <div key={sc.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{describe(sc.cron) ?? sc.name}{tasks.length > 0 && <span className="text-muted"> · {summary(tasks)}</span>}{!sc.is_active && <span className="ml-2 text-xs text-warn">꺼짐</span>}</div>
                  <div className="mt-0.5 text-xs text-muted">다음 {dt(sc.next_run_at)}</div>
                </div>
                <button onClick={() => void run("x", () => api(`/api/servers/${s.id}/schedules/${sc.id}`, { method: "POST" }), "실행했어요.")} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-white/30 hover:text-white">지금 실행</button>
                <button onClick={async () => { if (await ask.confirm("지울까요?")) void run("d", async () => { await api(`/api/servers/${s.id}/schedules/${sc.id}`, { method: "DELETE" }); await list.reload(); }); }} className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-bad">지우기</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
