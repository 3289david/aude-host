import "server-only";
import { HttpError, bad } from "./http";

/** core 함수의 오류를 화면에 보여 줄 오류로 */
export const run = async <T,>(fn: () => Promise<T>): Promise<T> => {
  try { return await fn(); } catch (e) { if (e instanceof HttpError) throw e; const m = e instanceof Error ? e.message : "실패했어요."; throw m === "찾을 수 없어요." || (e as { status?: number }).status === 404 ? new HttpError(404, "찾을 수 없어요.") : bad(m); }
};
