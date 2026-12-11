import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Advisor } from "./Advisor";

export const metadata = { title: "AI 서버 상담", description: "하고 싶은 일을 적으면 AI 가 알맞은 서버 종류와 크기, 가격을 골라 드려요." };

export default async function Page() {
  const u = await getUser();
  return (
    <Shell hero={{ title: "AI 서버 상담", accent: "어떤 서버가 맞는지 물어보세요" }}>
      <Advisor loggedIn={!!u} />
    </Shell>
  );
}
