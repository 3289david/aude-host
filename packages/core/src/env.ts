// 환경변수 접근 헬퍼. 필요한 시점에만 검사해서 빌드 단계에서 실패하지 않게 한다.
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 이(가) 설정되지 않았어요.`);
  return v;
}

export function envOpt(name: string, fallback?: string): string | undefined {
  return process.env[name] ?? fallback;
}

export const APP_NAME = "Audest Hosting";

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return base + path;
}
