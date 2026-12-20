import Link from "next/link";
import { Shell } from "@/components/Shell";
import { CodeTabs } from "@/components/CodeTabs";
import { apiUrl, appUrl } from "@aude/core/env";
import { ENDPOINTS, GROUPS, SCOPES, ERRORS, samples, type Endpoint, type Field } from "@/lib/apiSpec";

export const metadata = { title: "API 레퍼런스", description: "Audest 서버를 코드로 다루는 API 문서예요." };

const M: Record<string, string> = { GET: "bg-[#1f6f4a]/40 text-[#7ee2a8]", POST: "bg-accent/25 text-[#c4b5fd]" };
const H2 = ({ id, children }: { id: string; children: React.ReactNode }) => <h2 id={id} className="scroll-mt-24 text-2xl font-extrabold tracking-tight">{children}</h2>;
const Code = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[0.85em]">{children}</code>;

function Fields({ title, rows }: { title: string; rows: Field[] }) {
  return (
    <div>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{title}</h4>
      <div className="divide-y divide-line rounded-xl border border-line">
        {rows.map((f) => (
          <div key={f.name} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[180px_1fr]">
            <div><code className="font-mono font-semibold">{f.name}</code>{f.required && <span className="ml-2 text-[11px] font-bold text-warn">필수</span>}<div className="mt-0.5 font-mono text-xs text-muted">{f.type}</div></div>
            <div className="text-muted">{f.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EndpointCard({ e, base }: { e: Endpoint; base: string }) {
  const s = samples(e, base);
  return (
    <section id={e.id} className="scroll-mt-24 border-t border-line pt-10">
      <h3 className="text-xl font-bold">{e.title}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${M[e.method]}`}>{e.method}</span>
        <code className="font-mono text-sm">{e.path}</code>
        <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[11px] text-muted">{e.scope}</span>
      </div>
      <p className="mt-3 max-w-3xl leading-7 text-muted">{e.desc}</p>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          {e.params && <Fields title="경로 값" rows={e.params} />}
          {e.body && <Fields title="보낼 값 (JSON)" rows={e.body} />}
          {e.errors && <div><h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">이럴 때 실패해요</h4><ul className="space-y-1 text-sm text-muted">{e.errors.map(([c, d]) => <li key={c}><code className="font-mono text-warn">{c}</code> {d}</li>)}</ul></div>}
          {!e.params && !e.body && !e.errors && <p className="text-sm text-muted">보낼 값은 없어요.</p>}
        </div>
        <div className="space-y-4">
          <CodeTabs tabs={[["curl", s.curl], ["JavaScript", s.js], ["Python", s.python]]} />
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-muted"><span className="rounded bg-[#1f6f4a]/40 px-1.5 text-[#7ee2a8]">200</span>응답</div>
            <pre className="overflow-x-auto rounded-xl border border-line bg-[#07080d] p-4 font-mono text-[12.5px] leading-relaxed text-[#d7dae6]">{JSON.stringify(e.response, null, 2)}</pre>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Page() {
  const base = apiUrl(), spec = `${base}/v1/openapi.json`;
  const nav: [string, [string, string][]][] = [
    ["시작하기", [["intro", "소개"], ["quickstart", "빠른 시작"], ["auth", "인증"], ["scopes", "권한"], ["responses", "응답과 오류"], ["limits", "호출 한도"]]],
    ...GROUPS.map((g) => [g, ENDPOINTS.filter((e) => e.group === g).map((e) => [e.id, e.title])] as [string, [string, string][]]),
    ["더 보기", [["github-actions", "GitHub Actions"], ["openapi", "OpenAPI"], ["changelog", "변경 기록"]]],
  ];
  return (
    <Shell wide>
      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 max-h-[calc(100vh-7rem)] space-y-6 overflow-y-auto pb-10 text-sm">
            {nav.map(([g, items]) => (
              <div key={g}>
                <div className="mb-2 px-3 text-xs font-bold uppercase tracking-wider text-muted/70">{g}</div>
                {items.map(([id, label]) => {
                  const e = ENDPOINTS.find((x) => x.id === id);
                  return <a key={id} href={`#${id}`} className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-muted transition hover:bg-white/[0.04] hover:text-white">{e && <span className={`w-9 rounded font-mono text-[10px] font-bold ${e.method === "GET" ? "text-[#7ee2a8]" : "text-[#c4b5fd]"}`}>{e.method}</span>}{label}</a>;
                })}
              </div>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 space-y-14 pb-24">
          <header id="intro" className="scroll-mt-24">
            <div className="text-sm font-semibold text-accent">API 레퍼런스 · v1</div>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight">Audest API</h1>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-muted">서버를 켜고 끄고, 배포하고, 사용량을 보고, 내 도메인으로 메일을 보내는 일을 코드로 할 수 있어요. 모든 요청과 응답은 JSON이에요.</p>
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <div className="rounded-xl border border-line bg-white/[0.03] px-4 py-3"><div className="text-xs text-muted">기본 주소</div><code className="font-mono">{base}</code></div>
              <a href={spec} className="rounded-xl border border-line bg-white/[0.03] px-4 py-3 transition hover:border-accent/60"><div className="text-xs text-muted">OpenAPI 3.1</div><span className="font-mono">/v1/openapi.json</span></a>
              <a href={appUrl("/account?tab=dev")} className="rounded-xl border border-accent/50 bg-accent/10 px-4 py-3 font-semibold transition hover:bg-accent/20"><div className="text-xs font-normal text-muted">토큰</div>토큰 만들기 →</a>
            </div>
          </header>

          <section className="space-y-4">
            <H2 id="quickstart">빠른 시작</H2>
            <ol className="list-decimal space-y-2 pl-5 text-muted">
              <li><a href={appUrl("/account?tab=dev")} className="text-accent hover:underline">계정 설정 › 개발자</a>에서 토큰을 만들어요. 토큰은 만들 때 한 번만 보여요.</li>
              <li>토큰을 환경변수에 넣어요. 코드나 저장소에 그대로 적지 마세요.</li>
              <li>서버 목록을 불러 와서 연결을 확인해요.</li>
            </ol>
            <CodeTabs tabs={[["curl", `export AUDE_TOKEN="aude_..."\ncurl "${base}/v1/servers" -H "Authorization: Bearer $AUDE_TOKEN"`], ...(([["JavaScript", "js"], ["Python", "python"]] as const).map(([l, k]) => [l, samples(ENDPOINTS[0]!, base)[k]] as [string, string]))]} />
          </section>

          <section className="space-y-4">
            <H2 id="auth">인증</H2>
            <p className="max-w-3xl leading-7 text-muted">모든 요청의 <Code>Authorization</Code> 헤더에 토큰을 넣어요. 토큰은 <Code>aude_</Code> 로 시작해요. 로그인 쿠키로는 이 API를 쓸 수 없어요.</p>
            <pre className="overflow-x-auto rounded-xl border border-line bg-[#07080d] p-4 font-mono text-[12.5px] text-[#d7dae6]">Authorization: Bearer aude_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx</pre>
            <ul className="max-w-3xl list-disc space-y-1.5 pl-5 text-muted">
              <li>토큰을 만들 때 서버 하나를 고르면, 그 서버에만 쓸 수 있는 토큰이 돼요. CI처럼 한 서버만 다루는 곳에는 이렇게 만드는 게 안전해요.</li>
              <li>토큰이 새면 계정 설정에서 바로 지워 주세요. 지우면 그 즉시 막혀요.</li>
              <li>정지된 계정의 토큰은 쓸 수 없어요.</li>
            </ul>
          </section>

          <section className="space-y-4">
            <H2 id="scopes">권한</H2>
            <p className="text-muted">토큰마다 할 수 있는 일을 정해요. 필요한 권한만 주세요.</p>
            <div className="divide-y divide-line rounded-xl border border-line">{SCOPES.map(([s, d]) => <div key={s} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[180px_1fr]"><code className="font-mono font-semibold">{s}</code><span className="text-muted">{d}</span></div>)}</div>
          </section>

          <section className="space-y-4">
            <H2 id="responses">응답과 오류</H2>
            <p className="max-w-3xl leading-7 text-muted">성공하면 <Code>200</Code> 과 함께 <Code>{`{ "data": ... }`}</Code> 를 돌려줘요. 전원 제어처럼 돌려줄 값이 없으면 <Code>{`{ "ok": true }`}</Code> 예요. 실패하면 아래 상태 코드와 함께 <Code>{`{ "error": "메시지" }`}</Code> 를 돌려줘요.</p>
            <div className="divide-y divide-line rounded-xl border border-line">{ERRORS.map(([c, k, d]) => <div key={c} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[80px_160px_1fr]"><code className="font-mono font-bold text-warn">{c}</code><code className="font-mono text-muted">{k}</code><span className="text-muted">{d}</span></div>)}</div>
            <pre className="overflow-x-auto rounded-xl border border-line bg-[#07080d] p-4 font-mono text-[12.5px] text-[#d7dae6]">{`HTTP/1.1 403 Forbidden\n{ "error": "토큰에 servers:power 권한이 없어요." }`}</pre>
          </section>

          <section className="space-y-4">
            <H2 id="limits">호출 한도</H2>
            <p className="max-w-3xl leading-7 text-muted">토큰마다 1분에 120번까지 부를 수 있어요. 넘으면 <Code>429</Code> 를 돌려주고, 1분이 지나면 다시 돼요. 상태를 자주 확인해야 한다면 30초에 한 번 정도면 충분해요.</p>
          </section>

          {GROUPS.map((g) => (
            <div key={g} className="space-y-10">
              <H2 id={`group-${g}`}>{g}</H2>
              {ENDPOINTS.filter((e) => e.group === g).map((e) => <EndpointCard key={e.id} e={e} base={base} />)}
            </div>
          ))}

          <section className="space-y-4 border-t border-line pt-10">
            <H2 id="github-actions">GitHub Actions로 배포하기</H2>
            <p className="max-w-3xl leading-7 text-muted">main 에 올릴 때마다 서버에 배포해요. 저장소 설정의 Secrets에 <Code>AUDE_TOKEN</Code>(servers:deploy 권한, 이 서버만), Variables에 <Code>AUDE_SERVER_ID</Code> 를 넣어요.</p>
            <CodeTabs tabs={[[".github/workflows/deploy.yml", `name: deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Audest 배포
        run: |
          curl -fsS -X POST "${base}/v1/servers/\${{ vars.AUDE_SERVER_ID }}/deploy" \\
            -H "Authorization: Bearer \${{ secrets.AUDE_TOKEN }}" \\
            -H "Content-Type: application/json" \\
            -d '{"sha":"\${{ github.sha }}"}'`]]} />
          </section>

          <section className="space-y-4">
            <H2 id="openapi">OpenAPI</H2>
            <p className="max-w-3xl leading-7 text-muted">전체 명세를 OpenAPI 3.1로 받을 수 있어요. Postman · Insomnia에 주소를 넣어 가져오거나, 코드 생성기로 클라이언트를 만들 수 있어요.</p>
            <CodeTabs tabs={[["주소", spec], ["코드 만들기", `npx @openapitools/openapi-generator-cli generate -i ${spec} -g typescript-fetch -o ./audest-client`]]} />
          </section>

          <section className="space-y-4">
            <H2 id="changelog">변경 기록</H2>
            <div className="rounded-xl border border-line px-5 py-4 text-sm"><div className="font-semibold">v1.0 · 2026년 12월 21일</div><ul className="mt-2 list-disc space-y-1 pl-5 text-muted"><li>메일 보내기(/v1/mail)를 문서에 넣었어요.</li><li>OpenAPI 3.1 명세를 열었어요.</li><li>배포 API에 잘못된 JSON을 보내면 400으로 알려 줘요.</li></ul></div>
            <p className="text-sm text-muted">바뀌는 내용이 있으면 이 페이지와 <Link href="/docs" className="text-accent hover:underline">가이드</Link>에 먼저 알려 드려요. 이미 있는 응답 칸은 v1 안에서 지우거나 이름을 바꾸지 않아요.</p>
          </section>
        </article>
      </div>
    </Shell>
  );
}
