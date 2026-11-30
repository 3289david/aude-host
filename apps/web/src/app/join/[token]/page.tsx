import { Join } from "./Join";

export const metadata = { title: "화이트리스트 등록" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Join token={(await params).token} />;
}
