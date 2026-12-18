import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui";
import { TopLoader } from "@/components/TopLoader";
import { getLocale } from "@/lib/locale";

const DEMO = () => process.env.DEMO_MODE === "true";

// 데모는 실제 서비스와 헷갈리지 않게 제목에 '데모'를 붙이고 검색에 나오지 않게 한다 (실행할 때 읽도록 함수로)
export async function generateMetadata(): Promise<Metadata> {
  return DEMO() ? { ...metadata, title: { default: "Audest 데모", template: "%s | Audest 데모" }, robots: { index: false, follow: false } } : metadata;
}

const metadata: Metadata = {
  title: { default: "Audest", template: "%s | Audest" },
  description: "마인크래프트, 디스코드/텔레그램 봇, 게임 서버, 애플리케이션 호스팅 - Audest",
  // 링크를 디스코드 · 카톡 등에 붙였을 때 뜨는 미리보기
  metadataBase: new URL(process.env.MARKETING_URL || process.env.APP_URL || "https://audest.kr"),
  openGraph: { siteName: "Audest", locale: "ko_KR", type: "website", images: [{ url: "/og/default.png", width: 1200, height: 630, alt: "Audest" }] },
  twitter: { card: "summary_large_image", images: ["/og/default.png"] },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css" />
        {process.env.NEXT_PUBLIC_ADSENSE_CLIENT && <script async src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${process.env.NEXT_PUBLIC_ADSENSE_CLIENT}`} crossOrigin="anonymous" />}
      </head>
      <body className="min-h-screen antialiased">
        <TopLoader />
        {DEMO() && (
          <div className="sticky top-0 z-[60] bg-[#f5b301] px-4 py-1.5 text-center text-[13px] font-bold text-[#1a1300]">
            체험용 데모예요. 실제 결제는 되지 않고, 만든 서버와 데이터는 지워질 수 있어요.
          </div>
        )}
        {children}
        <Toaster />
      </body>
    </html>
  );
}
