"use client";
import { useState } from "react";
import { Button, Input, Select, Toggle } from "@/components/ui";

export type Rule = { action: "allow" | "deny"; proto: "tcp" | "udp" | "any"; ports: string; from: string; note?: string };

const BLANK: Rule = { action: "allow", proto: "tcp", ports: "", from: "any" };

/** IPv6 방화벽 규칙 고치기. 위에서부터 차례로 보고, 맞는 규칙이 없으면 막는다 */
export function Ip6Rules({ rules, open, openLabel, onSave, busy }: { rules: Rule[]; open?: boolean; openLabel?: string; onSave: (rules: Rule[], open: boolean) => void; busy?: boolean }) {
  const [list, setList] = useState<Rule[]>(rules);
  const [o, setO] = useState(open ?? false);
  const set = (i: number, p: Partial<Rule>) => setList((l) => l.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="space-y-4">
      {open !== undefined && <Toggle checked={o} onChange={setO} label={openLabel ?? "서버 포트는 열어 두기"} />}
      <p className="text-sm text-muted">위에서부터 차례로 맞춰 보고, 맞는 규칙이 없으면 들어오는 연결을 막아요. 나가는 연결과 핑은 늘 돼요.</p>
      <div className="space-y-2">
        {list.map((r, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[6rem_6rem_1fr_1.4fr_auto]">
            <Select aria-label="허용 또는 차단" value={r.action} onChange={(e) => set(i, { action: e.target.value as Rule["action"] })}><option value="allow">허용</option><option value="deny">차단</option></Select>
            <Select aria-label="프로토콜" value={r.proto} onChange={(e) => set(i, { proto: e.target.value as Rule["proto"] })}><option value="tcp">TCP</option><option value="udp">UDP</option><option value="any">모두</option></Select>
            <Input aria-label="포트" placeholder="포트 (예: 22, 8000-8100)" value={r.ports === "any" ? "" : r.ports} onChange={(e) => set(i, { ports: e.target.value })} />
            <Input aria-label="보내는 곳" placeholder="보내는 곳 (비우면 모두)" value={r.from === "any" ? "" : r.from} onChange={(e) => set(i, { from: e.target.value })} />
            <button className="text-sm text-bad" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>빼기</button>
          </div>
        ))}
        {!list.length && <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">아직 규칙이 없어요.</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={() => setList((l) => [...l, { ...BLANK }])} disabled={list.length >= 50}>규칙 더하기</Button>
        <Button loading={busy} onClick={() => onSave(list.map((r) => ({ ...r, ports: r.ports.trim() || "any", from: r.from.trim() || "any" })), o)}>저장</Button>
      </div>
    </div>
  );
}
