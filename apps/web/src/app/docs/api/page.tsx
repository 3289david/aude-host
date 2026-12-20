import { Shell } from "@/components/Shell";
import { CodeTabs } from "@/components/CodeTabs";
import { apiUrl, appUrl } from "@aude/core/env";
import { ENDPOINTS, SCOPES, ERRORS, samples, type Endpoint } from "@/lib/apiSpec";

export const metadata = { title: "API", description: "Audest 서버를 코드로 켜고 끄고 배포하는 방법이에요." };

const M: Record<string, string> = { GET: "bg-[#1f6f4a]/40 text-[#7ee2a8]", POST: "bg-accent/25 text-[#c4b5fd]" };
const Code = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[0.85em]">{children}</code>;
const Json = ({ v }: { v: unknown }) => <pre className="overflow-x-auto rounded-xl border border-line bg-[#07080d] p-4 font-mono text-[12.5px] leading-relaxed text-[#d7dae6]">{JSON.stringify(v, null, 2)}</pre>;

function EndpointCard({ e, base }: { e: Endpoint; base: string }) {
  const s = samples(e, base);
  return (
    <section id={e.id} className="scroll-mt-24 border-t border-line pt-10">
      <h3 className="text-xl font-bold">{e.title}</h3>
      <p className="mt-2 max-w-3xl leading-7 text-muted">{e.desc}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${M[e.method]}`}>{e.method}</span>
        <code className="font-mono">{e.path}</code>
        <span className="text-xs text-muted">· 권한 <code className="font-mono">{e.scope}</code></span>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="space-y-3 text-sm">
          {e.params && <p className="text-muted">주소의 <Code>{"{id}"}</Code> 에 서버 ID를 넣어요.</p>}
          {e.body ? (
            <ul className="space-y-2">{e.body.map((f) => (
              <li key={f.name} className="rounded-xl border border-line px-4 py-3"><code className="font-mono font-semibold">{f.name}</code>{f.required && <span className="ml-2 text-[11px] font-bold text-warn">필수</span>}<div className="mt-1 text-muted">{f.desc}</div></li>
            ))}</ul>
          ) : !e.params && <p className="text-muted">보낼 값은 없어요.</p>}
        </div>
        <div className="space-y-3">
          <CodeTabs tabs={[["curl", s.curl], ["JavaScript", s.js], ["Python", s.python]]} />
          <div className="text-xs font-bold text-muted">이렇게 돌아와요</div>
          <Json v={e.response} />
        </div>
      </div>
    </section>
  );
}

export default function Page() {
  const base = apiUrl(), token = appUrl("/account?tab=dev");
  const restart = ENDPOINTS.find((e) => e.id === "power")!;
  const nav: [string, [string, string][]][] = [
    ["처음 시작", [["start", "3단계로 써 보기"]]],
    ["할 수 있는 일", ENDPOINTS.map((e) => [e.id, e.title])],
    ["참고", [["scopes", "토큰 권한"], ["errors", "오류"], ["more", "더 알아보기"]]],
  ];
  return (
    <Shell wide>
      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 max-h-[calc(100vh-7rem)] space-y-6 overflow-y-auto pb-10 text-sm">
            {nav.map(([g, items]) => (
              <div key={g}>
                <div className="mb-2 px-3 text-xs font-bold text-muted/70">{g}</div>
                {items.map(([id, label]) => <a key={id} href={`#${id}`} className="block rounded-lg px-3 py-1.5 text-muted transition hover:bg-white/[0.04] hover:text-white">{label}</a>)}
              </div>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 space-y-14 pb-24">
          <header>
            <h1 className="text-4xl font-extrabold tracking-tight">Audest API</h1>
            <p className="mt-3 max-w-2xl text-lg leading-8 text-muted">서버를 코드로 켜고, 끄고, 배포할 수 있어요. 디스코드 봇이나 GitHub에서 서버를 다룰 때 써요.</p>
          </header>

          <section id="start" className="scroll-mt-24 rounded-3xl border border-accent/40 bg-accent/[0.06] p-6 md:p-8">
            <h2 className="text-2xl font-extrabold tracking-tight">3단계로 써 보기</h2>
            <ol className="mt-6 space-y-6">
              <li className="flex gap-4"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent font-bold text-white">1</span><div><div className="font-bold">토큰을 만들어요</div><p className="mt-1 text-sm text-muted">토큰은 만들 때 한 번만 보이니 복사해 두세요.</p><a href={token} className="mt-3 inline-block rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">토큰 만들기</a></div></li>
              <li className="flex gap-4"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent font-bold text-white">2</span><div><div className="font-bold">서버 ID를 복사해요</div><p className="mt-1 text-sm text-muted">서버 화면 주소의 마지막 부분이에요. 예) dash.audest.kr/servers/<b className="text-white">b95b9eb7-…</b></p></div></li>
              <li className="flex gap-4"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent font-bold text-white">3</span><div className="min-w-0 flex-1"><div className="font-bold">터미널에 붙여 넣어요</div><p className="mt-1 text-sm text-muted">토큰과 서버 ID를 바꿔 넣으면 서버가 다시 켜져요. <Code>{`{"ok":true}`}</Code> 가 나오면 성공이에요.</p>
                <div className="mt-3"><CodeTabs tabs={[["터미널", `export AUDE_TOKEN="여기에 토큰"\nexport SERVER_ID="여기에 서버 ID"\n\n${samples(restart, base).curl}`]]} /></div></div></li>
            </ol>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">할 수 있는 일</h2>
            <div className="grid gap-3 sm:grid-cols-2">{ENDPOINTS.map((e) => (
              <a key={e.id} href={`#${e.id}`} className="rounded-2xl border border-line bg-white/[0.02] px-5 py-4 transition hover:border-accent/60"><div className="font-bold">{e.title}</div><div className="mt-1 font-mono text-xs text-muted">{e.method} {e.path}</div></a>
            ))}</div>
          </section>

          <div className="space-y-10">{ENDPOINTS.map((e) => <EndpointCard key={e.id} e={e} base={base} />)}</div>

          <section id="scopes" className="scroll-mt-24 space-y-4 border-t border-line pt-10">
            <h2 className="text-2xl font-extrabold tracking-tight">토큰 권한</h2>
            <p className="text-muted">토큰을 만들 때 필요한 것만 고르세요. 서버 하나를 고르면 그 서버에만 쓸 수 있는 토큰이 돼요.</p>
            <div className="divide-y divide-line rounded-xl border border-line">{SCOPES.map(([k, d]) => <div key={k} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[160px_1fr]"><code className="font-mono font-semibold">{k}</code><span className="text-muted">{d}</span></div>)}</div>
          </section>

          <section id="errors" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">오류</h2>
            <p className="text-muted">실패하면 <Code>{`{ "error": "이유" }`}</Code> 가 돌아와요. 토큰마다 1분에 120번까지 부를 수 있어요.</p>
            <div className="divide-y divide-line rounded-xl border border-line">{ERRORS.map(([c, , d]) => <div key={c} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[70px_1fr]"><code className="font-mono font-bold text-warn">{c}</code><span className="text-muted">{d}</span></div>)}</div>
          </section>

          <section id="more" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-extrabold tracking-tight">더 알아보기</h2>
            <details className="rounded-xl border border-line px-5 py-4">
              <summary className="cursor-pointer font-semibold">GitHub에 올릴 때마다 자동으로 배포하기</summary>
              <p className="mt-3 text-sm text-muted">저장소 설정의 Secrets에 <Code>AUDE_TOKEN</Code>, Variables에 <Code>AUDE_SERVER_ID</Code> 를 넣고 아래 파일을 올려요.</p>
              <div className="mt-3"><CodeTabs tabs={[[".github/workflows/deploy.yml", `name: deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: |
          curl -fsS -X POST "${base}/v1/servers/\${{ vars.AUDE_SERVER_ID }}/deploy" \\
            -H "Authorization: Bearer \${{ secrets.AUDE_TOKEN }}"`]]} /></div>
            </details>
            <p className="text-sm text-muted">전체 명세는 <a href={`${base}/v1/openapi.json`} className="text-accent hover:underline">OpenAPI 파일</a>로 받을 수 있어요. 기본 주소는 <Code>{base}</Code> 예요.</p>
          </section>
        </article>
      </div>
    </Shell>
  );
}
