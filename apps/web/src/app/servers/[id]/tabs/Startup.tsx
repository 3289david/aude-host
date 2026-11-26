"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, Input, Field, Select, Loading, useApi, useAction } from "@/components/ui";
import type { TabProps } from "../types";

type V = { name: string; description: string; env_variable: string; server_value: string; default_value: string; is_editable: boolean; rules: string };
type St = { variables: V[]; meta: { startup_command: string; docker_images: Record<string, string> } };

export function Startup({ s }: TabProps) {
  const st = useApi<St>(`/api/servers/${s.id}/startup`);
  const paper = useApi<{ versions: string[] }>(s.category === "MINECRAFT" ? `/api/servers/${s.id}/mc/paper` : null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [image, setImage] = useState("");
  const [custom, setCustom] = useState("");
  const [pv, setPv] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { if (st.data) setVals(Object.fromEntries(st.data.variables.map((v) => [v.env_variable, v.server_value ?? ""]))); }, [st.data]);
  if (!st.data) return <Loading error={st.error} />;
  const changed = Object.fromEntries(Object.entries(vals).filter(([k, v]) => st.data!.variables.find((x) => x.env_variable === k)?.server_value !== v));

  return (
    <div className="space-y-5">
      <Card title="시작 명령"><code className="block break-all rounded bg-panel2 p-3 font-mono text-xs">{st.data.meta.startup_command}</code></Card>
      <Card title="Docker 이미지 / 런타임 버전">
        <div className="flex gap-2">
          <Select value={image} onChange={(e) => setImage(e.target.value)}><option value="">선택...</option>{Object.entries(st.data.meta.docker_images).map(([label, img]) => <option key={img} value={img}>{label}</option>)}</Select>
          <Button disabled={!image} loading={busy === "img"} onClick={() => run("img", () => api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: image } }), "이미지를 바꿨습니다. 재시작하세요.")}>적용</Button>
        </div>
        {s.egg?.allowCustomImage && (
          <div className="mt-4 flex gap-2">
            <Input placeholder="사용자 지정 이미지, 예: ghcr.io/me/app:latest" value={custom} onChange={(e) => setCustom(e.target.value)} className="font-mono" />
            <Button disabled={!custom} loading={busy === "custom"} onClick={() => run("custom", () => api(`/api/servers/${s.id}/custom-image`, { method: "PUT", body: { image: custom } }), "사용자 지정 이미지를 적용했습니다.")}>적용</Button>
          </div>
        )}
      </Card>
      {s.category === "MINECRAFT" && paper.data && (
        <Card title="Paper 서버 jar 설치">
          <div className="flex gap-2">
            <Select value={pv} onChange={(e) => setPv(e.target.value)}><option value="">버전 선택</option>{[...paper.data.versions].reverse().map((v) => <option key={v}>{v}</option>)}</Select>
            <Button disabled={!pv} loading={busy === "paper"} onClick={() => run("paper", () => api(`/api/servers/${s.id}/mc/paper`, { body: { version: pv } }), "최신 Paper 빌드를 server.jar 로 받았습니다.")}>설치</Button>
          </div>
        </Card>
      )}
      <Card title="변수" actions={<Button size="sm" disabled={!Object.keys(changed).length} loading={busy === "vars"} onClick={() => run("vars", async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { variables: changed } }); await st.reload(); }, "저장했습니다.")}>저장</Button>}>
        <div className="grid gap-4 md:grid-cols-2">
          {st.data.variables.map((v) => (
            <Field key={v.env_variable} label={`${v.name} (${v.env_variable})`} hint={<>{v.description}<span className="block font-mono">{v.rules}</span></>}>
              <Input value={vals[v.env_variable] ?? ""} disabled={!v.is_editable} type={/TOKEN|SECRET|PASSWORD/.test(v.env_variable) ? "password" : "text"} onChange={(e) => setVals({ ...vals, [v.env_variable]: e.target.value })} />
            </Field>
          ))}
        </div>
      </Card>
    </div>
  );
}
