import { Fragment, type ReactNode } from "react";

/** AI 답의 간단한 꾸밈만 그린다: **굵게** · `코드` · 목록 · 링크. HTML 은 그대로 글자로 둔다 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<b key={`${key}b${i++}`} className="font-semibold text-white">{t.slice(2, -2)}</b>);
    else if (t.startsWith("`")) out.push(<code key={`${key}c${i++}`} className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[13px]">{t.slice(1, -1)}</code>);
    else out.push(<a key={`${key}a${i++}`} href={t} target="_blank" rel="noopener noreferrer" className="break-all text-[#c4b5fd] underline underline-offset-2">{t}</a>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Md({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const L = list.ordered ? "ol" : "ul";
    blocks.push(<L key={`l${blocks.length}`} className={list.ordered ? "ml-5 list-decimal space-y-1" : "ml-5 list-disc space-y-1 marker:text-white/40"}>{list.items.map((it, i) => <li key={i}>{inline(it, `li${blocks.length}-${i}`)}</li>)}</L>);
    list = null;
  };
  lines.forEach((raw, i) => {
    const ul = /^\s*[-*•]\s+(.*)$/.exec(raw), ol = /^\s*\d+[.)]\s+(.*)$/.exec(raw);
    if (ul || ol) {
      const ordered = !!ol;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((ul ?? ol)![1]!);
      return;
    }
    flush();
    if (!raw.trim()) return;
    const h = /^#{1,4}\s+(.*)$/.exec(raw);
    blocks.push(h ? <p key={`h${i}`} className="font-semibold text-white">{inline(h[1]!, `h${i}`)}</p> : <p key={`p${i}`}>{inline(raw, `p${i}`)}</p>);
  });
  flush();
  return <div className="space-y-2.5 break-words">{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}
