"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Loading } from "@/components/ui";

/** 워크스페이스로 들어가기 */
export function Enter({ id }: { id: string }) {
  const [error, setError] = useState("");
  useEffect(() => { api("/api/workspaces/current", { body: { id } }).then(() => window.location.reload(), (e) => setError(e instanceof Error ? e.message : "들어가지 못했어요.")); }, [id]);
  return <Loading error={error || null} />;
}
