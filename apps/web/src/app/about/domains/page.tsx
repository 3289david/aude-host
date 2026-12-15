import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { domainPrices } from "@aude/core/registrar";

export const metadata = { title: "Audest Domains", description: "도메인을 사고, DNS와 메일과 보안을 한 화면에서 관리하는 Audest Domains예요." };

const FEATURES = [
  ["DNS 관리", "보통 몇 분 안에 반영돼요."],
  ["네임서버 변경", "원하는 네임서버로 언제든 바꿔요."],
  ["도메인 잠금", "설정 변경과 무단 이전을 막아요."],
  ["DNS 한꺼번에 옮기기", "쓰던 레코드를 한 번에 가져와요."],
  ["서버 IP 숨기기", "방문자에게 서버 주소가 보이지 않아요."],
  ["디도스 공격 막기", "공격을 자동으로 걸러요."],
  ["방화벽", "IP, 나라, 경로로 막아요."],
  ["내 도메인 메일", "hello@내도메인으로 받고 보내요."],
  ["속도와 HTTPS", "인증서와 캐시가 자동으로 켜져요."],
  ["주소 옮기기", "예전 주소를 새 주소로 이어요."],
  ["방문 통계", "방문자와 막은 공격을 봐요."],
  ["접속 확인", "멈추면 메일로 알려 드려요."],
];

export default async function Page() {
  const user = await getUser().catch(() => null);
  const prices = domainPrices();
  return (
    <Shell hero={{ title: "Audest Domains", accent: "도메인을 쉽게 관리해요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <section className="mx-auto max-w-2xl">
          <form action="/domains" className="flex gap-2">
            <label htmlFor="q" className="sr-only">찾을 도메인 이름</label>
            <input id="q" name="q" required minLength={2} placeholder="찾고 싶은 이름을 적어 주세요" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.04] px-6 py-4 outline-none transition focus:border-accent" />
            <button className="shrink-0 rounded-full bg-white px-7 font-bold text-[#05060a] transition hover:-translate-y-px">찾기</button>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">{["com", "kr", "co.kr", "net", "xyz", "shop"].filter((x) => prices[x]).map((x) => <span key={x} className="rounded-full border border-line px-3 py-1"><b>.{x}</b> <span className="text-muted">{prices[x]!.toLocaleString()}원</span></span>)}</div>
          <p className="mt-2 text-center text-xs text-muted">1년 가격이에요. 가진 도메인은 무료로 연결해요.</p>
          <div className="mt-6 text-center"><a href="/domains" className="text-sm font-semibold text-[#c4b5fd] hover:text-white">{user ? "내 도메인 관리하기 →" : "가진 도메인 연결하기 →"}</a></div>
        </section>
        <section id="features" className="scroll-mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">모두 무료로 써요</h2>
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
