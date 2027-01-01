import { launchState } from "@aude/core/launch";

/** 시작 버튼 글자: 체험 기간에는 서버를 못 만드니 "미리 가입하기"로 바꾼다 */
export async function StartText({ children, early = "미리 가입하기" }: { children: React.ReactNode; early?: string }) {
  return <>{(await launchState()).open ? children : early}</>;
}
