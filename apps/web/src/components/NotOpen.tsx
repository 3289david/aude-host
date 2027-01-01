import Link from "next/link";
import { OPEN_MAX_KRW } from "@aude/core/launch";
import { FloatArt } from "./Motion";

/** 체험 기간의 주문 화면: 가입은 끝났고 서버는 아직 */
export function NotOpen({ phone }: { /** 휴대폰 인증을 마쳤는지 */ phone: boolean }) {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-line bg-white/[0.03] p-7 text-center md:p-10">
      <FloatArt src="/img/order/free.webp" className="mx-auto h-28 w-28" />
      <h1 className="mt-4 break-keep text-2xl font-extrabold md:text-3xl">서버는 아직 만들 수 없어요</h1>
      <p className="mt-3 break-keep text-white/80">지금은 체험 기간이라 가입만 받고 있어요. 서버가 열리면 첫 유료 서버({OPEN_MAX_KRW.toLocaleString("ko-KR")}원 이하)를 1개월 무료로 쓸 수 있어요.</p>
      {phone ? <p className="mt-5 font-bold text-[#a3e68c]">가입과 인증을 모두 마쳤어요.</p>
        : <><p className="mt-5 text-sm text-muted">1개월 무료를 받으려면 휴대폰 인증이 필요해요.</p><Link href="/account" className="mt-3 inline-block rounded-full bg-white px-7 py-3 font-bold text-[#05060a]">휴대폰 인증하기</Link></>}
      <div className="mt-5"><Link href="/trial" className="text-sm font-semibold text-muted hover:text-white">체험 기간 안내 보기</Link></div>
    </section>
  );
}
