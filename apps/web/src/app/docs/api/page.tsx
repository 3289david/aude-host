import { Shell } from "@/components/Shell";
import { apiUrl } from "@aude/core/env";

export const metadata = { title: "API 문서" };

const base = apiUrl();
const EP: { m: string; p: string; scope: string; d: string; ex: string }[] = [
  { m: "GET", p: "/v1/servers", scope: "servers:read", d: "내 서버 목록", ex: `curl ${base}/v1/servers -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "GET", p: "/v1/servers/{id}", scope: "servers:read", d: "서버 정보와 현재 리소스", ex: `curl ${base}/v1/servers/SERVER_ID -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "POST", p: "/v1/servers/{id}/power", scope: "servers:power", d: "전원 제어. body: {\"signal\":\"start|stop|restart|kill\"}", ex: `curl -X POST ${base}/v1/servers/SERVER_ID/power -H "Authorization: Bearer $AUDE_TOKEN" -H "Content-Type: application/json" -d '{"signal":"restart"}'` },
  { m: "POST", p: "/v1/servers/{id}/deploy", scope: "servers:deploy", d: "Git 배포 트리거. body(선택): {\"sha\":\"커밋\"}", ex: `curl -X POST ${base}/v1/servers/SERVER_ID/deploy -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "GET", p: "/v1/servers/{id}/usage", scope: "usage:read", d: "최근 24시간 CPU/메모리/디스크 샘플", ex: `curl ${base}/v1/servers/SERVER_ID/usage -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "GET", p: "/v1/usage", scope: "usage:read", d: "계정 사용량 요약", ex: `curl ${base}/v1/usage -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "GET", p: "/v1/ipv6", scope: "ipv6:read", d: "내 IPv6 주소 목록. ?serverId= 로 서버 하나만", ex: `curl ${base}/v1/ipv6 -H "Authorization: Bearer $AUDE_TOKEN"` },
  { m: "POST", p: "/v1/ipv6", scope: "ipv6:write", d: "주소 받기(allocate) · 돌려주기(release) · 역방향 DNS(ptr) · 이름(label) · 방화벽(firewall)", ex: `curl -X POST ${base}/v1/ipv6 -H "Authorization: Bearer $AUDE_TOKEN" -H "Content-Type: application/json" -d '{"action":"allocate","serverId":"SERVER_ID"}'` },
];

export default function Page() {
  return (
    <Shell hero={{ title: "API", accent: "토큰 하나로 자동화할 수 있어요" }}>
      <p className="mx-auto max-w-3xl text-center text-muted">계정 설정 &gt; API 토큰에서 토큰을 만들어 주세요. 모든 요청에 <code className="font-mono">Authorization: Bearer aude_...</code> 헤더가 필요해요. 토큰마다 1분에 120번까지 부를 수 있어요.</p>
      <div className="mt-8 space-y-5">
        {EP.map((e) => (
          <section key={e.m + e.p} className="rounded-xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-center gap-2"><span className={`rounded px-2 py-0.5 font-mono text-xs ${e.m === "GET" ? "bg-ok/20 text-ok" : "bg-brand/25 text-brand2"}`}>{e.m}</span><code className="font-mono">{e.p}</code><span className="text-xs text-muted">권한 {e.scope}</span></div>
            <p className="mt-2 text-sm text-muted">{e.d}</p>
            <pre className="mt-3 overflow-auto rounded-lg bg-bg p-3 font-mono text-xs">{e.ex}</pre>
          </section>
        ))}
      </div>
      <section className="mt-10 rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold">CLI / GitHub Actions 예시</h2>
        <pre className="mt-3 overflow-auto rounded-lg bg-bg p-3 font-mono text-xs">{`# .github/workflows/deploy.yml
name: deploy
on: { push: { branches: [main] } }
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: |
          curl -fsS -X POST ${base}/v1/servers/\${{ vars.AUDE_SERVER_ID }}/deploy \\
            -H "Authorization: Bearer \${{ secrets.AUDE_TOKEN }}" \\
            -H "Content-Type: application/json" -d '{"sha":"\${{ github.sha }}"}'`}</pre>
        <p className="mt-3 text-sm text-muted">오류 응답은 <code className="font-mono">{`{"error":"메시지"}`}</code> 형식이며 401(토큰), 403(권한), 404, 429(호출 한도) 상태 코드를 써요.</p>
      </section>
    </Shell>
  );
}
