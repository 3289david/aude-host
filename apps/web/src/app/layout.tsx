import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui";
import { TopLoader } from "@/components/TopLoader";
import { getLocale } from "@/lib/locale";

export const metadata: Metadata = {
  title: { default: "Audest Hosting", template: "%s | Audest Hosting" },
  description: "마인크래프트, 디스코드/텔레그램 봇, 게임 서버, 애플리케이션 호스팅 - Audest Hosting",
  // 링크를 디스코드 · 카톡 등에 붙였을 때 뜨는 미리보기
  metadataBase: new URL(process.env.MARKETING_URL || process.env.APP_URL || "http://localhost:3000"),
  openGraph: { siteName: "Audest Hosting", locale: "ko_KR", type: "website", images: [{ url: "/og/default.png", width: 1200, height: 630, alt: "Audest Hosting" }] },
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
        {children}
        <Toaster />
      </body>
    </html>
  );
}
