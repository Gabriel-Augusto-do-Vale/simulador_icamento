import type { Status } from '../types'

const nf = (d: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })
export const kg = (v: number | null | undefined) => (v == null ? '—' : `${nf(0).format(v)} kg`)
export const m = (v: number | null | undefined, d = 2) => (v == null ? '—' : `${nf(d).format(v)} m`)
export const deg = (v: number | null | undefined) => (v == null ? '—' : `${nf(1).format(v)}°`)
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${nf(1).format(v * 100)}%`)
export const dateTime = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export const STATUS: Record<Status, { label: string; color: string; bg: string; text: string; ring: string; hint: string }> = {
  ok: { label: 'Ok', color: '#16a34a', bg: 'bg-green-600', text: 'text-green-700', ring: 'ring-green-200', hint: 'Abaixo de 75% da capacidade da tabela.' },
  near: { label: 'Próximo do limite', color: '#eab308', bg: 'bg-yellow-500', text: 'text-yellow-700', ring: 'ring-yellow-200', hint: 'Entre 75% e 90% da capacidade: içamento crítico, planeje com cuidado.' },
  max: { label: 'No limite máximo', color: '#f97316', bg: 'bg-orange-500', text: 'text-orange-700', ring: 'ring-orange-200', hint: 'Entre 90% e 100% da capacidade: sem margem operacional.' },
  over: { label: 'Ultrapassou o limite', color: '#dc2626', bg: 'bg-red-600', text: 'text-red-700', ring: 'ring-red-200', hint: 'Acima da capacidade da tabela: NÃO execute.' },
  blocked: { label: 'Inviável', color: '#64748b', bg: 'bg-slate-500', text: 'text-slate-600', ring: 'ring-slate-200', hint: 'Posição/configuração fora do que a tabela permite.' },
}

type Th = { near: number; max: number; over: number }
const p0 = (v: number) => `${nf(Number.isInteger(v * 100) ? 0 : 1).format(v * 100)}%`
/** faixa de utilização de cada situação, conforme os limites do projeto */
export function rangeLabel(status: 'ok' | 'near' | 'max' | 'over', th: Th) {
  if (status === 'ok') return `< ${p0(th.near)}`
  if (status === 'near') return `${p0(th.near).replace('%', '')}–${p0(th.max)}`
  if (status === 'max') return `${p0(th.max).replace('%', '')}–${p0(th.over)}`
  return `> ${p0(th.over)}`
}
/** frase explicativa da situação, usando os limites do projeto */
export function statusHint(status: Status, th: Th, collision = false) {
  if (collision) return 'A carga encosta no guindaste: esta posição não é permitida.'
  if (status === 'ok') return `Abaixo de ${p0(th.near)} da capacidade da tabela.`
  if (status === 'near') return `Entre ${p0(th.near)} e ${p0(th.max)} da capacidade: içamento crítico, planeje com cuidado.`
  if (status === 'max') return `Entre ${p0(th.max)} e ${p0(th.over)} da capacidade: sem margem operacional.`
  if (status === 'over') return `Acima de ${p0(th.over)} da capacidade da tabela: NÃO execute.`
  return STATUS.blocked.hint
}
