"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { ko } from "./ko";
import { Button, Card, Input, Field, Select, Textarea, Toggle, Table, Modal, Loading, useApi, useAction, ask } from "@/components/ui";

export type FieldDef = { name: string; label: string; type?: "text" | "number" | "bool" | "textarea" | "json" | "select" | "date" | "list"; options?: string[]; hint?: string };
type Row = Record<string, unknown> & { id?: string; key?: string };

const fmt = (v: unknown, f: FieldDef) => {
  if (v === null || v === undefined) return "-";
  if (f.type === "bool") return v ? "예" : "아니오";
  if (f.type === "date") return dt(v as string);
  if (f.type === "json") return JSON.stringify(v).slice(0, 60);
  if (f.type === "select") return ko(String(v));
  if (Array.isArray(v)) return v.join(", ");
  return String(v).slice(0, 80);
};

const toInput = (v: unknown, f: FieldDef) => {
  if (v === null || v === undefined) return f.type === "bool" ? false : "";
  if (f.type === "json") return JSON.stringify(v, null, 2);
  if (f.type === "date") return new Date(v as string).toISOString().slice(0, 16);
  if (f.type === "list" && Array.isArray(v)) return v.join(f.name === "options" ? "\n" : ",");
  return v;
};

/** 관리자 단순 CRUD 테이블 */
export function Resource({ res, title, fields, columns, pk = "id" }: { res: string; title: string; fields: FieldDef[]; columns?: string[]; pk?: string }) {
  const list = useApi<Row[]>(`/api/admin/r/${res}`);
  const [edit, setEdit] = useState<{ id: string | null; data: Record<string, unknown> } | null>(null);
  const { busy, run } = useAction();
  const cols = fields.filter((f) => (columns ? columns.includes(f.name) : f.type !== "textarea" && f.type !== "json"));
  const blank = () => Object.fromEntries(fields.map((f) => [f.name, f.type === "bool" ? (f.name === "active" || f.name === "enabled") : f.type === "select" ? f.options?.[0] ?? "" : f.type === "json" ? "{}" : ""]));

  const save = () => run("save", async () => {
    const body: Record<string, unknown> = {};
    for (const f of fields) {
      const v = edit!.data[f.name];
      if (f.type === "number") body[f.name] = v === "" ? null : Number(v);
      else if (f.type === "date") body[f.name] = v === "" ? null : new Date(String(v)).toISOString();
      else body[f.name] = v;
    }
    if (edit!.id) await api(`/api/admin/r/${res}/${encodeURIComponent(edit!.id)}`, { method: "PUT", body });
    else await api(`/api/admin/r/${res}`, { body });
    setEdit(null);
    await list.reload();
  }, "저장했어요.");

  return (
    <Card title={title} actions={<Button size="sm" onClick={() => setEdit({ id: null, data: blank() })}>추가</Button>}>
      {!list.data ? <Loading error={list.error} /> : (
        <Table head={[...cols.map((c) => c.label), ""]} rows={list.data.map((r) => [
          ...cols.map((c) => <span key={c.name} className="text-xs">{fmt(r[c.name], c)}</span>),
          <span key="a" className="flex justify-end gap-2 text-xs">
            <button className="text-brand2" onClick={() => setEdit({ id: String(r[pk]), data: Object.fromEntries(fields.map((f) => [f.name, toInput(r[f.name], f)])) })}>수정</button>
            <button className="text-bad" onClick={async () => { if (await ask.confirm("지울까요?")) void run("del", async () => { await api(`/api/admin/r/${res}/${encodeURIComponent(String(r[pk]))}`, { method: "DELETE" }); await list.reload(); }); }}>삭제</button>
          </span>,
        ])} />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`${title} ${edit?.id ? "수정" : "추가"}`}>
        {edit && <div className="space-y-3">
          {fields.map((f) => {
            const v = edit.data[f.name];
            const set = (nv: unknown) => setEdit({ ...edit, data: { ...edit.data, [f.name]: nv } });
            return (
              <Field key={f.name} label={f.label} hint={f.hint}>
                {f.type === "bool" ? <Toggle checked={!!v} onChange={set} label="" />
                  : f.type === "select" ? <Select value={String(v ?? "")} onChange={(e) => set(e.target.value)}>{f.options!.map((o) => <option key={o} value={o}>{ko(o)}</option>)}</Select>
                  : f.type === "textarea" || f.type === "json" || (f.type === "list" && f.name === "options") ? <Textarea rows={f.type === "textarea" ? 10 : 5} value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
                  : <Input type={f.type === "number" ? "number" : f.type === "date" ? "datetime-local" : "text"} value={String(v ?? "")} onChange={(e) => set(e.target.value)} />}
              </Field>
            );
          })}
          <Button loading={busy === "save"} onClick={save}>저장</Button>
        </div>}
      </Modal>
    </Card>
  );
}
