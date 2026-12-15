export type Locale = "ko" | "en";

const dict = {
  ko: {
    "nav.dashboard": "대시보드", "nav.order": "주문", "nav.points": "포인트", "nav.support": "고객지원", "nav.presets": "프리셋", "nav.sites": "서버 주소", "nav.blog": "블로그", "nav.docs": "연동", "nav.account": "계정", "nav.admin": "관리자", "nav.login": "로그인", "nav.register": "회원가입", "nav.logout": "로그아웃",
    "hero.title": "서버, 봇, 웹사이트.\n한 곳에서.", "hero.sub": "몇 초면 만들고, 웹에서 관리합니다.", "hero.cta": "시작", "hero.pricing": "요금",
    "landing.products": "상품", "landing.features": "기능", "landing.plans": "요금제", "landing.noPlans": "요금제 준비 중입니다.", "landing.perMonth": "/30일", "landing.free": "무료",
    "auth.email": "이메일", "auth.password": "비밀번호", "auth.name": "이름", "auth.login": "로그인", "auth.register": "가입하기", "auth.withDiscord": "디스코드로 계속하기", "auth.forgot": "비밀번호를 잊으셨나요?", "auth.noAccount": "계정이 없으신가요?", "auth.hasAccount": "이미 계정이 있으신가요?", "auth.totp": "2단계 인증 코드", "auth.agree": "약관에 동의합니다",
    "footer.terms": "이용약관", "footer.refund": "환불정책", "footer.fair": "공정이용정책", "footer.privacy": "개인정보처리방침",
  },
  en: {
    "nav.dashboard": "Dashboard", "nav.order": "Order", "nav.points": "Points", "nav.support": "Support", "nav.presets": "Presets", "nav.sites": "Addresses", "nav.blog": "Blog", "nav.docs": "API Docs", "nav.account": "Account", "nav.admin": "Admin", "nav.login": "Log in", "nav.register": "Sign up", "nav.logout": "Log out",
    "hero.title": "Servers, bots, websites.\nOne place.", "hero.sub": "Create in seconds. Manage on the web.", "hero.cta": "Get started", "hero.pricing": "See pricing",
    "landing.products": "Products", "landing.features": "Included with every server", "landing.plans": "Plans", "landing.noPlans": "No plans have been published yet.", "landing.perMonth": "/30 days", "landing.free": "Free",
    "auth.email": "Email", "auth.password": "Password", "auth.name": "Name", "auth.login": "Log in", "auth.register": "Create account", "auth.withDiscord": "Continue with Discord", "auth.forgot": "Forgot password?", "auth.noAccount": "No account?", "auth.hasAccount": "Already have an account?", "auth.totp": "2FA code", "auth.agree": "I agree to the Terms and Privacy Policy",
    "footer.terms": "Terms", "footer.refund": "Refund Policy", "footer.fair": "Fair Use", "footer.privacy": "Privacy",
  },
} as const;

export type Key = keyof (typeof dict)["ko"];
export function tr(locale: Locale, key: Key): string {
  return dict[locale]?.[key] ?? dict.ko[key];
}
