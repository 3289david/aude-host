import { Shell } from "@/components/Shell";
import { InviteAccept } from "./InviteAccept";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Shell hero={{ title: "서버 팀 초대", accent: "함께 관리해요." }}><InviteAccept params={params} /></Shell>;
}
