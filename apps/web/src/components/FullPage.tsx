"use client";
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 랜딩을 "따로따로인 페이지"처럼 보여준다.
 * 스크롤(휠/스와이프/키보드) 한 번에 다음 페이지로 워프해서 넘어간다.
 * 페이지 안 내용이 화면보다 길면 먼저 그 안에서 스크롤하고, 끝에 닿으면 다음 페이지로 넘어간다.
 */
const DURATION = 1200;

export function FullPage({ children, labels }: { children: ReactNode; labels: string[] }) {
  const pages = Children.toArray(children);
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const lock = useRef(false);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const wheelAcc = useRef(0);
  const indexRef = useRef(0);

  const go = useCallback((next: number) => {
    const cur = indexRef.current;
    if (lock.current || next === cur || next < 0 || next >= pages.length) return;
    lock.current = true;
    const dir = next > cur ? 1 : -1;
    setPrev({ i: cur, dir });
    setIndex(next); indexRef.current = next;
    const el = refs.current[next];
    if (el) el.scrollTop = dir === 1 ? 0 : el.scrollHeight;
    window.dispatchEvent(new CustomEvent("warp-burst"));
    window.setTimeout(() => { setPrev(null); lock.current = false; }, DURATION);
  }, [pages.length]);

  // 페이지 안 스크롤이 끝까지 갔는지
  const atEdge = (dir: 1 | -1) => {
    const el = refs.current[indexRef.current];
    if (!el) return true;
    return dir === 1 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2 : el.scrollTop <= 2;
  };

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("fp-mode");
    if (location.hash.length > 1) { const i = refs.current.findIndex((el) => el?.querySelector(`#${CSS.escape(decodeURIComponent(location.hash.slice(1)))}`)); if (i > 0) go(i); }
    const onWheel = (e: WheelEvent) => {
      const dir = e.deltaY > 0 ? 1 : -1;
      if (!atEdge(dir)) { wheelAcc.current = 0; return; } // 페이지 안에서 스크롤
      e.preventDefault();
      if (lock.current) return;
      wheelAcc.current += e.deltaY;
      if (Math.abs(wheelAcc.current) > 40) { wheelAcc.current = 0; go(indexRef.current + dir); }
    };
    let touchY = 0;
    const onTouchStart = (e: TouchEvent) => { touchY = e.touches[0]!.clientY; };
    const onTouchEnd = (e: TouchEvent) => {
      const dy = touchY - e.changedTouches[0]!.clientY;
      if (Math.abs(dy) < 60) return;
      const dir = dy > 0 ? 1 : -1;
      if (atEdge(dir)) go(indexRef.current + dir);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.("input,textarea,select")) return;
      if (["ArrowDown", "PageDown", " "].includes(e.key) && atEdge(1)) { e.preventDefault(); go(indexRef.current + 1); }
      if (["ArrowUp", "PageUp"].includes(e.key) && atEdge(-1)) { e.preventDefault(); go(indexRef.current - 1); }
      if (e.key === "Home") go(0);
      if (e.key === "End") go(pages.length - 1);
    };
    // "#plans" 같은 링크는 그 페이지로 이동
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = a.getAttribute("href")!.slice(1);
      const i = refs.current.findIndex((el) => el?.querySelector(`#${CSS.escape(id)}`));
      if (i >= 0) { e.preventDefault(); go(i); }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      html.classList.remove("fp-mode");
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [go, pages.length]);

  return (
    <div className="fp-root">
      {pages.map((p, i) => {
        const state = i === index ? (prev ? (prev.dir === 1 ? "fp-in-next" : "fp-in-prev") : "fp-active") : prev && i === prev.i ? (prev.dir === 1 ? "fp-out-next" : "fp-out-prev") : "fp-hidden";
        return (
          <div key={i} ref={(el) => { refs.current[i] = el; }} className={`fp-page ${state} ${i === index ? "is-current" : ""}`} aria-hidden={i !== index} inert={i !== index} role="group" aria-label={labels[i]}>
            {p}
          </div>
        );
      })}
    </div>
  );
}
