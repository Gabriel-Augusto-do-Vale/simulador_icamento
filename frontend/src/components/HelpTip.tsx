import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface HelpEntry { title: string; body: ReactNode }

/**
 * Botão "?" com explicação do campo. Abre ao passar o mouse (ou focar pelo teclado)
 * e fica fixo ao clicar; fecha ao clicar fora, com Esc ou clicando de novo.
 */
export default function HelpTip({ help, className = '' }: { help: HelpEntry; className?: string }) {
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0, top: 0 })
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  const W = 320

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.min(Math.max(8, r.left - 16), window.innerWidth - W - 8)
    // abre para cima quando não há espaço embaixo
    if (window.innerHeight - r.bottom < 240) setPos({ left, bottom: window.innerHeight - r.top + 8 })
    else setPos({ left, top: r.bottom + 8 })
  }, [])

  const show = () => { place(); setOpen(true) }
  const hide = () => { setOpen(false); setPinned(false) }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!btn.current?.contains(t) && !pop.current?.contains(t)) hide()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    const onMove = () => place()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, place])

  return (
    <>
      <button
        ref={btn} type="button" aria-label={`Ajuda: ${help.title}`} aria-expanded={open} aria-describedby={open ? id : undefined}
        className={`inline-grid h-4 w-4 shrink-0 place-items-center rounded-full border border-slate-300 bg-white align-middle text-[10px] font-bold leading-none text-slate-500 transition hover:border-amber-500 hover:bg-amber-50 hover:text-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${open ? 'border-amber-500 bg-amber-50 text-amber-700' : ''} ${className}`}
        onMouseEnter={show}
        onMouseLeave={() => { if (!pinned) setOpen(false) }}
        onFocus={show}
        onBlur={() => { if (!pinned) setOpen(false) }}
        onClick={e => { e.preventDefault(); e.stopPropagation(); if (pinned) hide(); else { show(); setPinned(true) } }}
      >?</button>
      {open && createPortal(
        <div
          ref={pop} id={id} role="tooltip"
          className="fixed z-[70] rounded-xl bg-slate-900 p-3.5 text-left text-xs leading-relaxed text-slate-200 shadow-xl ring-1 ring-slate-700"
          style={{ width: W, left: pos.left, top: pos.top, bottom: pos.bottom }}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => { if (!pinned) setOpen(false) }}
        >
          <p className="mb-1.5 text-[13px] font-semibold text-white">{help.title}</p>
          <div className="space-y-1.5 [&_b]:font-semibold [&_b]:text-amber-300">{help.body}</div>
        </div>,
        document.body,
      )}
    </>
  )
}
