"use client";
import { useEffect, useRef, useState } from "react";
import { api, fingerprint } from "@/lib/api";
import { Modal, Button, toast } from "./ui";

type Qr = { id: string; poll: string; number: string; image: string };
/** 로그인한 휴대폰으로 QR 을 찍어 이 컴퓨터를 로그인시킨다 */
export function QrLogin({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [qr, setQr] = useState<Qr | null>(null), [over, setOver] = useState(""), [n, setN] = useState(0);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    if (!open) return;
    let alive = true, timer: ReturnType<typeof setTimeout>;
    setQr(null); setOver("");
    api<Qr>("/api/auth/qr", { method: "POST" }).then((q) => {
      if (!alive) return;
      setQr(q);
      const tick = async () => {
        const r = await api<{ status: string }>("/api/auth/qr", { method: "PUT", body: { id: q.id, poll: q.poll, fingerprint: await fingerprint() } }).catch((e: Error) => ({ status: "ERROR", e }));
        if (!alive) return;
        if (r.status === "DONE") return done.current();
        if (r.status !== "PENDING") { if ("e" in r) toast.err(r.e); return setOver(r.status === "DENIED" ? "휴대폰에서 취소했어요." : "QR 이 만료됐어요."); }
        timer = setTimeout(() => void tick(), 2000);
      };
      timer = setTimeout(() => void tick(), 2000);
    }).catch((e) => { toast.err(e); setOver("QR 을 만들지 못했어요."); });
    return () => { alive = false; clearTimeout(timer); };
  }, [open, n]);
  return (
    <Modal open={open} onClose={onClose} title="QR 로 로그인">
      <div className="grid place-items-center gap-4 text-center">
        {over ? <><p role="status" className="text-sm">{over}</p><Button onClick={() => setN(n + 1)}>QR 새로 만들기</Button></> : qr ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.image} alt="로그인 QR 코드" width={220} height={220} className="rounded-2xl bg-white p-2" />
            <div><div className="text-xs text-muted">휴대폰에 적을 숫자</div><div className="text-4xl font-black tracking-widest">{qr.number}</div></div>
            <p className="max-w-sm text-sm text-muted">Audest에 로그인한 휴대폰의 카메라로 QR 을 찍고, 위 숫자를 적으면 이 컴퓨터가 로그인돼요. 2분 동안 쓸 수 있어요.</p>
          </>
        ) : <div className="skeleton h-[220px] w-[220px]" />}
      </div>
    </Modal>
  );
}
