import { Shell } from "@/components/Shell";
import { Code, Faq, Grid, LandEnd, LandHero, Pill, Split, Window, line, solid } from "@/components/Landing";
import { STORAGE_PRICE as P } from "@aude/core/s3/price";
import { docsUrl } from "@aude/core/env";
import { Price } from "./Price";
import { Samples } from "./Samples";

export const metadata = { title: "S3 Storage", description: `AWS S3와 호환되는 파일 저장소예요. ${P.freeGb}GB까지 무료이고 그다음은 1GB에 한 달 ${P.perGb}원이에요.` };

const FILES = [["photos", "", "폴더"], ["intro.mp4", "1.2GB", "78"], ["menu.webp", "214KB", ""], ["backup-12-16.tar.gz", "8.4GB", ""], ["index.html", "6KB", ""]] as const;

export default function Page() {
  return (
    <Shell bare>
      <LandHero title="파일을 담아 두는" accent="S3 호환 저장소" text="쓰던 도구와 코드를 주소만 바꿔서 그대로 써요." img="/img/domains/bucket.webp">
        <div className="flex flex-wrap gap-3"><a href="/storage" className={solid}>무료로 시작</a><a href={docsUrl("/storage")} className={line}>개발 문서</a></div>
        <p className="mt-5 text-sm text-muted">{P.freeGb}GB 무료, 그다음은 1GB에 한 달 {P.perGb}원</p>
      </LandHero>

      <section id="api" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-14 md:py-20">
        <h2 className="reveal text-center text-3xl font-extrabold tracking-tight md:text-[2.6rem]">주소만 바꾸면 돼요</h2>
        <Samples />
      </section>
      <Split title={<>큰 파일도<br />끊기지 않고 올려요</>} points={["용량 제한이 없어요", "나눠 올리고 끊긴 곳부터 이어요", "폴더째 끌어다 놓을 수 있어요"]}>
        <Window title="my-files" flush>
          <ul className="divide-y divide-white/5 text-sm">{FILES.map(([n, s, x]) => <li key={n} className="px-5 py-3.5"><div className="flex items-center gap-4"><span className={`min-w-0 flex-1 truncate ${x === "폴더" ? "font-bold text-[#b9a5ff]" : "font-semibold"}`}>{n}</span><span className="text-muted">{s}</span></div>{x === "78" && <div className="mt-2.5 flex items-center gap-3"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><i className="block h-full w-[78%] rounded-full bg-accent" /></span><span className="text-xs tabular-nums text-muted">78%</span></div>}</li>)}</ul>
        </Window>
      </Split>
      <Split flip title={<>올린 파일로<br />사이트를 열어요</>} text="index.html을 올리고 내 도메인을 고르면 끝나요." points={["HTTPS 주소가 자동으로 생겨요", "React, Vue로 만든 사이트도 열려요"]}>
        <Window title="https://www.example.com">
          <div className="rounded-2xl bg-[radial-gradient(90%_140%_at_0%_0%,rgba(139,107,255,.45),transparent)] p-6"><div className="text-2xl font-extrabold">우리 동네 빵집</div><div className="mt-1 text-sm text-white/70">아침 8시에 문을 열어요</div><div className="mt-6 grid grid-cols-3 gap-2">{["from-[#f0b37e] to-[#a8562f]", "from-[#e9d7a4] to-[#b98a3c]", "from-[#d8a0a0] to-[#8c4242]"].map((g) => <span key={g} className={`h-20 rounded-xl bg-gradient-to-br ${g}`} />)}</div></div>
        </Window>
      </Split>
      <Split title={<>필요한 사람에게만<br />보여 줘요</>} points={["시간이 지나면 닫히는 링크를 만들어요", "키마다 쓸 수 있는 저장소를 정해요", "읽기만 되는 키도 만들 수 있어요"]}>
        <Window title="액세스 키" flush>
          <ul className="divide-y divide-white/5 text-sm">{[["백업 서버", "my-backup", "읽기 · 쓰기"], ["홈페이지", "photos", "읽기만"], ["내 컴퓨터", "모든 저장소", "읽기 · 쓰기"]].map(([a, b, c]) => <li key={a} className="flex items-center gap-4 px-5 py-4"><span className="min-w-0 flex-1"><span className="block font-bold">{a}</span><span className="text-muted">{b}</span></span><Pill tone={c === "읽기만" ? "muted" : "brand"}>{c}</Pill></li>)}</ul>
        </Window>
      </Split>
      <div className="mx-auto max-w-6xl px-5 py-10"><Price /></div>
      <Grid title="이렇게 쓰고 있어요" items={[["서버 백업", "매일 올리고 오래된 것은 자동으로 지워요."], ["사이트의 사진과 영상", "공개로 켜면 주소로 바로 보여요."], ["앱의 업로드 파일", "브라우저에서 저장소로 바로 올려요."]]} />
      <div className="mx-auto max-w-4xl px-5"><Code title="매일 백업하기">{`tar -czf - /srv/data | aws s3 cp - s3://my-backup/$(date +%F).tar.gz`}</Code></div>
      <Faq items={[["용량 제한이 있나요?", "없어요. 쓴 만큼만 내요."], ["파일을 받을 때도 돈을 내나요?", "아니요. 받기와 요청은 무료예요."], ["요금은 어떻게 내나요?", `하루에 한 번 포인트로 내요. 포인트가 모자라도 ${P.graceDays}일 동안은 그대로 쓸 수 있고, 그 뒤에도 파일은 지우지 않아요.`], ["AWS에서 옮겨 올 수 있나요?", "네. rclone으로 두 저장소를 이어서 한 번에 복사할 수 있어요."], ["지운 파일을 되살릴 수 있나요?", "아니요. 버전 관리가 없어서 지우거나 덮어쓴 파일은 되살릴 수 없어요. 중요한 파일은 다른 곳에도 한 벌 더 두세요."]]} />
      <LandEnd title="첫 파일을 올려 보세요"><a href="/storage" className={solid}>무료로 시작</a><a href={docsUrl("/storage-api")} className={line}>지원하는 API</a></LandEnd>
    </Shell>
  );
}
