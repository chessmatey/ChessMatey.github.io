export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="CHECKMATE logo">
      <rect width="64" height="64" rx="14" fill="#121829" />
      <g fill="#1f2a47">
        <rect x="8" y="8" width="16" height="16" />
        <rect x="40" y="8" width="16" height="16" />
        <rect x="24" y="24" width="16" height="16" />
        <rect x="8" y="40" width="16" height="16" />
        <rect x="40" y="40" width="16" height="16" />
      </g>
      <path d="M20 46h24l-3-18 7 6 2-16-9 7-6-10-6 10-9-7 2 16 7-6z" fill="#fbc54a" />
      <rect x="19" y="47" width="26" height="5" rx="2" fill="#f2ad1c" />
    </svg>
  )
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="font-display text-lg font-bold tracking-[0.14em] text-ink-900 dark:text-white">
        CHECK<span className="text-gold-500">MATE</span>
      </span>
    </span>
  )
}
