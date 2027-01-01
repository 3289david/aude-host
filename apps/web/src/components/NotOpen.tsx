import Link from "next/link";
import { OPEN_MAX_KRW } from "@aude/core/launch";
import { FloatArt } from "./Motion";

/** 체험 기간의 주문 화면: 가입은 끝났고 서버는 아직 */
export function NotOpen({ phone, gift }: { /** 첫 달 무료를 받을 사람인지 */ gift: boolean; /** 휴대폰 인증을 마쳤는지 */ phone: boolean }) {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-line bg-white/[0.03] p-7 text-center md:p-10">
      <FloatArt src="/img/order/free.webp" className="mx-auto h-28 w-28" />
      <h1 className="mt-4 break-keep text-2xl font-extrabold md:text-3xl">{gift ? "첫 달은 무료로 쓸 수 있어요" : "서버가 열리면 바로 만들 수 있어요"}</h1>
      {gift && <p className="mt-3 break-keep text-white/80">서버가 열리면 바로 만들 수 있어요. 30일 {OPEN_MAX_KRW.toLocaleString("ko-KR")}원 이하인 첫 유료 서버가 1개월 동안 0원이에요.</p>}
      {phone ? <p className="mt-5 font-bold text-[#a3e68c]">{gift ? "혜택 받을 준비를 모두 마쳤어요." : "준비를 모두 마쳤어요."}</p>
        : <><p className="mt-5 text-sm text-muted">휴대폰만 인증하면 준비가 끝나요.</p><Link href="/account" className="mt-3 inline-block rounded-full bg-white px-7 py-3 font-bold text-[#05060a]">휴대폰 인증하기</Link></>}
      {gift && <div className="mt-5"><Link href="/trial" className="text-sm font-semibold text-muted hover:text-white">혜택 자세히 보기</Link></div>}
    </section>
  );
}
