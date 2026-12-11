/** 브라우저 이름 · 기기 (User-Agent 를 사람이 읽는 말로) */
export function device(ua: string | null): { browser: string; os: string; mobile: boolean } {
  const s = ua ?? "";
  const browser = /Edg\//.test(s) ? "Edge" : /Whale\//.test(s) ? "웨일" : /SamsungBrowser/.test(s) ? "삼성 인터넷" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : /Discordbot|bot/i.test(s) ? "봇" : "알 수 없는 브라우저";
  const os = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "알 수 없는 기기";
  return { browser, os, mobile: /Mobile|iPhone|Android/.test(s) };
}

/** 메일에 쓸 한 줄: "Chrome · Windows" */
export const deviceLine = (ua: string | null) => { const d = device(ua); return `${d.browser} · ${d.os}`; };
