import { Shell } from "@/components/Shell";
import { Code, Faq, Grid, LandEnd, LandHero, Pill, Split, Steps, Window, line, solid } from "@/components/Landing";
import { appUrl, apiUrl, docsUrl } from "@aude/core/env";

export const metadata = {
  title: "무료 IPv6",
  description: "서버를 만들면 IPv6 주소가 하나씩 자동으로 생겨요. 봇마다 주소가 따로 있어서 남의 봇 때문에 막히지 않아요.",
};

const BOTS = [["음악 봇", "2001:db8:a1:0:7f3a:91c2:4be0:15d7", "ok"], ["급식 알림 봇", "2001:db8:a1:0:c08e:22d1:9a4f:6b13", "ok"], ["게임 랭킹 봇", "2001:db8:a1:0:3b55:e0a7:1fd9:8c42", "ok"]] as const;

export default function Page() {
  return (
    <Shell bare>
      <LandHero title="봇마다 IPv6 주소를" accent="무료로 하나씩 줘요" text="서버를 만들면 IPv6 주소가 하나씩 자동으로 생겨요. 다른 사람과 주소를 나눠 쓰지 않아요." img="/img/ipv6/hero.webp">
        <div className="flex flex-wrap gap-3"><a href={appUrl("/order")} className={solid}>무료로 시작</a><a href={docsUrl("/ipv6-what")} className={line}>IPv6가 뭐예요?</a></div>
        <p className="mt-5 text-sm text-muted">서버마다 주소 1개 + 무료로 15개 더 · 집 컴퓨터에는 /64 대역</p>
      </LandHero>

      <Split title={<>남의 봇 때문에<br />막히지 않아요</>} text="주소 하나를 여러 봇이 같이 쓰면, 한 봇이 요청을 너무 많이 보냈을 때 모두 함께 막혀요." points={["봇마다 IPv6 주소가 따로 있어요", "디스코드 · 텔레그램으로 보내는 요청이 그 주소로 나가요", "같은 서버에 있는 다른 사람 봇이 막혀도 내 봇은 괜찮아요"]}>
        <Window title="내 봇들" flush>
          <ul className="divide-y divide-white/5 text-sm">{BOTS.map(([n, a]) => <li key={n} className="flex items-center gap-4 px-5 py-4"><span className="min-w-0 flex-1"><span className="block font-bold">{n}</span><span className="block truncate font-mono text-xs text-muted">{a}</span></span><Pill tone="ok">정상</Pill></li>)}</ul>
        </Window>
      </Split>

      <Split flip title={<>주소:포트 말고<br />이름으로 들어와요</>} text="서버를 만들면 이름.mine.pub 주소가 자동으로 붙어요. 따로 할 일이 없어요." points={["마인크래프트는 포트 없이 이름만 넣으면 들어와요", "IPv4와 IPv6로 모두 들어올 수 있어요", "이름은 언제든 바꿀 수 있어요"]}>
        <Window title="서버 주소">
          <div className="space-y-3 font-mono text-sm">
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.05] px-4 py-3"><span className="text-white/40 line-through">203.0.113.7:25565</span><Pill>예전</Pill></div>
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-accent/15 px-4 py-3"><span className="font-bold">myclass.mine.pub</span><Pill tone="brand">자동</Pill></div>
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.05] px-4 py-3"><span>music-bot.mine.pub</span><Pill tone="ok">IPv6</Pill></div>
          </div>
        </Window>
      </Split>

      <Split title={<>집 컴퓨터에도<br />IPv6 대역을 이어요</>} text="통신사가 IPv6를 주지 않아도 괜찮아요. 앱 하나로 집 컴퓨터나 라즈베리파이에 /64 대역을 이어 줘요." points={["설정 파일 하나만 받으면 끝나요", "처음에는 아무도 못 들어오게 막혀 있어요", "열 포트만 골라서 열어요"]}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/ipv6/anywhere.webp" alt="" className="w-full rounded-3xl border border-white/10" loading="lazy" />
      </Split>

      <Split flip title={<>내 프로그램에서<br />주소를 받아요</>} text="API 토큰 하나로 주소를 받고, 돌려주고, 방화벽을 바꿔요." points={["필요할 때 받고 다 쓰면 돌려줘요", "역방향 DNS도 API로 넣어요"]}>
        <Code title="주소 하나 더 받기">{`curl -X POST ${apiUrl("/v1/ipv6")} \\
  -H "Authorization: Bearer $AUDE_TOKEN" \\
  -d '{"action":"allocate","serverId":"..."}'

{"data":{"address":"2001:db8:a1:0:5e1d:...","kind":"api"}}`}</Code>
      </Split>

      <Steps title="이렇게 시작해요" items={[["서버 만들기", "디스코드 봇이든 마인크래프트든 무료 서버를 하나 만들어요.", "/img/ipv6/bots.webp"], ["주소 확인하기", "서버 설정의 IPv6 탭에 내 주소가 벌써 있어요.", "/img/ipv6/firewall.webp"], ["필요하면 더 받기", "버튼 한 번으로 주소를 더 받거나 집 컴퓨터를 이어요.", "/img/ipv6/api.webp"]]} />

      <Grid title="IPv6를 다루는 데 필요한 건 다 있어요" items={[
        ["자동으로 받고 돌려줘요", "서버를 만들면 주소가 생기고, 지우면 돌아가요."],
        ["서버마다 따로", "봇 · 웹 · 게임 서버마다 주소가 하나씩 있어요."],
        ["방화벽", "주소마다 열 포트와 들어올 수 있는 곳을 정해요."],
        ["역방향 DNS", "주소를 이름으로 보이게 해요. 메일 서버에 필요해요."],
        ["AAAA 레코드", "이름.mine.pub에 IPv6 주소가 자동으로 들어가요."],
        ["트래픽 보기", "주소마다 시간별 트래픽과 연결 수를 봐요."],
        ["어디서나 연결", "WireGuard로 집 컴퓨터에 /64 대역을 이어요."],
        ["API", "내 프로그램에서 주소를 받고 바꿔요."],
        ["백업과 되돌리기", "하루에 한 번 설정을 저장하고 언제든 되돌려요."],
      ]} />

      <Faq items={[
        ["정말 무료예요?", "네. 서버마다 주소 1개가 자동으로 생기고, 15개까지 더 받아도 돈을 내지 않아요. 집 컴퓨터 연결도 3개까지 무료예요."],
        ["이제 429가 절대 안 나요?", "디스코드와 텔레그램은 봇마다 정한 속도 제한이 있어서, 한 봇이 너무 빨리 보내면 429가 나요. 이건 주소와 상관없어요. 대신 같은 주소를 쓰던 다른 사람 봇 때문에 내 봇까지 막히는 일은 없어요."],
        ["코드를 바꿔야 해요?", "아니요. 서버 안에 IPv6가 이미 들어 있어서 요청이 알아서 IPv6로 나가요. 서버 콘솔에서 curl -6 ifconfig.co 를 치면 내 주소가 나와요."],
        ["IPv6가 없는 사람도 들어올 수 있어요?", "네. 이름.mine.pub 주소에는 IPv4와 IPv6가 함께 들어 있어서 누구나 들어와요."],
        ["우리 집 인터넷은 IPv6가 안 돼요.", "어디서나 연결은 IPv4로 이어져요. 그래서 IPv6가 없는 집에서도 IPv6 대역을 쓸 수 있어요."],
        ["나쁜 일에 쓰면 어떻게 되나요?", "스팸, 공격, 남의 서비스 규칙을 피해 가는 데 쓰면 주소와 서버를 바로 멈춰요."],
      ]} />
      <LandEnd title="내 봇에 주소를 달아 보세요"><a href={appUrl("/order")} className={solid}>무료로 시작</a><a href={docsUrl("/ipv6-bots")} className={line}>봇 가이드</a></LandEnd>
    </Shell>
  );
}
