export const LotusLogo = ({ className = "w-8 h-8", style }: { className?: string, style?: React.CSSProperties }) => (
  <svg viewBox="0 0 100 100" className={className} style={{ filter: 'drop-shadow(0 4px 3px rgb(0 0 0 / 0.07)) drop-shadow(0 2px 2px rgb(0 0 0 / 0.06))', ...style }}>
    <path d="M50 95 C 0 85, -10 45, 20 45 C 30 55, 40 75, 50 95 Z" fill="#2e7d32" />
    <path d="M50 95 C 100 85, 110 45, 80 45 C 70 55, 60 75, 50 95 Z" fill="#4caf50" />
    <path d="M50 95 C 10 85, 10 35, 35 30 C 40 55, 45 75, 50 95 Z" fill="#66bb6a" />
    <path d="M50 95 C 90 85, 90 35, 65 30 C 60 55, 55 75, 50 95 Z" fill="#81c784" />
    <path d="M50 95 C 25 85, 25 25, 50 15 C 75 25, 75 85, 50 95 Z" fill="#a5d6a7" />
  </svg>
);
