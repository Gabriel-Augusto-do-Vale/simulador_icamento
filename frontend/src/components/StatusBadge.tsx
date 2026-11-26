import type { Status } from '../types'
import { STATUS } from '../lib/format'

export default function StatusBadge({ status, label, size = 'sm' }: { status: Status; label?: string; size?: 'sm' | 'lg' }) {
  const s = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold text-white ${s.bg} ${size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-white/90" />{label ?? s.label}
    </span>
  )
}
