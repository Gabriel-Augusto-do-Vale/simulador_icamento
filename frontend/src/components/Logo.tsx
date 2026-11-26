export default function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#f59e0b" />
      <path d="M6 26h20M9 26V10l14-4M9 10h14M21 6v10" stroke="#0f172a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <rect x="18.5" y="16" width="5" height="4" rx="0.8" fill="#0f172a" />
    </svg>
  )
}
