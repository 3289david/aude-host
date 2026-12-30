"use client";
import Link from "next/link";
import { useState } from "react";
import { api, dt, krw, mb } from "@/lib/api";
import { ko } from "./ko";
import { BulkBar, ExportButton } from "./Tools";
import { Button, Card, Input, Select, Textarea, Field, Table, Loading, useApi, useAction, StatusBadge, STATUS_KO, Badge, Modal, Empty, Sparkline, ask } from "@/components/ui";

type OrderRow = { o: { id: string; type: string; status: string; method: string; amountKrw: number; depositorName: string | null; createdAt: string; adminNote: string | null; failReason: string | null }; email: string };
type Dep = { id: string; depositorName: string; amountKrw: number; depositedAt: string };

export function Orders({ find = "" }: { find?: string }) {
  const [status, setStatus] = useState(find ? "" : "PENDING");
  const [q, setQ] = useState(find);
  const [query, setQuery] = useState(find);
  const list = useApi<OrderRow[]>(`/api/admin/orders?status=${status}&q=${encodeURIComponent(query)}`, [status, query]);
  const deps = useApi<Dep[]>("/api/admin/deposits");
  const { run } = useAction();
  const [manual, setManual] = useState({ depositorName: "", amountKrw: "", depositedAt: "" });
  const act = (id: string, action: string, msg: string) => run(action, async () => { await api(`/api/admin/orders/${id}`, { body: { action } }); await list.reload(); }, msg);
  return (
    <>
      <Card title="주문" actions={<><ExportButton kind="orders" /><Select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-32 !py-1 text-xs">{["", "PENDING", "PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"].map((s) => <option key={s} value={s}>{s ? STATUS_KO[s] ?? s : "전체"}</option>)}</Select><form onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이메일/입금자/ID" className="!py-1 text-xs" /></form></>}>
        {!list.data ? <Loading error={list.error} /> : <Table head={["ID", "회원", "종류", "금액", "방법/입금자", "상태", "일시", ""]} rows={list.data.map(({ o, email }) => [
          <span key="i" className="font-mono text-xs">{o.id.slice(0, 8)}</span>, email, ko(o.type), krw(o.amountKrw), `${ko(o.method)}${o.depositorName ? ` / ${o.depositorName}` : ""}`, <span key="s" title={o.failReason ?? ""}><StatusBadge s={o.status} /></span>, dt(o.createdAt),
          <span key="a" className="flex gap-2 text-xs">{o.status === "PENDING" && <><button className="text-ok" onClick={async () => { if (await ask.confirm(`${krw(o.amountKrw)} 입금을 확인했나요?`)) void act(o.id, "markPaid", "결제 확인 처리했어요."); }}>입금 확인</button><button className="text-bad" onClick={async () => act(o.id, "cancel", "취소했어요.")}>취소</button></>}{o.status === "PAID" && <button className="text-brand2" onClick={async () => act(o.id, "fulfill", "이행을 다시 시도했어요.")}>이행 재시도</button>}</span>,
        ])} />}
      </Card>
      <Card title="미매칭 입금">
        <Table head={["입금자", "금액", "입금 시각", "주문에 연결"]} rows={(deps.data ?? []).map((d) => [d.depositorName, krw(d.amountKrw), dt(d.depositedAt), <form key="f" className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const orderId = (e.currentTarget.elements.namedItem("o") as HTMLInputElement).value; void run("link", async () => { await api("/api/admin/deposits", { body: { depositId: d.id, orderId } }); await deps.reload(); await list.reload(); }, "연결했어요."); }}><Input name="o" placeholder="주문 ID 전체" className="!py-1 text-xs" /><Button size="sm">연결</Button></form>])} empty="미매칭 입금이 없어요." />
        <div className="mt-4 grid gap-2 md:grid-cols-4"><Input placeholder="입금자명" value={manual.depositorName} onChange={(e) => setManual({ ...manual, depositorName: e.target.value })} /><Input type="number" placeholder="금액" value={manual.amountKrw} onChange={(e) => setManual({ ...manual, amountKrw: e.target.value })} /><Input type="datetime-local" value={manual.depositedAt} onChange={(e) => setManual({ ...manual, depositedAt: e.target.value })} /><Button onClick={() => run("m", async () => { const r = await api<{ matched: boolean; reason?: string }>("/api/admin/deposits", { body: { depositorName: manual.depositorName, amountKrw: Number(manual.amountKrw), depositedAt: new Date(manual.depositedAt || Date.now()).toISOString() } }); await deps.reload(); await list.reload(); if (!r.matched) throw new Error(`자동 매칭 실패: ${r.reason}`); }, "매칭했어요.")}>통장 입금 수동 등록</Button></div>
      </Card>
    </>
  );
}

