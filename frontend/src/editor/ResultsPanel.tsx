import { AlertTriangle, Info, XCircle } from 'lucide-react'
import { STATUS, deg, kg, m, pct, rangeLabel, statusHint } from '../lib/format'
import { useEditor } from './store'
import HelpTip, { type HelpEntry } from '../components/HelpTip'
import { HELP } from '../lib/help'
import type { Scene, SimResult } from '../types'

export default function ResultsPanel() {
  const result = useEditor(s => s.result)
  const scene = useEditor(s => s.scene)
  const model = useEditor(s => s.model)
  if (!result) return <div className="p-6 text-sm text-slate-400">Calculando…</div>
  const st = STATUS[result.status]

  return (
    <div className="space-y-4 p-4 text-sm">
      <div className={`overflow-hidden rounded-xl ring-1 ${st.ring}`}>
        <div className={`${st.bg} px-4 py-3 text-white`}>
          <p className="text-xs font-medium uppercase tracking-wider text-white/80">Situação da carga</p>
          <p className="text-2xl font-bold leading-tight" data-testid="status-label">{st.label}</p>
        </div>
        <div className="relative bg-white px-3 pb-3 pt-2">
          <div className="absolute right-3 top-2"><HelpTip help={HELP.medidor} /></div>
          <Gauge value={result.utilization} th={result.thresholds} />
          <p className="mt-1 text-center text-xs text-slate-500">{statusHint(result.status, result.thresholds, result.collisions.length > 0)}</p>
        </div>
      </div>

      {result.reasons.map(r => (
        <div key={r} className="flex gap-2 rounded-lg bg-red-50 p-3 text-red-800"><XCircle size={18} className="mt-0.5 shrink-0" /><span>{r}</span></div>
      ))}

      <div className="grid grid-cols-2 gap-2">
        <Stat help={HELP.cargaEfetiva} label="Carga efetiva" value={kg(result.effective_load_kg)} sub={`${kg(result.load_kg)} + gancho ${kg(result.hook_kg)}${result.rigging_kg ? ` + acess. ${kg(result.rigging_kg)}` : ''}`} />
        <Stat help={HELP.capacidade} label="Capacidade (tabela)" value={kg(result.capacity_kg)} sub={tableRef(result)} />
        <Stat help={HELP.margem} label="Margem" value={kg(result.margin_kg)} tone={result.margin_kg != null && result.margin_kg < 0 ? 'bad' : undefined} />
        <Stat help={HELP.cargaMax} label="Carga máx. aqui" value={kg(result.max_payload_kg)} sub="descontando gancho e acessórios" />
        <Stat help={HELP.raioRes} label="Raio" value={m(result.radius_m)} sub={result.sector_label} />
        <Stat help={HELP.giroRes} label="Ângulo de giro" value={deg(result.slew_angle_deg)} sub="0° = frente do caminhão" />
        <Stat help={HELP.lancaRes} label="Lança" value={m(result.boom_length_m, 1)} sub={result.boom_angle_deg != null ? `ângulo ${deg(result.boom_angle_deg)}` : undefined} />
        <Stat help={HELP.ganchoRes} label="Altura do gancho" value={m(result.hook_height_available_m)} sub={`necessária ${m(result.required_hook_height_m)}`}
          tone={result.hook_height_available_m != null && result.hook_height_available_m < result.required_hook_height_m ? 'bad' : undefined} />
      </div>

      <div className="card p-3">
        <p className="mb-1 text-xs font-semibold text-slate-500">Vista lateral (plano da lança)</p>
        <SideView result={result} scene={scene} />
      </div>

      {result.notes.map(n => (
        <div key={n} className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><span>{n}</span></div>
      ))}

      <Legend th={result.thresholds} />
      {model && (
        <details className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700"><Info size={13} className="mr-1 inline" />Sobre a tabela de carga</summary>
          <p className="mt-2">{model.source}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4">{model.chart_notes.map(n => <li key={n}>{n}</li>)}</ul>
          <p className="mt-2">Regras conservadoras: raio arredondado para a próxima linha maior da tabela, comprimento de lança para a próxima coluna maior; célula vazia = não permitido.</p>
          <TableIntegrity />
        </details>
      )}
    </div>
  )
}

