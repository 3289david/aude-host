import type { ReactNode } from "react";
import { CodeBox } from "./CodeBox";

/** 제목을 주소로: "## 1. 저장소 만들기" → "저장소-만들기" */
const idOf = (t: string) => t.replace(/^\d+\.\s+/, "").replace(/[`*]/g, "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
/** 목차에 넣을 큰 제목들 */
export function headings(text: string) {
  let code = false;
  return text.split("\n").flatMap((l) => { if (l.startsWith("```")) code = !code; const m = !code && /^## (.+)$/.exec(l); return m ? [{ id: idOf(m[1]!), text: m[1]!.replace(/^\d+\.\s+/, "").replace(/[`*]/g, "") }] : []; });
}

/**
 * 안전한 최소 마크다운 렌더러. HTML 은 그대로 텍스트로 출력.
 * 지원: 제목(#·##·###), 목록, 코드블록, 인용(> 팁 상자), 이미지 ![](/img/..), 구분선(---), 굵게, 인라인 코드, 링크
 */
function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\))/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(<strong key={`${key}-${i++}`} className="font-bold text-white">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={`${key}-${i++}`} className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.88em] text-[#cbbcff]">{tok.slice(1, -1)}</code>);
    else { const lm = /\[([^\]]+)\]\(([^)]+)\)/.exec(tok)!; out.push(<a key={`${key}-${i++}`} href={lm[2]} className="font-semibold text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent" rel="noreferrer">{lm[1]}</a>); }
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

const BLOCK_START = /^(#{1,3} |```|>|!\[|---\s*$|\||\s*([-*]|\d+\.) )/;

export function Markdown({ text, size = "base" }: { text: string; size?: "base" | "lg" }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  const lg = size === "lg";
  let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (l.startsWith("```")) {
      const lang = l.slice(3).trim();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) code.push(lines[i++]!);
      i++;
      blocks.push(<CodeBox key={k++} lang={lang} code={code.join("\n")} />);
    } else if (/^#{1,3} /.test(l)) {
      const lvl = l.match(/^#+/)![0].length, body = l.slice(lvl + 1);
      const num = /^(\d+)\.\s+(.*)$/.exec(body);
      if (lvl <= 2) {
        blocks.push(
          <h2 key={k++} id={idOf(body)} className={lg ? "mb-4 mt-14 scroll-mt-24 flex items-center gap-3 text-2xl font-extrabold tracking-tight text-white md:text-3xl" : "mb-3 mt-12 scroll-mt-24 flex items-center gap-3 text-xl font-bold text-white"}>
            {num ? <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-[#c4b2ff] text-base font-extrabold text-[#0b0a14]">{num[1]}</span> : <span className="h-7 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-accent to-[#c4b2ff]" />}
            <span>{inline(num ? num[2]! : body, `h${k}`)}</span>
          </h2>,
        );
      } else blocks.push(<h3 key={k++} className="mb-2 mt-8 text-lg font-bold text-white">{inline(body, `h${k}`)}</h3>);
      i++;
    } else if (l.startsWith(">")) {
      const q: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) q.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push(
        <aside key={k++} className="my-7 flex gap-4 rounded-2xl border border-accent/30 bg-accent/[0.08] p-5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/20 text-sm font-extrabold text-accent">!</span>
          <div className="leading-7 text-[#e2ddff]">{inline(q.join(" "), `q${k}`)}</div>
        </aside>,
      );
    } else if (/^!\[[^\]]*\]\((\/[^)\s]*|https?:\/\/[^)\s]+)\)\s*$/.test(l)) {
      const [, alt, src] = /^!\[([^\]]*)\]\(([^)]+)\)/.exec(l)!;
      blocks.push(
        <figure key={k++} className="my-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src={src} alt={alt} className="w-full rounded-3xl border border-line object-cover" />
          {alt && <figcaption className="mt-3 text-center text-sm text-muted">{alt}</figcaption>}
        </figure>,
      );
      i++;
    } else if (/^\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1]!)) {
      // 표: | a | b | 다음 줄 |---|---|
      const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(l);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i]!)) rows.push(cells(lines[i++]!));
      blocks.push(
        <div key={k++} className="my-6 overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[0.04] text-white"><tr>{head.map((h, j) => <th key={j} className="whitespace-nowrap px-4 py-3 font-semibold">{inline(h, `th${k}${j}`)}</th>)}</tr></thead>
            <tbody className="divide-y divide-line text-[#d6d3e8]">{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j} className="px-4 py-3 align-top leading-6">{inline(c, `td${k}${ri}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if (/^---\s*$/.test(l)) {
      blocks.push(<hr key={k++} className="my-10 border-0 border-t border-line" />);
      i++;
    } else if (/^\s*([-*]|\d+\.) /.test(l)) {
      const items: string[] = [];
      const ordered = /^\s*\d+\./.test(l);
      while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i]!)) items.push(lines[i++]!.replace(/^\s*([-*]|\d+\.) /, ""));
      blocks.push(
        <ul key={k++} className="my-5 space-y-2.5">
          {items.map((it, j) => (
            <li key={j} className="flex gap-3 leading-7">
              {ordered ? <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/20 text-xs font-bold text-accent">{j + 1}</span> : <span className="mt-[0.7rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
              <span>{inline(it, `l${k}-${j}`)}</span>
            </li>
          ))}
        </ul>,
      );
    } else if (l.trim() === "") { i++; }
    else {
      const para: string[] = [];
      while (i < lines.length && lines[i]!.trim() !== "" && !BLOCK_START.test(lines[i]!)) para.push(lines[i++]!);
      blocks.push(<p key={k++} className={lg ? "my-5 leading-8" : "my-3 leading-7"}>{inline(para.join(" "), `p${k}`)}</p>);
    }
  }
  return <div className={lg ? "text-[17px] text-[#cfd2dc]" : "text-[15px] text-[#d4d7df]"}>{blocks}</div>;
}
