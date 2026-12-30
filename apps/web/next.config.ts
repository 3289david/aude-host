import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// 개발 중 같은 와이파이의 다른 기기(휴대폰 등)에서 이 PC 의 IP 로 열 수 있게
const lanIps = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i!.address);

const config: NextConfig = {
  transpilePackages: ["@aude/core", "@aude/db"],
  serverExternalPackages: ["postgres", "mysql2", "ws", "nodemailer"],
  poweredByHeader: false,
  // 메일 첨부 파일(20MB)이 proxy.ts 를 지나며 잘리지 않게
  experimental: { proxyClientMaxBodySize: "26mb" },
  // 브라우저 콘솔을 개발 로그 파일(.next/dev/logs)로 옮겨 적지 않는다: 그 파일이 바뀔 때마다 개발 서버가 다시 빌드해서 화면이 끝없이 새로 고쳐졌다
  logging: { browserToTerminal: false },
  allowedDevOrigins: lanIps,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // 마크 지도는 우리 지도 화면(/map/…, 서버 › 월드 탭) 안의 iframe 으로 연다. DENY 면 지도가 빈 칸이 된다
      { source: "/api/map/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default config;
