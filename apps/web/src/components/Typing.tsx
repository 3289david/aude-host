"use client";
import { useEffect, useState } from "react";

export function Typing({ words, className = "" }: { words: string[]; className?: string }) {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(words[0]!.length); return; }
    const w = words[i];
    let ms = del ? 35 : 85;
    if (!del && n === w.length) ms = 1600;
    if (del && n === 0) ms = 350;
    const id = setTimeout(() => {
      if (!del && n === w.length) setDel(true);
      else if (del && n === 0) { setDel(false); setI((i + 1) % words.length); }
      else setN(n + (del ? -1 : 1));
    }, ms);
    return () => clearTimeout(id);
  }, [n, del, i, words]);
  return <><span className="sr-only">{words[0]}</span><span aria-hidden="true" className={className}>{words[i].slice(0, n)}<span className="caret" /></span></>;
}
