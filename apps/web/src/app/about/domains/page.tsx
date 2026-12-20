import { Shell } from "@/components/Shell";
import { Faq, Grid, LandEnd, LandHero, Pill, Split, Steps, Window, line, solid } from "@/components/Landing";
import { priceTable } from "@aude/core/registrar";

export const metadata = { title: "Audest Domains", description: "도메인을 사고 DNS, 보안, 메일을 한곳에서 관리해요." };

const RECORDS = [["A", "@", "203.0.113.10", true], ["CNAME", "www", "example.com", true], ["A", "play", "203.0.113.24", false], ["MX", "@", "mail.example.com", false], ["TXT", "_dmarc", "v=DMARC1; p=reject", false]] as const;
const BLOCKED = [["막음", "bad", "CN", "/wp-login.php"], ["확인 요청", "warn", "RU", "/admin"], ["막음", "bad", "BR", "/.env"], ["막음", "bad", "US", "/xmlrpc.php"], ["확인 요청", "warn", "VN", "/login"]] as const;

export default async function Page() {
  const prices = Object.fromEntries((await priceTable()).map((x) => [x.tld, x.price.first]));
  return (
    <Shell bare>
      <LandHero title="내 도메인을" accent="쉽게 관리해요" text="사는 것부터 DNS, 보안, 메일까지 한곳에서 해요." img="/img/domains/hero.webp">
        <form action="/domains/new" className="flex max-w-xl gap-2 rounded-2xl border border-white/15 bg-black/40 p-2 pl-5 transition focus-within:border-accent">
          <label htmlFor="q" className="sr-only">찾을 도메인 이름</label>
          <input id="q" name="q" required minLength={2} maxLength={80} autoCapitalize="none" placeholder="mybrand" className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-white/30" />
          <button className="shrink-0 rounded-xl bg-white px-6 py-3 font-bold text-[#05060a] transition hover:bg-white/90">찾기</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm"><span className="text-muted">첫해 가격</span>{["com", "net", "org", "xyz", "shop"].filter((x) => prices[x]).map((x) => <span key={x}><b className="text-[#b9a5ff]">.{x}</b> <span className="text-muted">{prices[x]!.toLocaleString()}원</span></span>)}</div>
      </LandHero>

      <div id="features" className="scroll-mt-20" />
      <Split title={<>DNS를 한눈에<br />보고 고쳐요</>} text="보통 몇 분 안에 반영돼요." points={["쓰던 레코드를 한 번에 가져와요", "프록시를 켜면 서버 IP가 숨겨져요", "Audest 서버는 이름만 고르면 연결돼요"]}>
        <Window title="DNS · example.com" flush>
          <ul className="divide-y divide-white/5 text-sm">{RECORDS.map(([t, n, v, on], i) => <li key={i} className="flex items-center gap-3 px-5 py-3.5"><span className="w-16 shrink-0 rounded-md bg-white/10 py-0.5 text-center font-mono text-xs">{t}</span><span className="w-16 shrink-0 truncate font-mono">{n}</span><span className="min-w-0 flex-1 truncate font-mono text-muted">{v}</span><Pill tone={on ? "ok" : "muted"}>{on ? "IP 숨김" : "그대로"}</Pill></li>)}</ul>
        </Window>
      </Split>
      <Split flip title={<>나쁜 접속은<br />서버에 오기 전에 막아요</>} points={["디도스와 봇을 자동으로 걸러요", "IP, 나라, 경로로 막아요", "막은 기록을 보고 바로 차단해요"]}>
        <Window title="막은 요청 · 최근 하루" flush>
          <ul className="divide-y divide-white/5 text-sm">{BLOCKED.map(([a, tone, c, p], i) => <li key={i} className="flex items-center gap-4 px-5 py-3.5"><span className="w-20 shrink-0"><Pill tone={tone}>{a}</Pill></span><span className="w-7 shrink-0 text-xs text-muted">{c}</span><span className="min-w-0 flex-1 truncate font-mono text-white/80">{p}</span></li>)}</ul>
        </Window>
      </Split>
      <Split title={<>hello@내도메인으로<br />메일을 주고받아요</>} text="메일함이 들어 있어서 따로 가입하지 않아도 돼요." points={["받고, 답장하고, 파일을 붙여요", "Gmail이나 네이버로 넘겨받을 수 있어요"]}>
        <Window title="메일 · hello@example.com" flush>
          <ul className="divide-y divide-white/5">{[["김", "견적을 받아 보고 싶어요", "안녕하세요, 홈페이지를 보고 연락드려요.", true], ["이", "주문 확인 부탁드려요", "어제 넣은 주문이 잘 들어갔나요?", true], ["박", "Re: 이번 주 일정", "네, 목요일 오후에 뵐게요.", false]].map(([a, t, d, n]) => <li key={String(t)} className="flex items-center gap-4 px-5 py-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/25 font-bold text-[#cbbcff]">{a}</span><span className="min-w-0 flex-1"><span className={`block truncate ${n ? "font-bold" : "text-white/80"}`}>{t}</span><span className="block truncate text-sm text-muted">{d}</span></span>{n && <i className="h-2 w-2 shrink-0 rounded-full bg-accent" />}</li>)}</ul>
        </Window>
      </Split>
      <Grid title="이런 기능도 들어 있어요" items={[["예비 서버", "서버가 멈추면 다른 서버로 자동으로 넘겨요."], ["AI 도우미", "하고 싶은 일을 말하면 설정을 준비해 줘요."], ["DNS 백업", "바꾸기 전 모습이 남아서 언제든 되돌려요."], ["비슷한 도메인 찾기", "내 이름을 흉내 낸 도메인을 찾아요."], ["이상 알림", "네임서버가 바뀌거나 인증서가 끝나기 전에 알려 드려요."], ["사이트와 메일 점검", "보안, 속도, 메일 설정을 한 번에 확인해요."], ["크롤러 조절", "구글, 네이버, AI 로봇을 하나씩 허용하고 막아요."], ["속도 재기", "휴대폰과 PC에서 얼마나 빨리 열리는지 점수로 봐요."], ["포트 바꾸기", "방문자가 포트를 적지 않아도 이어 줘요."], ["캐시", "저장할 시간을 정하고 폴더째 비워요."], ["주소 이어 주기", "예전 주소로 와도 새 주소로 보내요."], ["도메인 잠금", "설정 변경과 무단 이전을 막아요."], ["DNSSEC", "가짜 주소로 빼돌리는 공격을 막아요."], ["방문 통계", "방문자와 나라, 막은 공격을 봐요."], ["상태 확인", "사이트가 멈추면 메일로 알려 드려요."]]} />
      <Steps id="connect" title="가진 도메인도 연결해요" items={[["주인인지 확인해요", "TXT나 CNAME 레코드, 이메일 중에서 골라요.", "/img/domains/verify.webp"], ["DNS를 옮겨요", "쓰던 레코드를 찾아서 가져와요.", "/img/domains/dns.webp"], ["네임서버를 바꿔요", "하루 안에 연결되고 공격도 막아요.", "/img/domains/shield.webp"]]} />
      <Faq items={[["가진 도메인을 연결하는 데 돈이 드나요?", "아니요. DNS, 보안, 메일까지 무료로 쓸 수 있어요."], ["사면 바로 쓸 수 있나요?", "결제하면 등록을 시작해요. 1~2 영업일 안에 끝나고 메일로 알려 드려요."], ["할인이 있나요?", "2년이나 2개부터 2%, 3년이나 3개부터 4%, 5년이나 5개부터 7% 할인돼요. 두 할인 중에서 큰 것 하나가 적용돼요."], ["연장 요금은 얼마인가요?", "도메인을 고를 때 첫해 가격 옆에 함께 나와요. 자동 연장을 켜면 만료 전에 포인트로 연장해요."], ["다른 업체로 옮길 수 있나요?", "산 지 60일이 지나면 옮길 수 있어요. 이전 잠금을 끄고 인증 코드를 받으면 돼요."], ["네임서버를 바꿀 수 있나요?", "산 도메인은 원하는 네임서버로 언제든 바꿀 수 있어요."]]} />
      <LandEnd title="이름부터 찾아보세요"><a href="/domains/new" className={solid}>도메인 사기</a><a href="/domains" className={line}>가진 도메인 연결</a></LandEnd>
    </Shell>
  );
}
