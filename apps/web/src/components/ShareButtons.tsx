"use client";
import { useEffect, useState } from "react";
import { copyText } from "@/lib/copy";
import { cx, toast } from "@/components/ui";

/** 공유 버튼: 휴대폰은 기본 공유창(카톡 · 디스코드 등), 그 밖엔 링크 복사 · X · 페이스북 */
export function ShareButtons({ url, text, className, big }: { url: string; text: string; className?: string; big?: boolean }) {
  const [copied, setCopied] = useState(false);
  // 주소 · 공유창 지원 여부는 브라우저에서만 알 수 있어서, 화면이 뜬 뒤에 채운다 (서버 화면과 어긋나지 않게)
  const [full, setFull] = useState(url);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setFull(url.startsWith("http") ? url : location.origin + url); setCanShare("share" in navigator); }, [url]);
  const copy = async () => {
    if (await copyText(full)) { setCopied(true); setTimeout(() => setCopied(false), 1600); } else toast.err("복사하지 못했어요.");
  };
  const native = async () => {
    try { await navigator.share({ title: text, text, url: full }); } catch { /* 닫음 */ }
  };
  const btn = cx("inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.04] font-semibold transition hover:border-accent hover:text-white", big ? "px-5 py-3 text-[15px]" : "px-4 py-2 text-sm");
  const x = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(full)}`;
  const fb = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(full)}`;
  return (
    <div className={cx("flex flex-wrap items-center gap-2", className)}>
      <button onClick={() => void copy()} className={cx(btn, copied && "border-ok text-ok")}>{copied ? "복사했어요" : "링크 복사"}</button>
      {canShare && <button onClick={() => void native()} className={btn}>공유하기</button>}
      <a href={x} target="_blank" rel="noopener noreferrer" className={btn}>X</a>
      <a href={fb} target="_blank" rel="noopener noreferrer" className={btn}>페이스북</a>
    </div>
  );
}
