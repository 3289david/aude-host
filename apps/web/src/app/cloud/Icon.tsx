const P: Record<string, React.ReactNode> = {
  box: <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="m3 7.5 9 4.5 9-4.5M12 12v9" /></>,
  db: <><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2.5" /></>,
  key: <><circle cx="8" cy="15" r="4.5" /><path d="m11.5 11.5 8-8M16 7l3 3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  queue: <><rect x="3" y="4" width="18" height="4.5" rx="1.5" /><rect x="3" y="10" width="13" height="4.5" rx="1.5" /><rect x="3" y="16" width="8" height="4.5" rx="1.5" /></>,
  pulse: <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />,
  list: <path d="M4 6h16M4 11h11M4 16h16M4 21h8" />,
};
export const CloudIcon = ({ name, className = "h-6 w-6" }: { name: string; className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{P[name]}</svg>;
