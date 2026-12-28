"use client";
import { useState, type ReactNode } from "react";
import { Button, Modal } from "./ui";

/** 설정 줄을 담는 상자 */
export const Folds = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">{children}</div>;

/** 설정 목록의 한 줄. 이름과 지금 상태만 보이고, 바꾸는 칸은 버튼을 눌러 여는 창에 있다 */
export function Fold({ title, sub, value, actions, button = "설정", children }: { title: string; sub?: string; /** 지금 상태 (짧게) */ value?: ReactNode; /** 창을 열지 않고 바로 쓰는 스위치 */ actions?: ReactNode; button?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-x-4 px-4 py-4 sm:gap-x-5 sm:px-6 sm:py-5">
      <div className="min-w-0 flex-1"><h2 className="font-bold">{title}</h2>{sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}{value && <p className="mt-1 truncate text-sm font-semibold text-accent sm:hidden">{value}</p>}</div>
      <div className="flex shrink-0 items-center gap-2 max-sm:flex-col max-sm:items-end sm:gap-4">{value && <span className="hidden text-sm text-muted sm:inline">{value}</span>}{actions}{children && <Button variant="ghost" onClick={() => setOpen(true)}>{button}</Button>}</div>
      {children && <Modal open={open} onClose={() => setOpen(false)} title={title}>{children}</Modal>}
    </div>
  );
}
