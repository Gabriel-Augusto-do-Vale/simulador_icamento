import { useEffect, useId, useState } from 'react'
import HelpTip, { type HelpEntry } from './HelpTip'

/**
 * Campo numérico que aceita vírgula ou ponto e só aplica valores válidos.
 * - normal: valores fora de min/max são limitados à faixa;
 * - strict: valores fora da faixa NÃO são aplicados (mostra o erro e mantém o último válido);
 * - onClear: apagar o campo aplica "sem valor" (null).
 */
export default function NumberField({ label, value, onChange, unit, min, max, step = 0.1, disabled, decimals = 2, help, big, placeholder, strict, onClear, required }: {
  label: string; value: number | null; onChange: (v: number) => void; unit?: string; min?: number; max?: number
  step?: number; disabled?: boolean; decimals?: number; help?: HelpEntry; big?: boolean; placeholder?: string
  strict?: boolean; onClear?: () => void; required?: boolean
}) {
  const id = useId()
  const fmt = (v: number | null) => (v == null ? '' : String(Math.round(v * 10 ** decimals) / 10 ** decimals).replace('.', ','))
  const [text, setText] = useState(fmt(value))
  const [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setText(fmt(value)) }, [value, focused]) // eslint-disable-line react-hooks/exhaustive-deps

  const parse = (s: string) => {
    // "7.500" em campo inteiro = sete mil e quinhentos (padrão brasileiro); "7,5" ou "7.5" = sete e meio
    const stripDots = s.includes(',') || decimals === 0
    const n = Number(s.replace(/\s/g, '').replace(/\./g, stripDots ? '' : '.').replace(',', '.'))
    return Number.isFinite(n) && s.trim() !== '' ? n : null
  }
  const outOfRange = (n: number) => (min != null && n < min) || (max != null && n > max)
  const commit = (s: string) => {
    if (s.trim() === '') { onClear?.(); return }
    let n = parse(s)
    if (n == null) return
    if (strict) { if (outOfRange(n)) return }
    else {
      if (min != null) n = Math.max(min, n)
      if (max != null) n = Math.min(max, n)
    }
    onChange(n)
  }
  const parsed = parse(text)
  const invalid = text.trim() !== '' && (parsed == null ? focused : strict && outOfRange(parsed))
  const missing = required && !disabled && value == null && text.trim() === ''
  const nf = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: decimals })

  return (
    <div>
      <div className="mb-1 flex items-center gap-1.5">
        <label htmlFor={id} className="label !mb-0">{label}</label>
        {help && <HelpTip help={help} />}
      </div>
      <div className="relative">
        <input
          id={id}
          className={`input pr-10 ${big ? '!py-2.5 text-lg font-semibold' : ''} ${invalid ? '!border-red-400 !ring-red-100' : ''} ${missing ? '!border-amber-500 bg-amber-50' : ''}`}
          inputMode="decimal" disabled={disabled} value={text} placeholder={placeholder}
          aria-invalid={invalid || undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); commit(text) }}
          onChange={e => { setText(e.target.value); commit(e.target.value) }}
          onKeyDown={e => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const cur = parse(text) ?? value ?? (min ?? 0)
              const n = cur + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1)
              const v = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(n * 1000) / 1000))
              setText(fmt(v)); onChange(v)
            }
          }}
        />
        {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{unit}</span>}
      </div>
      {invalid && strict && parsed != null && (
        <p className="mt-1 text-xs text-red-600">Fora da faixa: informe entre {nf(min ?? -Infinity)} e {nf(max ?? Infinity)}{unit ? ` ${unit}` : ''}.</p>
      )}
    </div>
  )
}