type CryptoRow = { p: { id: string; orderId: string; asset: string; amountCrypto: string; receivedAmount: string | null; status: string; txHash: string | null; createdAt: string }; email: string; amountKrw: number };
export function CryptoReview() {
  const d = useApi<CryptoRow[]>("/api/admin/crypto");
  const { run } = useAction();
  return <Card title="코인 결제 검수">{!d.data ? <Loading error={d.error} /> : <Table head={["회원", "코인", "요청", "수신", "원화", "TX", "상태", ""]} rows={d.data.map(({ p, email, amountKrw }) => [email, p.asset, p.amountCrypto, p.receivedAmount ?? "-", krw(amountKrw), <span key="t" className="font-mono text-xs">{p.txHash?.slice(0, 12) ?? "-"}</span>, <StatusBadge key="s" s={p.status} />,
    <span key="a" className="flex gap-2 text-xs"><button className="text-ok" onClick={async () => { if (await ask.confirm("결제를 승인할까요?")) void run("ap", async () => { await api(`/api/admin/crypto/${p.id}`, { body: { approve: true } }); await d.reload(); }, "승인했어요."); }}>승인</button><button className="text-bad" onClick={async () => run("rj", async () => { await api(`/api/admin/crypto/${p.id}`, { body: { approve: false } }); await d.reload(); })}>거절</button></span>])} empty="검수할 결제가 없어요." />}</Card>;
}

