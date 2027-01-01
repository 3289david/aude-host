import { launchState } from "@aude/core/launch";

/** 아래쪽 안내 한 줄: 체험 기간에는 첫 달 무료를, 혜택이 꺼져 있으면 미리 가입만 알린다 */
export async function StartLine({ children }: { children: React.ReactNode }) {
  const { open, gift } = await launchState();
  return <>{open ? children : gift ? "지금 가입하면 첫 달이 무료예요. 혜택은 서버가 열리면 바로 쓸 수 있어요." : "미리 가입해 두면 서버가 열릴 때 바로 시작할 수 있어요."}</>;
}

/** 시작 버튼 글자: 체험 기간에는 서버를 못 만드니 "미리 가입하기"로 바꾼다 */
export async function StartText({ children }: { children: React.ReactNode }) {
  return <>{(await launchState()).open ? children : "미리 가입하기"}</>;
}
