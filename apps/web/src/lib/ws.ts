import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { atLeast, myWorkspaces, personalWorkspace, type WorkspaceRole } from "@aude/core/workspaces";
import { forbidden } from "./http";

export const WS_COOKIE = "aude_ws";
export type Ws = { id: string; name: string; personal: boolean; role: string };
/** 고를 수 있는 워크스페이스와 지금 고른 것. 서버와 도메인은 모두 이 안에서 만들고 본다. 계약한 회사는 기업 화면에서 따로 쓴다 */
export const workspaces = cache(async (userId: string): Promise<{ now: Ws; list: Ws[]; /** 이번 로그인에서 고른 적이 있는지 */ chosen: boolean }> => {
  const me = await personalWorkspace(userId), list: Ws[] = [{ id: me.id, name: me.name, personal: true, role: "OWNER" }, ...(await myWorkspaces(userId)).filter((w) => w.plan !== "ENTERPRISE" || !process.env.BUSINESS_DASH_URL).map((w) => ({ id: w.id, name: w.name, personal: false, role: w.role }))];
  const want = (await cookies()).get(WS_COOKIE)?.value, hit = list.find((w) => w.id === want); return { now: hit ?? list[0]!, list, chosen: !!hit };
});
/** 새로 만들 것을 넣을 곳. 개인용이면 null */
export const wsForNew = async (userId: string) => { const { now } = await workspaces(userId); return now.personal ? null : now.id; };

/** 지금 고른 워크스페이스의 S3 Storage. 보기는 누구나, 바꾸기는 멤버부터, 키 · 버킷 지우기는 관리자부터 */
export async function storageSpace(userId: string, need: "view" | "write" | "admin" = "view") {
  const { now } = await workspaces(userId);
  if (!now.personal && need !== "view" && !atLeast(now.role as WorkspaceRole, need === "admin" ? "ADMIN" : "MEMBER")) throw forbidden(need === "admin" ? "워크스페이스 관리자만 할 수 있어요." : "보기만 할 수 있는 역할이에요.");
  return { space: { userId, ws: now.personal ? null : now.id }, ws: now };
}
