import { Shell } from "@/components/Shell";
import { TransferAccept } from "./TransferAccept";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return <Shell hero={{ title: "서버 소유권 받기", accent: "이제 내 서버." }}><TransferAccept params={params} /></Shell>;
}
