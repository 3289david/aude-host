"use client";
import { Copy } from "./ui";

/** 문서의 코드 상자 */
export function CodeBox({ lang, code }: { lang: string; code: string }) {
  return (
    <div className="my-6 overflow-hidden rounded-2xl border border-line bg-[#0b0a14]">
      <div className="flex items-center justify-between border-b border-line px-5 py-2.5"><span className="font-mono text-xs text-muted">{lang}</span><Copy text={code} /></div>
      <pre className="overflow-auto p-5 font-mono text-sm leading-6 text-[#e4e1ff]">{code}</pre>
    </div>
  );
}
