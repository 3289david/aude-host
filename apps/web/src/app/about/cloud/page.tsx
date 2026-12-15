import { Shell } from "@/components/Shell";
import { apiUrl, docsUrl } from "@aude/core/env";
import { LIMITS } from "@aude/core/cloud";
import { SERVICES } from "../../cloud/services";
import { CloudIcon } from "../../cloud/Icon";

export const metadata = { title: "Audest Cloud", description: "저장소, 예약 실행, 대기열, 데이터, 비밀 보관함, 상태 확인, 로그를 한 콘솔에서 쓰는 Audest Cloud예요." };
export default function Page() {
  const limit: Record<string, string> = { storage: `${LIMITS.storageMb / 1024}GB`, data: `${LIMITS.kv.toLocaleString()}개`, secrets: `${LIMITS.secrets}개`, keys: `${LIMITS.keys}개`, cron: `${LIMITS.crons}개`, queue: `${LIMITS.queues}개`, monitor: `${LIMITS.monitors}개`, logs: `${LIMITS.logs.toLocaleString()}줄` };
  return (
    <Shell hero={{ title: "Audest Cloud", accent: "앱에 필요한 기능을 바로 써요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <div className="flex justify-center gap-3"><a href="/cloud" className="rounded-full bg-white px-7 py-3.5 font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</a><a href={docsUrl("/cloud")} className="rounded-full border border-white/20 px-7 py-3.5 font-semibold transition hover:bg-white/10">개발 문서</a></div>
        <section id="features" className="stagger grid scroll-mt-24 gap-4 sm:grid-cols-2 lg:grid-cols-4">{SERVICES.map((s) => <div key={s.id} className="rounded-3xl border border-line bg-white/[0.03] p-6"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/15 text-[#c4b5fd]"><CloudIcon name={s.icon} /></span><h2 className="mt-4 text-lg font-bold">{s.name}</h2><p className="mt-1 text-sm text-muted">{s.desc}</p><p className="mt-3 text-xs font-semibold text-ok">{limit[s.id]} 무료</p></div>)}</section>
        <section id="api" className="grid scroll-mt-24 items-center gap-8 rounded-3xl border border-line bg-white/[0.02] p-8 lg:grid-cols-2"><div><h2 className="text-2xl font-extrabold">API 하나로 모두 써요</h2><p className="mt-2 text-muted">키를 만들고 주소를 부르면 끝나요.</p></div><pre className="overflow-x-auto rounded-2xl bg-black/50 p-5 font-mono text-xs leading-relaxed text-white/80">{`# 파일 올리기\ncurl -T photo.png ${apiUrl("/v1/storage/my-files/photo.png")} \\\n  -H "Authorization: Bearer $AUDEST_KEY"\n\n# 값 저장하기\ncurl -X PUT ${apiUrl("/v1/data/users/kim")} \\\n  -H "Authorization: Bearer $AUDEST_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"value":{"point":100}}'`}</pre></section>
      </div>
    </Shell>
  );
}