function tableRef(r: SimResult) {
  const t = r.table_ref
  if (!t || r.capacity_kg == null) return undefined
  const key = t.axis === 'radius' ? `linha ${t.key.toLocaleString('pt-BR')} m` : `ângulo ${t.key}°`
  return t.boom_column_m ? `${key} · col. ${t.boom_column_m.toLocaleString('pt-BR')} m` : key
}

function Stat({ label, value, sub, tone, help }: { label: string; value: string; sub?: string; tone?: 'bad'; help?: HelpEntry }) {
  return (
    <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-1"><p className="text-[11px] text-slate-500">{label}</p>{help && <HelpTip help={help} />}</div>
      <p className={`text-base font-bold ${tone === 'bad' ? 'text-red-600' : 'text-slate-800'}`}>{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-400" title={sub}>{sub}</p>}
    </div>
  )
}

/** medidor semicircular 0–125% com as faixas de cor */
export function Gauge({ value, th = { near: 0.75, max: 0.9, over: 1 } }: { value: number | null; th?: SimResult['thresholds'] }) {
  const MAX = 1.25
  const cx = 110, cy = 100, r = 80
  const ang = (v: number) => Math.PI * (1 - Math.min(v, MAX) / MAX)
  const pt = (v: number, rr = r) => [cx + rr * Math.cos(ang(v)), cy - rr * Math.sin(ang(v))]
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a), [x2, y2] = pt(b)
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`
  }
  const zones: [number, number, string][] = [[0, th.near, STATUS.ok.color], [th.near, th.max, STATUS.near.color], [th.max, th.over, STATUS.max.color], [th.over, MAX, STATUS.over.color]]
  const v = value ?? 0
  const [nx, ny] = pt(v, r - 14)
  return (
    <svg viewBox="0 0 220 150" className="mx-auto block w-full max-w-[260px]" role="img" aria-label={`Utilização ${pct(value)}`}>
      {zones.map(([a, b, c]) => <path key={a} d={arc(a, b)} stroke={c} strokeWidth={16} fill="none" opacity={0.9} />)}
      {[...new Set([0, th.near, th.max, th.over])].map(t => { const [x, y] = pt(t, r + 13); return <text key={t} x={x} y={y} fontSize={9} textAnchor="middle" fill="#64748b">{Math.round(t * 1000) / 10}</text> })}
      {value != null && <>
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#0f172a" strokeWidth={4} strokeLinecap="round" style={{ transition: 'all .3s' }} />
        <circle cx={cx} cy={cy} r={7} fill="#0f172a" />
      </>}
      <text x={cx} y={cy + 30} textAnchor="middle" fontSize={24} fontWeight={800} fill="#0f172a">{value == null ? '—' : pct(value)}</text>
      <text x={cx} y={cy + 42} textAnchor="middle" fontSize={9} fill="#64748b">da capacidade da tabela</text>
    </svg>
  )
}

/** desenho 2D do plano vertical da lança: guindaste, lança, gancho e carga, com cotas */
export function SideView({ result, scene }: { result: SimResult; scene: Scene }) {
  const g = result.geometry
  const R = result.radius_m
  const L = scene.load
  const rel = L.ground_elevation_m - scene.crane.base_elevation_m
  const loadBottom = rel + L.lift_height_m
  const need = result.required_hook_height_m
  const tipX = g ? g.tip[0] : 0, tipY = g ? g.tip[1] : 0
  const lr = L.length_m // dimensão da carga no sentido da lança
  const maxX = Math.max(R + lr, tipX) + 3
  const maxY = Math.max(tipY, need, loadBottom + L.height_m, 6) + 2
  const minX = -5
  const W = 300, H = 190, pad = 18
  const s = Math.min((W - 2 * pad) / (maxX - minX), (H - 2 * pad) / (maxY + 1))
  const X = (x: number) => pad + (x - minX) * s
  const Y = (y: number) => H - pad - y * s
  const color = STATUS[result.status].color
  const ticks: number[] = []
  const stepT = maxX > 30 ? 10 : 5
  for (let t = 0; t <= maxX; t += stepT) ticks.push(t)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Vista lateral">
      <rect x={0} y={Y(0)} width={W} height={H - Y(0)} fill="#e7ecef" />
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="#94a3b8" />
      {ticks.map(t => <g key={t}><line x1={X(t)} x2={X(t)} y1={Y(0)} y2={Y(0) + 3} stroke="#94a3b8" /><text x={X(t)} y={Y(0) + 11} fontSize={7} textAnchor="middle" fill="#64748b">{t}</text></g>)}
      {rel !== 0 && <rect x={X(R - lr)} y={Y(Math.max(rel, 0))} width={lr * 2 * s} height={Math.abs(rel) * s} fill="#a8a29e" />}
      {/* caminhão */}
      <rect x={X(-4)} y={Y(1.3)} width={6 * s} height={1.0 * s} fill="#475569" rx={2} />
      <circle cx={X(-3)} cy={Y(0.45)} r={0.45 * s} fill="#111827" /><circle cx={X(1)} cy={Y(0.45)} r={0.45 * s} fill="#111827" />
      {g && <>
        <line x1={X(g.pivot[0])} y1={Y(g.pivot[1])} x2={X(g.boom_tip[0])} y2={Y(g.boom_tip[1])} stroke="#1f2937" strokeWidth={4} strokeLinecap="round" />
        {(g.tip[0] !== g.boom_tip[0] || g.tip[1] !== g.boom_tip[1]) && <line x1={X(g.boom_tip[0])} y1={Y(g.boom_tip[1])} x2={X(g.tip[0])} y2={Y(g.tip[1])} stroke="#d97706" strokeWidth={2.5} />}
        <line x1={X(tipX)} y1={Y(tipY)} x2={X(R)} y2={Y(loadBottom + L.height_m + L.rigging_height_m)} stroke="#334155" strokeWidth={1} />
        <text x={X(g.pivot[0]) + 10} y={Y(g.pivot[1]) - 3} fontSize={8} fill="#0f172a">{deg(result.boom_angle_deg)}</text>
      </>}
      {/* carga levantada + origem */}
      <rect x={X(R - lr / 2)} y={Y(rel + L.height_m)} width={lr * s} height={L.height_m * s} fill="none" stroke={color} strokeDasharray="3 2" />
      <rect x={X(R - lr / 2)} y={Y(loadBottom + L.height_m)} width={lr * s} height={L.height_m * s} fill={color} stroke="#111827" strokeWidth={0.6} />
      {/* altura necessária do gancho */}
      <line x1={X(R) - 14} x2={X(R) + 14} y1={Y(need)} y2={Y(need)} stroke="#2563eb" strokeDasharray="3 2" />
      <text x={X(R) + 16} y={Y(need) + 3} fontSize={7.5} fill="#2563eb">gancho nec. {m(need, 1)}</text>
      {result.tip_height_m != null && <text x={X(tipX)} y={Y(tipY) - 5} fontSize={7.5} textAnchor="middle" fill="#0f172a">ponta {m(result.tip_height_m, 1)}</text>}
      {/* cota do raio */}
      <line x1={X(0)} x2={X(R)} y1={H - 4} y2={H - 4} stroke="#0f172a" markerEnd="url(#arr)" markerStart="url(#arr)" />
      <text x={(X(0) + X(R)) / 2} y={H - 7} fontSize={8} textAnchor="middle" fill="#0f172a" fontWeight={600}>R = {m(R)}</text>
      <defs><marker id="arr" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z" fill="#0f172a" /></marker></defs>
    </svg>
  )
}

function Legend({ th }: { th: SimResult['thresholds'] }) {
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <p className="mb-2 text-xs font-semibold text-slate-500">Legenda (anéis no chão = onde esta carga pode ficar)</p>
      <ul className="grid grid-cols-2 gap-1.5 text-xs">
        {(['ok', 'near', 'max', 'over'] as const).map(k => (
          <li key={k} className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: STATUS[k].color }} />{STATUS[k].label}
            <span className="text-slate-400">{rangeLabel(k, th)}</span></li>
        ))}
      </ul>
    </div>
  )
}

/** hash SHA-256 da tabela em uso, conferido pelo servidor a cada carregamento */
function TableIntegrity() {
  const model = useEditor(s => s.model)
  const configId = useEditor(s => s.configId)
  const sector = useEditor(s => s.result?.sector_id)
  const t = sector ? model?.configurations.find(c => c.id === configId)?.tables[sector] : undefined
  if (!t?.sha256) return null
  return (
    <p className={`mt-2 break-all ${t.integrity_ok === false ? 'font-semibold text-red-700' : ''}`}>
      Integridade da tabela em uso: SHA-256 <span className="font-mono">{t.sha256.slice(0, 24)}…</span> — {t.integrity_ok === false ? 'DIVERGENTE do cadastro, tabela bloqueada.' : 'conferido com o cadastro.'}
    </p>
  )
}
