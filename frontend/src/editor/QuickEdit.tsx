import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Package, Truck, X } from 'lucide-react'
import { CraneFields, LoadFields, PositionFields } from './InputPanel'
import { useEditor } from './store'

/**
 * Janelinha de edição rápida: abre ao clicar no guindaste ou na carga, perto do ponto clicado,
 * com os mesmos campos do painel lateral (as alterações valem na hora).
 */
export default function QuickEdit({ area }: { area: RefObject<HTMLElement | null> }) {
  const editing = useEditor(s => s.editing)
  const readOnly = useEditor(s => s.readOnly)
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = area.current, b = box.current
    if (!editing || !el || !b) { setPos(null); return }
    const r = el.getBoundingClientRect()
    const w = b.offsetWidth, h = b.offsetHeight
    let left = editing.x - r.left + 16
    if (left + w > r.width - 8) left = editing.x - r.left - w - 16   // sem espaço à direita: abre à esquerda
    left = Math.min(Math.max(8, left), Math.max(8, r.width - w - 8))
    const top = Math.min(Math.max(8, editing.y - r.top - 40), Math.max(8, r.height - h - 8))
    setPos({ left, top })
  }, [editing, area])

  useEffect(() => {
    if (!editing) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') useEditor.getState().setEditing(null) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [editing])

  if (!editing) return null
  const crane = editing.kind === 'crane'
  return (
    <div ref={box} role="dialog" aria-label={crane ? 'Editar guindaste' : 'Editar carga'} data-testid="quick-edit"
      className="absolute z-20 flex max-h-[calc(100%-16px)] w-[300px] max-w-[calc(100%-16px)] flex-col rounded-xl bg-white text-sm shadow-xl ring-1 ring-slate-300"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      onPointerDown={e => e.stopPropagation()}>
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <span className="text-amber-600">{crane ? <Truck size={16} /> : <Package size={16} />}</span>
        <h2 className="font-semibold text-slate-800">{crane ? 'Guindaste' : 'Carga'}</h2>
        {readOnly && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600">somente visualização</span>}
        <button className="btn-ghost ml-auto !p-1" onClick={() => useEditor.getState().setEditing(null)} aria-label="Fechar"><X size={16} /></button>
      </div>
      <div className="space-y-3 overflow-y-auto p-3">
        {crane ? <CraneFields /> : <><LoadFields /><PositionFields /></>}
      </div>
    </div>
  )
}
