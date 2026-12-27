"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ServerInfo } from "./types";

export const SEEN = (id: string) => `aude-setup-seen-${id}`;
export const REINSTALLED = (id: string) => `aude-reinstalled-${id}`;

/**
 * 처음 만든 서버(하루 안)나 재설치한 서버를 열면 설치 화면(/servers/:id/setup)으로 보낸다.
 * "aude:autosetup" 으로 언제든 다시 열 수 있다.
 */
export function SetupRedirect({ s }: { s: ServerInfo }) {
  const router = useRouter();
  useEffect(() => {
    const go = () => router.push(`/servers/${s.id}/setup`);
    window.addEventListener("aude:autosetup", go);
    const can = s.permissions.settings || s.permissions["files.write"] || s.permissions.ai;
    if (s.status === "ACTIVE" && can) {
      try {
        const fresh = Date.now() - new Date(s.createdAt).getTime() < 86_400_000;
        if ((fresh && !localStorage.getItem(SEEN(s.id))) || localStorage.getItem(REINSTALLED(s.id)) === "1") router.replace(`/servers/${s.id}/setup`);
      } catch { /* 저장소를 못 쓰면 보내지 않는다 */ }
    }
    return () => window.removeEventListener("aude:autosetup", go);
  }, [s.id, s.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
