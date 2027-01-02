"use client";
import { useState } from "react";
import { cx } from "@/components/ui";

export function NoticeRow({ text, href, k, home }: { text: string; href: string; k: string; home?: boolean }) {
  const [off, setOff] = useState(false);
  if (off) return null;
  // 문구를 고치면 k 가 바뀌어서 닫은 사람에게도 다시 보인다
  const close = () => { document.cookie = `aude_notice=${k}; path=/; max-age=7776000; samesite=lax`; setOff(true); };
  return (
    <div role="status" className={cx("flex items-center rounded-2xl border text-sm", home ? "mx-auto mt-6 w-fit max-w-full border-white/15 bg-[#05060a]/80 backdrop-blur" : "mb-6 border-line bg-white/[0.03]")}>
      <a href={href} {...(home ? {} : { target: "_blank", rel: "noopener noreferrer" })} className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-4 text-left text-white/85 transition hover:text-white">
        <b className="shrink-0 text-accent">공지</b><span className="line-clamp-2 min-w-0 break-keep sm:line-clamp-1">{text}</span>
      </a>
      <button type="button" onClick={close} aria-label="공지 닫기" className="grid h-10 w-10 shrink-0 place-items-center text-muted transition hover:text-white"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
  );
}