type Pre = { p: { id: string; status: string; createdAt: string }; email: string; plan: string; orderStatus: string };
export function Preorders() {
  const d = useApi<Pre[]>("/api/admin/preorders");
  const nodes = useApi<{ id: string; name: string }[]>("/api/admin/r/nodes");
  const { run } = useAction();
  const [node, setNode] = useState("");
  return <Card title="선주문" actions={<Select value={node} onChange={(e) => setNode(e.target.value)} className="!w-48 !py-1 text-xs"><option value="">노드 자동 선택</option>{nodes.data?.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select>}>{!d.data ? <Loading error={d.error} /> : <Table head={["회원", "플랜", "결제", "상태", "일시", ""]} rows={d.data.map(({ p, email, plan, orderStatus }) => [email, plan, <StatusBadge key="o" s={orderStatus} />, <StatusBadge key="s" s={p.status} />, dt(p.createdAt),
    p.status === "WAITING" ? <span key="a" className="flex gap-2 text-xs"><button className="text-ok" onClick={() => run("f", async () => { await api(`/api/admin/preorders/${p.id}`, { body: { nodeId: node || undefined } }); await d.reload(); }, "이행했어요.")}>이행</button><button className="text-bad" onClick={() => run("c", async () => { await api(`/api/admin/preorders/${p.id}`, { body: { cancel: true } }); await d.reload(); })}>취소</button></span> : ""])} empty="선주문이 없어요." />}</Card>;
}

type SrvRow = { id: string; name: string; status: string; category: string; backend: string; expiresAt: string; owner: string; plan: string; node: string | null };
export function Servers({ find = "" }: { find?: string }) {
  const [q, setQ] = useState(find);
  const [query, setQuery] = useState(find);
  const [f, setF] = useState({ status: "", node: "", category: "" }), [picked, setPicked] = useState<Set<string>>(new Set());
  const url = `/api/admin/servers?q=${encodeURIComponent(query)}&status=${f.status}&node=${f.node}&category=${f.category}`;
  const refine = (v: Partial<typeof f>) => { setPicked(new Set()); setF({ ...f, ...v }); };
  const d = useApi<SrvRow[]>(url, [url]);
  const nodes = useApi<{ id: string; name: string; backend: string }[]>("/api/admin/r/nodes");
  const [sel, setSel] = useState<SrvRow | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const { busy, run } = useAction();
  const act = (body: Record<string, unknown>, msg: string) => run(String(body.action), async () => { const r = await api<{ logs: string[] }>(`/api/admin/servers/${sel!.id}`, { body }); setLogs(r.logs ?? []); await d.reload(); }, msg);
  return (
    <Card title="전체 서버" actions={<><ExportButton kind="servers" /><form onSubmit={(e) => { e.preventDefault(); setPicked(new Set()); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름/이메일/ID" className="!py-1 text-xs" /></form></>}>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Select aria-label="상태" value={f.status} onChange={(e) => refine({ status: e.target.value })}><option value="">모든 상태</option>{["ACTIVE", "EXPIRED", "SUSPENDED", "INSTALL_FAILED", "PROVISIONING"].map((x) => <option key={x} value={x}>{STATUS_KO[x] ?? x}</option>)}</Select>
        <Select aria-label="종류" value={f.category} onChange={(e) => refine({ category: e.target.value })}><option value="">모든 종류</option>{["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"].map((x) => <option key={x} value={x}>{ko(x)}</option>)}</Select>
        <Select aria-label="노드" value={f.node} onChange={(e) => refine({ node: e.target.value })}><option value="">모든 노드</option>{nodes.data?.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select>
      </div>
      <BulkBar ids={[...picked]} clear={() => setPicked(new Set())} done={() => void d.reload()} />
      {!d.data ? <Loading error={d.error} /> : <Table head={[<input key="all" type="checkbox" aria-label="모두 선택" className="accent-[#8b6bff]" checked={d.data.length > 0 && picked.size === d.data.length} onChange={(e) => setPicked(new Set(e.target.checked ? d.data!.map((x) => x.id) : []))} />, "이름", "소유자", "종류", "플랜", "노드", "상태", "만료", ""]} rows={d.data.map((s) => [<input key="c" type="checkbox" aria-label={`${s.name} 선택`} className="accent-[#8b6bff]" checked={picked.has(s.id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(s.id); else n.delete(s.id); setPicked(n); }} />, <Link key="l" href={`/servers/${s.id}`} className="text-brand2">{s.name}</Link>, s.owner, ko(s.category), s.plan, s.node ?? "-", <StatusBadge key="s" s={s.status} />, dt(s.expiresAt), <button key="m" className="text-xs text-brand2" onClick={() => { setSel(s); setLogs([]); }}>관리</button>])} />}
      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ""}>
        {sel && <div className="space-y-4">
          <div className="flex flex-wrap gap-2">{["start", "restart", "stop", "kill"].map((x) => <Button key={x} size="sm" variant="subtle" onClick={() => act({ action: "power", signal: x }, `${ko(x)} 보냈어요.`)}>{ko(x)}</Button>)}</div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" onClick={async () => { const r = await ask.prompt("정지 사유"); if (r) void act({ action: "suspend", reason: r }, "정지했어요."); }}>정지</Button>
            <Button size="sm" variant="subtle" onClick={() => act({ action: "unsuspend" }, "정지를 해제했어요.")}>정지 해제</Button>
            <Button size="sm" variant="subtle" onClick={async () => { const days = Number(await ask.prompt("연장 일수")); const r = await ask.prompt("사유"); if (days && r) void act({ action: "extend", days, reason: r }, "연장했어요."); }}>기간 연장</Button>
            <Button size="sm" variant="subtle" onClick={async () => { const email = await ask.prompt("새 소유자 이메일"); if (email) void act({ action: "setOwner", email }, "소유자를 바꿨어요."); }}>소유자 변경</Button>
            <Button size="sm" variant="subtle" onClick={async () => { const email = await ask.prompt("추가할 멤버 이메일"); const role = await ask.prompt("역할 (ADMIN/MODERATOR/DEVELOPER/VIEWER)", "ADMIN"); if (email && role) void act({ action: "addMember", email, role }, "멤버를 추가했어요."); }}>권한 부여</Button>
            <Button size="sm" variant="danger" onClick={async () => { if (await ask.prompt(`삭제하려면 "${sel.name}" 입력`) === sel.name) void act({ action: "delete" }, "삭제했어요."); }}>삭제</Button>
          </div>
          {sel.backend === "PTERODACTYL" && <div className="flex gap-2"><Select id="mig" className="max-w-xs">{nodes.data?.filter((n) => n.backend === "PTERODACTYL").map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select><Button size="sm" loading={busy === "migrate"} onClick={async () => { const nodeId = (document.getElementById("mig") as HTMLSelectElement).value; if (await ask.confirm("백업 → 새 노드 생성 → 복원 순서로 옮겨요. 진행할까요?")) void act({ action: "migrate", nodeId }, "이전했어요."); }}>노드 이전</Button></div>}
          {logs.length > 0 && <pre className="rounded bg-bg p-3 text-xs">{logs.join("\n")}</pre>}
        </div>}
      </Modal>
    </Card>
  );
}

type UserRow = { id: string; email: string; name: string; role: string; points: number; banned: boolean; discordUsername: string | null; phoneVerifiedAt: string | null; createdAt: string };
type UserDetail = { canSms: boolean; tickets: { id: string; subject: string; status: string; createdAt: string }[]; user: UserRow & { banReason: string | null; adminNote: string | null; phoneLast4: string | null }; servers: { id: string; name: string; status: string }[]; orders: { id: string; type: string; status: string; amountKrw: number; createdAt: string }[]; points: { delta: number; reason: string; createdAt: string }[]; logins: { ip: string; userAgent: string | null; createdAt: string }[]; alts: { id: string; email: string; banned: boolean }[] };
export function Users({ find = "" }: { find?: string }) {
  const [q, setQ] = useState(find);
  const [query, setQuery] = useState(find), [filter, setFilter] = useState("");
  const d = useApi<UserRow[]>(`/api/admin/users?q=${encodeURIComponent(query)}&filter=${filter}`, [query, filter]);
  const [sel, setSel] = useState<string | null>(null);
  const det = useApi<UserDetail>(sel ? `/api/admin/users/${sel}` : null, [sel]);
  const { run } = useAction();
  const [grant, setGrant] = useState({ kind: "SERVER_DAYS", amount: "", serverId: "", days: "", memoryMb: "", diskMb: "", cpuPercent: "", reason: "" });
  const [msg, setMsg] = useState({ via: "message", title: "", body: "" });
  const [note, setNote] = useState<string | null>(null);
  const act = (body: Record<string, unknown>, m: string) => run(String(body.action), async () => { await api(`/api/admin/users/${sel}`, { body }); await det.reload(); await d.reload(); }, m);
  return (
    <Card title="회원" actions={<><ExportButton kind="users" /><Select aria-label="회원 고르기" value={filter} onChange={(e) => setFilter(e.target.value)} className="!w-36 !py-1 text-xs"><option value="">모든 회원</option><option value="banned">제재한 회원</option><option value="admin">관리자</option><option value="unverified">메일 인증 전</option></Select><form onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이메일/이름/디스코드 ID" className="!py-1 text-xs" /></form></>}>
      {!d.data ? <Loading error={d.error} /> : <Table head={["이메일", "이름", "포인트", "디스코드", "본인인증", "가입", ""]} rows={d.data.map((u) => [<span key="e">{u.email} {u.role === "ADMIN" && <Badge tone="warn">ADMIN</Badge>} {u.banned && <Badge tone="bad">BAN</Badge>}</span>, u.name, u.points.toLocaleString(), u.discordUsername ?? "-", u.phoneVerifiedAt ? "O" : "-", dt(u.createdAt), <button key="d" className="text-xs text-brand2" onClick={() => setSel(u.id)}>상세</button>])} />}
      <Modal open={!!sel} onClose={() => { setSel(null); setNote(null); }} title={det.data?.user.email ?? ""}>
        {!det.data ? <Loading error={det.error} /> : <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2">
            {det.data.user.banned ? <Button size="sm" onClick={async () => act({ action: "unban" }, "해제했어요.")}>제재 해제</Button> : <Button size="sm" variant="danger" onClick={async () => { const r = await ask.prompt("제재 사유"); if (r) void act({ action: "ban", reason: r }, "제재했어요."); }}>제재</Button>}
            <Button size="sm" variant="subtle" onClick={() => act({ action: "verifyEmail" }, "이메일 인증 처리")}>이메일 인증 처리</Button>
            <Button size="sm" variant="subtle" onClick={async () => { if (await ask.confirm("이 회원에게 비밀번호 재설정 메일을 보낼까요?")) void act({ action: "resetPassword" }, "재설정 메일을 보냈어요."); }}>비밀번호 재설정 메일</Button>
            <Button size="sm" variant="subtle" onClick={async () => { if (await ask.confirm("이 회원을 모든 기기에서 로그아웃할까요?")) void act({ action: "logoutAll" }, "모든 기기에서 로그아웃했어요."); }}>모든 기기 로그아웃</Button>
            <Button size="sm" variant="subtle" onClick={async () => { if (await ask.confirm("역할을 바꿀까요?")) void act({ action: "setRole", role: det.data!.user.role === "ADMIN" ? "USER" : "ADMIN" }, "역할을 바꿨어요."); }}>{det.data.user.role === "ADMIN" ? "관리자 해제" : "관리자 지정"}</Button>
          </div>
          {det.data.alts.length > 0 && <div className="rounded-lg bg-warn/10 p-3 text-warn">같은 IP/브라우저 계정: {det.data.alts.map((a) => `${a.email}${a.banned ? "(BAN)" : ""}`).join(", ")}</div>}
          <div><b>서버</b> {det.data.servers.map((s) => <Link key={s.id} href={`/servers/${s.id}`} className="ml-2 text-brand2">{s.name}({STATUS_KO[s.status] ?? s.status})</Link>)}</div>
          <div className="rounded-lg bg-panel2 p-3">
            <b>지급 요청 (다른 관리자 승인 후 지급)</b>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              <Select value={grant.kind} onChange={(e) => setGrant({ ...grant, kind: e.target.value })}><option value="SERVER_DAYS">서버 기간</option><option value="EXTRA_RESOURCE">추가 리소스</option></Select>
              {["POINTS", "AI_CREDIT"].includes(grant.kind) ? <Input placeholder="수량" value={grant.amount} onChange={(e) => setGrant({ ...grant, amount: e.target.value })} /> : <Select value={grant.serverId} onChange={(e) => setGrant({ ...grant, serverId: e.target.value })}><option value="">서버 선택</option>{det.data.servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
              {grant.kind !== "POINTS" && grant.kind !== "AI_CREDIT" && <Input placeholder="일수" value={grant.days} onChange={(e) => setGrant({ ...grant, days: e.target.value })} />}
              {grant.kind === "EXTRA_RESOURCE" && <><Input placeholder="RAM MB" value={grant.memoryMb} onChange={(e) => setGrant({ ...grant, memoryMb: e.target.value })} /><Input placeholder="디스크 MB" value={grant.diskMb} onChange={(e) => setGrant({ ...grant, diskMb: e.target.value })} /><Input placeholder="CPU %" value={grant.cpuPercent} onChange={(e) => setGrant({ ...grant, cpuPercent: e.target.value })} /></>}
              <Input placeholder="사유" value={grant.reason} onChange={(e) => setGrant({ ...grant, reason: e.target.value })} className="md:col-span-2" />
              <Button onClick={() => { const p: Record<string, string | number> = grant.kind === "POINTS" || grant.kind === "AI_CREDIT" ? { amount: Number(grant.amount) } : { serverId: grant.serverId, days: Number(grant.days), memoryMb: Number(grant.memoryMb || 0), diskMb: Number(grant.diskMb || 0), cpuPercent: Number(grant.cpuPercent || 0) }; void act({ action: "grant", kind: grant.kind, payload: p, reason: grant.reason }, "승인 대기열에 올렸어요."); }}>요청</Button>
            </div>
          </div>
          <div className="space-y-2"><b>관리자 메모</b> <span className="text-xs text-muted">회원에게 보이지 않아요.</span>
            <Textarea rows={2} className="font-sans" value={note ?? det.data.user.adminNote ?? ""} onChange={(e) => setNote(e.target.value)} />
            {note !== null && note !== (det.data.user.adminNote ?? "") && <Button size="sm" variant="subtle" onClick={async () => { await act({ action: "note", note }, "메모를 저장했어요."); setNote(null); }}>메모 저장</Button>}
          </div>
          <div className="space-y-2"><b>연락하기</b>
            <div className="flex gap-1">{([["message", "알림함"], ["email", "이메일"], ["sms", det.data.user.phoneLast4 ? `문자 (끝자리 ${det.data.user.phoneLast4})` : "문자"]] as const).map(([v, l]) => (
              <button key={v} disabled={v === "sms" && !det.data!.canSms} onClick={() => setMsg({ ...msg, via: v })} className={`rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-40 ${msg.via === v ? "bg-accent/20 text-white" : "text-muted hover:text-white"}`}>{l}</button>
            ))}</div>
            {msg.via !== "sms" && <Input placeholder="제목" value={msg.title} onChange={(e) => setMsg({ ...msg, title: e.target.value })} />}
            <Textarea rows={3} className="font-sans" value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} />
            <Button size="sm" onClick={async () => { const body = msg.via === "message" ? { action: "message", title: msg.title, body: msg.body } : msg.via === "email" ? { action: "email", subject: msg.title, body: msg.body } : { action: "sms", body: msg.body }; await act(body, "보냈어요."); setMsg({ ...msg, title: "", body: "" }); }}>보내기</Button>
          </div>
          {det.data.tickets.length > 0 && <details><summary className="cursor-pointer">고객지원 {det.data.tickets.length}</summary><Table head={["제목", "상태", "일시"]} rows={det.data.tickets.map((x) => [x.subject, <StatusBadge key="s" s={x.status} />, dt(x.createdAt)])} /></details>}
          <details><summary className="cursor-pointer">주문 {det.data.orders.length}</summary><Table head={["종류", "금액", "상태", "일시"]} rows={det.data.orders.map((o) => [ko(o.type), krw(o.amountKrw), <StatusBadge key="s" s={o.status} />, dt(o.createdAt)])} /></details>
          <details><summary className="cursor-pointer">포인트 내역</summary><Table head={["사유", "변동", "일시"]} rows={det.data.points.map((p) => [p.reason, p.delta, dt(p.createdAt)])} /></details>
          <details><summary className="cursor-pointer">로그인 기록</summary><Table head={["IP", "브라우저", "일시"]} rows={det.data.logins.map((l) => [l.ip, <span key="u" className="line-clamp-1 text-xs">{l.userAgent}</span>, dt(l.createdAt)])} /></details>
        </div>}
      </Modal>
    </Card>
  );
}

type G = { g: { id: string; kind: string; payload: unknown; reason: string; status: string; requestedBy: string; createdAt: string }; email: string };
export function Grants() {
  const d = useApi<G[]>("/api/admin/grants");
  const { run } = useAction();
  return <Card title="대기 승인함">{!d.data ? <Loading error={d.error} /> : <Table head={["대상", "종류", "내용", "사유", "상태", "일시", ""]} rows={d.data.map(({ g, email }) => [email, ko(g.kind), <span key="p" className="font-mono text-xs">{JSON.stringify(g.payload)}</span>, g.reason, <StatusBadge key="s" s={g.status} />, dt(g.createdAt),
    g.status === "PENDING" ? <span key="a" className="flex gap-2 text-xs"><button className="text-ok" onClick={() => run("ap", async () => { await api(`/api/admin/grants/${g.id}`, { body: { approve: true } }); await d.reload(); }, "지급했어요.")}>승인</button><button className="text-bad" onClick={() => run("rj", async () => { await api(`/api/admin/grants/${g.id}`, { body: { approve: false } }); await d.reload(); })}>거절</button></span> : ""])} empty="대기 중인 요청이 없어요." />}</Card>;
}

type NS = { nodes: { id: string; name: string; location: string; backend: string; maintenance: boolean; servers: number; memoryMb: number; diskMb: number; panel: { allocatedMemory: number; allocatedDisk: number; maintenance: boolean } | null; agent: { ok?: boolean } | null }[]; unmappedPanelNodes: { id: number; name: string; memory: number; disk: number }[] };
export function NodesStatus() {
  const d = useApi<NS>("/api/admin/nodes/status");
  if (!d.data) return <Loading error={d.error} />;
  return <Card title="노드 상태" actions={<Button size="sm" variant="ghost" onClick={() => void d.reload()}>새로고침</Button>}>
    <Table head={["노드", "백엔드", "서버", "패널 할당 RAM", "에이전트", "점검"]} rows={d.data.nodes.map((n) => [`${n.name} (${n.location})`, ko(n.backend), n.servers, n.panel ? `${n.panel.allocatedMemory} / ${n.memoryMb} MB` : "-", n.backend === "LXC" ? (n.agent?.ok ? <Badge key="a" tone="ok">정상</Badge> : <Badge key="a" tone="bad">응답 없음</Badge>) : "-", n.maintenance ? <Badge key="m" tone="warn">점검</Badge> : ""])} empty="등록된 노드가 없어요." />
    {d.data.unmappedPanelNodes.length > 0 && <p className="mt-3 text-xs text-warn">패널에만 있는 노드: {d.data.unmappedPanelNodes.map((n) => `#${n.id} ${n.name}`).join(", ")} — 아래 노드 목록에 패널 노드 ID 로 등록하세요.</p>}
  </Card>;
}

type Nest = { nestId: number; nest: string; eggs: { id: number; name: string; description: string | null }[] };
export function EggImport() {
  const [load, setLoad] = useState(false);
  const d = useApi<Nest[]>(load ? "/api/admin/eggs/import" : null, [load]);
  const { run } = useAction();
  const [cat, setCat] = useState("MINECRAFT");
  return <Card title="Pterodactyl 에그 가져오기" actions={!load && <Button size="sm" onClick={() => setLoad(true)}>패널에서 불러오기</Button>}>
    {!load ? <p className="text-sm text-muted">패널의 nest/egg 를 불러와 상품 템플릿으로 등록해요.</p> : !d.data ? <Loading error={d.error} /> : <>
      <div className="mb-3 flex items-center gap-2 text-sm">카테고리 <Select value={cat} onChange={(e) => setCat(e.target.value)} className="max-w-48">{["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE"].map((c) => <option key={c} value={c}>{ko(c)}</option>)}</Select></div>
      {d.data.map((n) => <details key={n.nestId} className="mb-2"><summary className="cursor-pointer text-sm font-medium">{n.nest} ({n.eggs.length})</summary>{n.eggs.map((e) => <div key={e.id} className="flex items-center justify-between border-b border-line py-1.5 pl-4 text-sm"><span>{e.name}</span><button className="text-xs text-brand2" onClick={async () => { const variant = await ask.prompt("종류(variant) 이름, 예: paper / nodejs / terraria", e.name.toLowerCase().split(" ")[0]); if (variant !== null) void run("imp", () => api("/api/admin/eggs/import", { body: { nestId: n.nestId, eggId: e.id, category: cat, variant, allowCustomImage: cat === "APP" && /docker|generic/i.test(e.name) } }), "가져왔어요. 아래 목록을 새로고침하세요."); }}>가져오기</button></div>)}</details>)}
    </>}
  </Card>;
}

type Tk = { id: string; subject: string; status: string; updatedAt: string; user: string };
export function Tickets() {
  const [status, setStatus] = useState("OPEN");
  const d = useApi<Tk[]>(`/api/admin/tickets?status=${status}`, [status]);
  return <Card title="고객지원" actions={<Select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-32 !py-1 text-xs"><option value="OPEN">답변 대기</option><option value="ANSWERED">답변 완료</option><option value="CLOSED">종료</option><option value="">전체</option></Select>}>
    {!d.data ? <Loading error={d.error} /> : <Table head={["제목", "회원", "상태", "최근"]} rows={d.data.map((t) => [<Link key="l" href={`/support/${t.id}`} className="text-brand2">{t.subject}</Link>, t.user, <StatusBadge key="s" s={t.status} />, dt(t.updatedAt)])} empty="문의가 없어요." />}
  </Card>;
}

export function Logs() {
  const [type, setType] = useState("activity");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const d = useApi<Record<string, unknown>[]>(`/api/admin/logs?type=${type}&q=${encodeURIComponent(query)}`, [type, query]);
  return <Card title="로그" actions={<><Select value={type} onChange={(e) => setType(e.target.value)} className="!w-32 !py-1 text-xs"><option value="activity">활동</option><option value="admin">관리자가 한 일</option><option value="system">시스템</option><option value="mod">모더레이션</option></Select><form onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색" className="!py-1 text-xs" /></form></>}>
    {!d.data ? <Loading error={d.error} /> : <Table head={["시각", "내용"]} rows={d.data.map((r, i) => [<span key={i} className="whitespace-nowrap text-xs">{dt((r.at ?? r.createdAt) as string)}</span>, <span key="c" className="font-mono text-xs">{type === "activity" || type === "admin" ? `${r.user ?? "시스템"} · ${r.action} ${r.meta ? JSON.stringify(r.meta) : ""}` : type === "system" ? `[${r.level}] ${r.source}: ${r.message} ${r.meta ? JSON.stringify(r.meta) : ""}` : `${r.action} target=${r.targetId} by=${r.moderatorId ?? "AI"} ${r.reason ?? ""}`}</span>])} />}
  </Card>;
}

type SR = { id: string; usagePct: number; createdAt: string; email: string; poolId: string; diskMb: number; memoryMb: number };
/** 저장공간 +20GB 신청 (사용량 80% 미만이라 자동으로 늘지 않은 것) */
export function StorageRequests() {
  const d = useApi<SR[]>("/api/admin/storage-requests");
  const { busy, run } = useAction();
  const act = (id: string, approve: boolean) => run(id, async () => { await api(`/api/admin/storage-requests/${id}`, { body: { approve } }); await d.reload(); }, approve ? "늘렸어요." : "거절했어요.");
  return <Card title="저장공간 추가 신청">{!d.data ? <Loading error={d.error} /> : <Table head={["회원", "사양", "사용량", "신청", ""]} rows={d.data.map((x) => [x.email, `RAM ${mb(x.memoryMb)} · 디스크 ${mb(x.diskMb)} → ${mb(Math.min(x.diskMb + 20480, 102400))}`, `${x.usagePct}%`, dt(x.createdAt),
    <span key="a" className="flex gap-3 text-xs"><button className="text-ok" disabled={busy === x.id} onClick={() => act(x.id, true)}>승인 (+20GB)</button><button className="text-bad" disabled={busy === x.id} onClick={() => act(x.id, false)}>거절</button></span>])} empty="검토할 신청이 없어요." />}</Card>;
}

type TaxRow = { id: string; kind: "CASH_RECEIPT" | "TAX_INVOICE"; status: string; info: Record<string, string | undefined>; approvalNo: string | null; note: string | null; createdAt: string; issuedAt: string | null; orderId: string; docNo: string; item: string; amountKrw: number; supply: number; vat: number; paidAt: string | null; email: string; name: string };
const bizFmt = (v = "") => (v.length === 10 ? `${v.slice(0, 3)}-${v.slice(3, 5)}-${v.slice(5)}` : v);

/** 현금영수증 · 세금계산서: 홈택스에서 발행하고 승인번호를 넣으면 손님에게 메일이 간다 */
export function TaxDocs() {
  const [status, setStatus] = useState("REQUESTED");
  const d = useApi<TaxRow[]>(`/api/admin/tax-docs?status=${status}`, [status]);
  const { busy, run } = useAction();
  const issue = async (x: TaxRow) => {
    const no = await ask.prompt(`${x.kind === "CASH_RECEIPT" ? "현금영수증" : "세금계산서"} 승인번호 (홈택스에서 발행한 번호)`, "", { ok: "발행 완료" });
    if (no) await run(x.id, async () => { await api(`/api/admin/tax-docs/${x.id}`, { body: { action: "issue", approvalNo: no } }); await d.reload(); }, "발행 완료로 바꾸고 메일을 보냈어요.");
  };
  const reject = async (x: TaxRow) => {
    const note = await ask.prompt("반려 이유 (손님에게 메일로 가요)", "", { ok: "반려" });
    if (note !== null) await run(x.id, async () => { await api(`/api/admin/tax-docs/${x.id}`, { body: { action: "reject", note } }); await d.reload(); }, "반려했어요.");
  };
  const who = (x: TaxRow) => x.kind === "CASH_RECEIPT"
    ? <span key="w">{x.info.purpose === "INCOME" ? "소득공제" : "지출증빙"} · <b className="font-mono">{x.info.purpose === "INCOME" ? x.info.identity : bizFmt(x.info.identity)}</b></span>
    : <span key="w"><b>{x.info.company}</b> ({x.info.ceo}) · <span className="font-mono">{bizFmt(x.info.bizNo)}</span><span className="block text-xs text-muted">{[x.info.address, x.info.bizType, x.info.bizItem].filter(Boolean).join(" · ") || "주소 · 업태 없음"} · 받을 메일 {x.info.email}</span></span>;
  return (
    <Card title="세금 증빙 (현금영수증 · 세금계산서)" actions={<Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="REQUESTED">발행 대기</option><option value="ISSUED">발행 완료</option><option value="REJECTED">반려</option></Select>}>
      <p className="mb-4 text-sm text-muted">홈택스에서 발행한 뒤 승인번호를 넣으세요. 세금계산서는 거래한 다음 달 10일까지 발행해야 해요.</p>
      {!d.data ? <Loading error={d.error} /> : d.data.length === 0 ? <Empty>신청이 없어요.</Empty> : (
        <div className="space-y-3">
          {d.data.map((x) => (
            <div key={x.id} className="rounded-2xl border border-line bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2"><Badge tone={x.kind === "CASH_RECEIPT" ? "brand" : "warn"}>{x.kind === "CASH_RECEIPT" ? "현금영수증" : "세금계산서"}</Badge><b>{krw(x.amountKrw)}</b><span className="text-xs text-muted">공급 {krw(x.supply)} · 세액 {krw(x.vat)}</span></span>
                <span className="font-mono text-xs text-muted">{x.docNo}</span>
              </div>
              <div className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                <div><span className="text-muted">발행 대상 </span>{who(x)}</div>
                <div><span className="text-muted">손님 </span>{x.name} · {x.email}</div>
                <div><span className="text-muted">품목 </span>{x.item}</div>
                <div><span className="text-muted">결제일 </span>{x.paidAt ? dt(x.paidAt) : "-"}</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
                {x.status === "REQUESTED" ? <>
                  <Button size="sm" loading={busy === x.id} onClick={() => void issue(x)}>승인번호 넣기</Button>
                  <button className="text-bad" disabled={busy === x.id} onClick={() => void reject(x)}>반려</button>
                </> : <span className="text-muted">{x.status === "ISSUED" ? `승인번호 ${x.approvalNo} · ${x.issuedAt ? dt(x.issuedAt) : ""}` : `반려: ${x.note}`}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** 우리 메일 서버 연결 확인 + 테스트 메일 */
export function MailTest() {
  const { busy, run } = useAction();
  const [res, setRes] = useState<string | null>(null);
  return (
    <Card title="메일 서버" actions={<Button size="sm" loading={busy === "m"} onClick={() => run("m", async () => { const r = await api<{ to: string; host: string }>("/api/admin/mail-test", { body: {} }); setRes(`${r.host} 로 연결해서 ${r.to} 에 보냈어요. 원본 보기에서 SPF · DKIM · DMARC 를 확인하세요.`); })}>테스트 메일 보내기</Button>}>
      <p className="text-sm text-muted">{res ?? "가입 인증 · 만료 알림 · 거래명세서 메일이 나가는 우리 메일 서버예요. 설정 방법은 deploy/MAIL.md."}</p>
    </Card>
  );
}
