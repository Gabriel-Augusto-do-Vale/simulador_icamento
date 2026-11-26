import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, Gauge, Package, RotateCcw, Truck } from 'lucide-react'
import NumberField from '../components/NumberField'
import HelpTip, { type HelpEntry } from '../components/HelpTip'
import { useCranes } from '../lib/cranes'
import { HELP } from '../lib/help'
import { DEFAULT_LIMITS, polar, radiusOf, slewOf, useEditor } from './store'

function Section({ title, icon, children, open: initial = true }: { title: string; icon: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial)
  return (
    <section className="border-b border-slate-200">
      <button className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setOpen(!open)}>
        <span className="text-amber-600">{icon}</span>{title}
        <ChevronDown size={16} className={`ml-auto text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </section>
  )
}

/** rótulo + botão de ajuda para campos que não são numéricos */
function FieldLabel({ children, help, htmlFor }: { children: ReactNode; help: HelpEntry; htmlFor?: string }) {
  return (
    <div className="mb-1 flex items-center gap-1.5">
      {htmlFor ? <label htmlFor={htmlFor} className="label !mb-0">{children}</label> : <span className="label !mb-0">{children}</span>}
      <HelpTip help={help} />
    </div>
  )
}

const br = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

/** Raio e rotação do eixo: é assim que a carga é posicionada (o guindaste fica fixo). */
export function PositionFields() {
  const scene = useEditor(s => s.scene)
  const dis = useEditor(s => s.readOnly)
  const setLoad = useEditor(s => s.setLoad)
  const radius = radiusOf(scene), slew = slewOf(scene)
  return (
    <>
      <NumberField label="Raio (distância guindaste–carga)" unit="m" min={0.5} max={80} value={Math.round(radius * 100) / 100} disabled={dis}
        onChange={r => setLoad(polar(r, slew))} help={HELP.distancia} />
      <div>
        <NumberField label="Rotação do eixo do guindaste (giro)" unit="°" decimals={1} step={5} min={-180} max={180} value={Math.round(slew * 10) / 10} disabled={dis}
          onChange={a => setLoad(polar(radius, a))} help={HELP.anguloGiro} />
        <input type="range" min={-180} max={180} step={1} disabled={dis} className="mt-2 w-full accent-amber-500" value={Math.round(slew)}
          aria-label="Rotação do eixo do guindaste" onChange={e => setLoad(polar(radius, Number(e.target.value)))} />
        <div className="flex justify-between text-[10px] text-slate-400"><span>−180° trás</span><span>0° frente</span><span>180° trás</span></div>
      </div>
    </>
  )
}

/** Campos do guindaste: modelo, lança/JIB, comprimento, raio, giro e relevo. */
export function CraneFields() {
  const cranes = useCranes()
  const { scene, modelId, configId, model, readOnly: dis, setCrane, setBoom, setModelId, setConfigId } = useEditor()
  const cfg = model?.configurations.find(c => c.id === configId)
  const summary = cranes.find(c => c.id === modelId)
  const boomFixed = !!cfg && cfg.boom.min_length_m === cfg.boom.max_length_m
  const idCfg = useId()
  return (
    <>
      <div>
        <FieldLabel help={HELP.modelo}>Marca / modelo</FieldLabel>
        <div className="grid grid-cols-2 gap-2">
          {cranes.map(c => (
            <button key={c.id} disabled={dis} onClick={() => c.id !== modelId && setModelId(c.id)}
              className={`rounded-lg border-2 px-2 py-1.5 text-left transition disabled:cursor-not-allowed ${c.id === modelId ? 'border-amber-500 bg-amber-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <span className="rounded bg-slate-900 px-1 text-[10px] font-bold text-white">{c.brand}</span>
              <span className="ml-1.5 font-semibold">{c.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <FieldLabel help={HELP.configuracao} htmlFor={idCfg}>Configuração da lança (JIB)</FieldLabel>
        <select id={idCfg} className="input" disabled={dis} value={configId} onChange={e => setConfigId(e.target.value)}>
          {summary?.configurations.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </div>
      {cfg && boomFixed && (
        <div>
          <FieldLabel help={HELP.lancaFixa(cfg)}>Comprimento da lança</FieldLabel>
          <div className="input flex items-center justify-between bg-slate-100 text-slate-600">
            <span>{br(cfg.boom.max_length_m)}</span><span className="text-xs text-slate-400">m</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Com JIB, a lança principal trabalha totalmente estendida, como exige a tabela do fabricante.</p>
        </div>
      )}
      {cfg && !boomFixed && (
        <div>
          <NumberField label="Comprimento da lança (extensão)" unit="m" strict required big
            min={cfg.boom.min_length_m} max={cfg.boom.max_length_m} step={0.1}
            value={scene.boom.length_m} disabled={dis}
            placeholder="Digite o comprimento"
            onChange={length_m => setBoom({ mode: 'manual', length_m })}
            onClear={() => setBoom({ mode: 'manual', length_m: null })}
            help={HELP.lanca(cfg)} />
          {scene.boom.length_m == null
            ? <p className="mt-1 text-xs font-medium text-amber-700">Informe quanto a lança ficará estendida ({br(cfg.boom.min_length_m)} a {br(cfg.boom.max_length_m)} m). Sem esse valor o cálculo não é feito.</p>
            : <p className="mt-1 text-xs text-slate-500">Faixa deste guindaste: {br(cfg.boom.min_length_m)} a {br(cfg.boom.max_length_m)} m.</p>}
        </div>
      )}
      <PositionFields />
      <NumberField label="Relevo do guindaste" unit="m" min={0} max={100} value={scene.crane.base_elevation_m} disabled={dis}
        onChange={base_elevation_m => setCrane({ base_elevation_m })} help={HELP.elevGuindaste} />
    </>
  )
}

/** Campos da carga: peso, dimensões, relevo e alturas. */
export function LoadFields() {
  const { scene, configId, model, readOnly: dis, setLoad } = useEditor()
  const cfg = model?.configurations.find(c => c.id === configId)
  const L = scene.load
  const idName = useId()
  return (
    <>
      <div>
        <FieldLabel help={HELP.descricao} htmlFor={idName}>Descrição da carga</FieldLabel>
        <input id={idName} className="input" maxLength={80} disabled={dis} value={L.name} onChange={e => setLoad({ name: e.target.value })} />
      </div>
      <NumberField label="Peso da carga" unit="kg" big decimals={0} step={100} min={1} max={200000} value={L.weight_kg} disabled={dis} onChange={weight_kg => setLoad({ weight_kg })} help={HELP.peso} />
      <div>
        <p className="label">Dimensões da carga</p>
        <div className="grid grid-cols-3 gap-2">
          <NumberField label="Compr." unit="m" min={0.1} max={50} value={L.length_m} disabled={dis} onChange={length_m => setLoad({ length_m })} help={HELP.comprimento} />
          <NumberField label="Largura" unit="m" min={0.1} max={50} value={L.width_m} disabled={dis} onChange={width_m => setLoad({ width_m })} help={HELP.largura} />
          <NumberField label="Altura" unit="m" min={0.1} max={50} value={L.height_m} disabled={dis} onChange={height_m => setLoad({ height_m })} help={HELP.alturaCarga} />
        </div>
      </div>
      <NumberField label="Relevo da carga" unit="m" min={0} max={100} value={L.ground_elevation_m} disabled={dis}
        onChange={ground_elevation_m => setLoad({ ground_elevation_m })} help={HELP.terrenoCarga} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Elevação da carga" unit="m" min={0} max={100} value={L.lift_height_m} disabled={dis}
          onChange={lift_height_m => setLoad({ lift_height_m })} help={HELP.elevacao} />
        <NumberField label="Altura lingas" unit="m" min={0} max={30} value={L.rigging_height_m} disabled={dis}
          onChange={rigging_height_m => setLoad({ rigging_height_m })} help={HELP.lingas} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Acessórios" unit="kg" decimals={0} step={10} min={0} value={L.rigging_weight_kg} disabled={dis}
          onChange={rigging_weight_kg => setLoad({ rigging_weight_kg })} help={HELP.acessorios} />
        <NumberField label="Gancho/moitão" unit="kg" decimals={0} step={5} min={0} value={L.hook_weight_kg} placeholder={cfg ? String(cfg.hook_weight_kg) : ''}
          disabled={dis} onChange={hook_weight_kg => setLoad({ hook_weight_kg })} onClear={() => setLoad({ hook_weight_kg: null })} help={HELP.gancho(cfg)} />
      </div>
      {L.hook_weight_kg != null && !dis && (
        <button className="text-xs text-amber-700 hover:underline" onClick={() => setLoad({ hook_weight_kg: null })}>Usar peso padrão do gancho ({cfg?.hook_weight_kg} kg)</button>
      )}
    </>
  )
}

/** Percentuais que separam Ok / Próximo do limite / No limite máximo / Ultrapassou, por projeto. */
export function LimitsFields() {
  const limits = useEditor(s => s.scene.limits)
  const dis = useEditor(s => s.readOnly)
  const setLimits = useEditor(s => s.setLimits)
  const isDefault = limits.near_pct === DEFAULT_LIMITS.near_pct && limits.max_pct === DEFAULT_LIMITS.max_pct && limits.over_pct === DEFAULT_LIMITS.over_pct
  const p = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  const rows: [string, string][] = [
    ['#16a34a', `Ok: abaixo de ${p(limits.near_pct)}`],
    ['#eab308', `Próximo do limite: ${p(limits.near_pct)} a ${p(limits.max_pct)}`],
    ['#f97316', `No limite máximo: ${p(limits.max_pct)} a ${p(limits.over_pct)}`],
    ['#dc2626', `Ultrapassou: acima de ${p(limits.over_pct)}`],
  ]
  return (
    <>
      <div className="flex items-center gap-1.5 text-xs text-slate-500">
        <span>% da capacidade da tabela do fabricante</span><HelpTip help={HELP.limites} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="Ok até" unit="%" decimals={1} step={1} strict min={1} max={limits.max_pct - 1} value={limits.near_pct} disabled={dis}
          onChange={near_pct => setLimits({ near_pct })} />
        <NumberField label="Próximo até" unit="%" decimals={1} step={1} strict min={limits.near_pct + 1} max={limits.over_pct - 1} value={limits.max_pct} disabled={dis}
          onChange={max_pct => setLimits({ max_pct })} />
        <NumberField label="Limite até" unit="%" decimals={1} step={1} strict min={limits.max_pct + 1} max={100} value={limits.over_pct} disabled={dis}
          onChange={over_pct => setLimits({ over_pct })} />
      </div>
      <ul className="space-y-1 text-xs text-slate-600">
        {rows.map(([c, t]) => <li key={t} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c }} />{t}</li>)}
      </ul>
      {dis
        ? <p className="text-xs text-slate-400">Só o dono e quem pode editar o projeto alteram estes limites.</p>
        : !isDefault && <button className="inline-flex items-center gap-1 text-xs text-amber-700 hover:underline" onClick={() => setLimits(DEFAULT_LIMITS)}><RotateCcw size={12} />Restaurar padrão (75 / 90 / 100)</button>}
    </>
  )
}

export default function InputPanel() {
  return (
    <div className="text-sm">
      <Section title="Guindaste" icon={<Truck size={16} />}><CraneFields /></Section>
      <Section title="Carga" icon={<Package size={16} />}><LoadFields /></Section>
      <Section title="Limites de situação" icon={<Gauge size={16} />} open={false}><LimitsFields /></Section>
    </div>
  )
}
