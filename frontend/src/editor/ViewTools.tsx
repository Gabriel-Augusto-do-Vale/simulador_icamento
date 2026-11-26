import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowDownToLine, Box, Maximize, MoveLeft, MoveRight, Truck, Undo2 } from 'lucide-react'
import type { ViewName } from './Scene3D'

const VIEWS: { id: ViewName; label: string; icon: typeof Box; title: string }[] = [
  { id: 'front', label: 'Frente', icon: Truck, title: 'Vista de frente (olhando a cabine)' },
  { id: 'back', label: 'Trás', icon: Undo2, title: 'Vista de trás' },
  { id: 'left', label: 'Esquerda', icon: MoveLeft, title: 'Vista lateral esquerda' },
  { id: 'right', label: 'Direita', icon: MoveRight, title: 'Vista lateral direita' },
  { id: 'top', label: 'Topo', icon: ArrowDownToLine, title: 'Vista de cima' },
  { id: 'iso', label: '45°', icon: Box, title: 'Vista isométrica (45°)' },
  { id: 'fit', label: 'Enquadrar', icon: Maximize, title: 'Enquadrar guindaste e carga' },
]
export const setView = (v: ViewName) => window.dispatchEvent(new CustomEvent('scene:view', { detail: v }))

/** barra de vistas padrão, no canto da cena */
export function ViewBar() {
  return (
    <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-4rem)] flex-wrap gap-1 rounded-lg bg-white/90 p-1 shadow backdrop-blur" role="toolbar" aria-label="Vistas da cena">
      {VIEWS.map(v => (
        <button key={v.id} type="button" title={v.title} onClick={() => setView(v.id)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-amber-100 hover:text-amber-800">
          <v.icon size={13} /><span className="hidden sm:inline">{v.label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Seletor de orientação aberto com a BARRA DE ESPAÇO (como no SolidWorks):
 * aparece onde o mouse está, sobre a cena; clicar numa vista move a câmera.
 */
export function ViewPalette({ area }: { area: RefObject<HTMLElement | null> }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const mouse = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top } }
    const leave = () => { mouse.current = null }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPos(null); return }
      if (e.code !== 'Space' || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(t.tagName))) return
      e.preventDefault()
      setPos(p => {
        if (p) return null
        const r = el.getBoundingClientRect()
        const m = mouse.current ?? { x: r.width / 2, y: r.height / 2 }
        return { x: Math.min(Math.max(m.x, 120), r.width - 120), y: Math.min(Math.max(m.y, 110), r.height - 110) }
      })
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave)
    window.addEventListener('keydown', key)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); window.removeEventListener('keydown', key) }
  }, [area])
  if (!pos) return null
  return (
    <>
      <div className="absolute inset-0 z-20" onPointerDown={() => setPos(null)} />
      <div className="absolute z-30 w-[220px] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-2 shadow-xl ring-1 ring-slate-300" style={{ left: pos.x, top: pos.y }} role="dialog" aria-label="Orientação da vista">
        <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Orientação da vista</p>
        <div className="grid grid-cols-3 gap-1">
          {VIEWS.map(v => (
            <button key={v.id} type="button" title={v.title} onClick={() => { setView(v.id); setPos(null) }}
              className={`flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 transition hover:bg-amber-100 hover:text-amber-800 hover:ring-amber-300 ${v.id === 'fit' ? 'col-span-3 flex-row justify-center' : ''}`}>
              <v.icon size={16} />{v.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 px-1 text-[10px] text-slate-400">Espaço ou Esc fecha</p>
      </div>
    </>
  )
}
