import { useId } from "react";

/** Aude 로고: 보라색 A + 기울어진 고리 + 반짝이는 별 (app/icon.svg 와 같은 모양, 배경 없음) */
export function Logo({ size = 24 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="4 4 56 56" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d8c8ff" /><stop offset=".55" stopColor="#8b6bff" /><stop offset="1" stopColor="#4a2be6" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#5a36f0" /><stop offset=".6" stopColor="#9f86ff" /><stop offset="1" stopColor="#e2d6ff" />
        </linearGradient>
      </defs>
      <g transform="rotate(-17 33 38)"><ellipse cx="33" cy="38" rx="25" ry="7" fill="none" stroke={`url(#${id}r)`} strokeWidth="3.2" opacity=".9" /></g>
      <path d="M12 50 L27.6 17.6 Q29.4 14 33 14 H34.6 Q38.2 14 40 17.6 L55.6 50 H46.4 L35.6 27.4 Q33.8 24 32 27.4 L21.2 50 Z" fill={`url(#${id}a)`} />
      <g transform="rotate(-17 33 38)"><path d="M8 38 A25 7 0 0 0 58 38" fill="none" stroke={`url(#${id}r)`} strokeWidth="3.6" strokeLinecap="round" /></g>
      <path d="M51.5 7.5 Q52.4 12.6 57.5 13.5 Q52.4 14.4 51.5 19.5 Q50.6 14.4 45.5 13.5 Q50.6 12.6 51.5 7.5 Z" fill="#9d80ff" />
    </svg>
  );
}
