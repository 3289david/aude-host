import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { domainPrices } from "@aude/core/registrar";

export const metadata = { title: "Audest Domains", description: "도메인을 사고, DNS와 메일과 보안을 한 화면에서 관리하는 Audest Domains예요." };

const FEATURES = [
  ["DNS 관리", "레코드를 바로 넣고 고쳐요. 바꾼 내용은 보통 몇 분 안에 반영돼요."],
  ["네임서버 변경", "Audest 네임서버를 쓰거나, 원하는 네임서버로 언제든 바꿀 수 있어요."],
  ["도메인 잠금", "설정을 잠가 실수를 막고, 다른 업체로 몰래 옮겨 가지 못하게 해요."],
  ["DNS 한꺼번에 옮기기", "지금 쓰는 레코드를 가져오거나 파일로 넣고 받을 수 있어요."],
  ["서버 IP 숨기기", "프록시를 켜면 방문자에게 진짜 서버 주소가 보이지 않아요."],
  ["디도스 공격 막기", "공격을 자동으로 걸러요. 심할 때는 공격 대응 모드를 켤 수 있어요."],
  ["방화벽", "IP, 나라, 경로로 막거나 확인 화면을 보여 줘요."],
  ["내 도메인 메일", "hello@내도메인으로 온 메일을 Gmail이나 네이버로 받고, 그 주소로 보낼 수도 있어요."],
  ["속도와 HTTPS", "보안 인증서가 자동으로 붙고, 캐시와 압축으로 사이트가 빨라져요."],
  ["주소 옮기기", "옛날 주소로 들어온 사람을 새 주소로 보내요."],
  ["방문 통계", "요청 수, 방문자, 막은 공격, 나라별 접속을 볼 수 있어요."],
  ["접속 확인", "5분마다 사이트를 확인하고, 안 열리면 메일로 알려 드려요."],
];

export default async function Page() {
  const user = await getUser().catch(() => null);
  const prices = domainPrices();
  return (
    <Shell hero={{ title: "Audest Domains", accent: "도메인을 사고 한 화면에서 관리할 수 있어요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <section className="mx-auto max-w-2xl">
          <form action="/domains" className="flex gap-2">
            <label htmlFor="q" className="sr-only">찾을 도메인 이름</label>
            <input id="q" name="q" required minLength={2} placeholder="찾고 싶은 이름을 적어 주세요" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.04] px-6 py-4 outline-none transition focus:border-accent" />
            <button className="shrink-0 rounded-full bg-white px-7 font-bold text-[#05060a] transition hover:-translate-y-px">찾기</button>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">{["com", "kr", "co.kr", "net", "xyz", "shop"].filter((x) => prices[x]).map((x) => <span key={x} className="rounded-full border border-line px-3 py-1"><b>.{x}</b> <span className="text-muted">{prices[x]!.toLocaleString()}원</span></span>)}</div>
          <p className="mt-2 text-center text-xs text-muted">1년 가격이에요. 이미 가진 도메인은 무료로 연결할 수 있어요.</p>
          <div className="mt-6 text-center"><a href="/domains" className="text-sm font-semibold text-[#c4b5fd] hover:text-white">{user ? "내 도메인 관리하기 →" : "가진 도메인 연결하기 →"}</a></div>
        </section>
        <section id="features" className="scroll-mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">연결하면 이런 기능을 쓸 수 있어요</h2>
          <div className="stagger mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{FEATURES.map(([t, d]) => <div key={t} className="rounded-3xl border border-line bg-white/[0.03] p-6"><h3 className="text-lg font-bold">{t}</h3><p className="mt-1 text-sm text-muted">{d}</p></div>)}</div>
        </section>
        <section id="connect" className="mx-auto max-w-3xl scroll-mt-24">
          <h2 className="text-center text-2xl font-extrabold">다른 곳에서 산 도메인도 쓸 수 있어요</h2>
          <ol className="mt-6 space-y-3 text-sm">{["Audest Domains에 도메인 이름을 넣어요.", "도메인을 산 곳에서 네임서버를 화면에 나온 두 주소로 바꿔요.", "연결이 끝나면 메일로 쓰던 레코드(MX)까지 들어 있는지 확인해요."].map((x, i) => <li key={x} className="flex gap-3 rounded-2xl border border-line p-4"><b className="text-[#c4b5fd]">{i + 1}</b>{x}</li>)}</ol>
        </section>
      </div>
    </Shell>
  );
}
