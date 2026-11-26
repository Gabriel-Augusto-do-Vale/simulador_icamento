import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Copy, FolderOpen, LogOut, Plus, Search, Share2, Trash2, Users } from 'lucide-react'
import TopBar from '../components/TopBar'
import Modal from '../components/Modal'
import ShareDialog, { Avatar } from '../components/ShareDialog'
import StatusBadge from '../components/StatusBadge'
import HelpTip from '../components/HelpTip'
import { HELP } from '../lib/help'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useCranes } from '../lib/cranes'
import { STATUS, dateTime, kg, m, pct } from '../lib/format'
import type { Project, ProjectListItem } from '../types'

type Tab = 'mine' | 'shared'

export default function ProjectsPage() {
  const { user } = useAuth()
  const cranes = useCranes()
  const nav = useNavigate()
  const [tab, setTab] = useState<Tab>('mine')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<ProjectListItem[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [sharing, setSharing] = useState<ProjectListItem | null>(null)
  const [deleting, setDeleting] = useState<ProjectListItem | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<ProjectListItem[]>(`/api/projects?scope=${tab}&q=${encodeURIComponent(q)}`).then(setItems).catch(e => setError(e.message))
  }, [tab, q])
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t) }, [load])

  const craneName = (id: string) => cranes.find(c => c.id === id)?.name ?? id
  const configLabel = (id: string, cfg: string) => cranes.find(c => c.id === id)?.configurations.find(c => c.id === cfg)?.label ?? cfg

  async function duplicate(p: ProjectListItem) {
    const copy = await api<Project>(`/api/projects/${p.id}/duplicate`, { method: 'POST' })
    nav(`/projetos/${copy.id}`)
  }
  async function leave(p: ProjectListItem) {
    await api(`/api/projects/${p.id}/shares/${user!.id}`, { method: 'DELETE' }); load()
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Projetos</h1>
            <p className="text-sm text-slate-500">Simulações salvas de içamento. Cada projeto é privado até você compartilhar.</p>
          </div>
          <button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16} />Novo projeto</button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-200 p-1 text-sm">
            {([['mine', 'Meus projetos'], ['shared', 'Compartilhados comigo']] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setItems(null); setTab(k) }} className={`rounded-md px-3 py-1.5 font-medium transition ${tab === k ? 'bg-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{l}</button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-72">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input className="input pl-9" placeholder="Buscar por nome ou descrição" value={q} onChange={e => setQ(e.target.value)} />
          </div>
        </div>
        {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {items && items.length === 0 && (
          <div className="card mt-6 grid place-items-center px-6 py-16 text-center">
            <FolderOpen className="text-slate-300" size={48} />
            <p className="mt-3 font-medium">{tab === 'mine' ? 'Você ainda não tem projetos.' : 'Ninguém compartilhou projetos com você ainda.'}</p>
            {tab === 'mine' && <button className="btn-primary mt-4" onClick={() => setCreating(true)}><Plus size={16} />Criar o primeiro</button>}
          </div>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items?.map(p => {
            const s = p.result_summary
            const util = s?.utilization ?? null
            return (
              <div key={p.id} className="card group flex flex-col overflow-hidden transition hover:shadow-md">
                <div className="h-1.5" style={{ background: s ? STATUS[s.status].color : '#cbd5e1' }} />
                <Link to={`/projetos/${p.id}`} className="flex-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 font-semibold group-hover:text-amber-700">{p.name}</h3>
                    {s && <StatusBadge status={s.status} />}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{craneName(p.crane_model_id)} · {configLabel(p.crane_model_id, p.config_id)}</p>
                  {p.description && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{p.description}</p>}
                  {s && (
                    <div className="mt-3">
                      <div className="flex justify-between text-xs text-slate-500"><span>{kg(s.effective_load_kg)} a {m(s.radius_m, 1)}</span><span className="font-medium text-slate-700">{pct(util)}</span></div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, (util ?? 0) * 100)}%`, background: STATUS[s.status].color }} />
                      </div>
                    </div>
                  )}
                </Link>
                <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
                  {tab === 'shared' ? <><Avatar name={p.owner.name} /><span className="truncate">de {p.owner.name} · {p.my_permission === 'edit' ? 'pode editar' : 'pode ver'}</span></>
                    : <span className="truncate">Atualizado {dateTime(p.updated_at)}{p.updated_by && p.updated_by.id !== user?.id ? ` por ${p.updated_by.name}` : ''}</span>}
                  <div className="ml-auto flex items-center">
                    {p.shared_count > 0 && tab === 'mine' && <span className="mr-1 inline-flex items-center gap-1" title="Pessoas com acesso"><Users size={14} />{p.shared_count}</span>}
                    <button className="btn-ghost !p-1.5" title="Compartilhar" onClick={() => setSharing(p)}><Share2 size={15} /></button>
                    <button className="btn-ghost !p-1.5" title="Duplicar para meus projetos" onClick={() => duplicate(p)}><Copy size={15} /></button>
                    {p.my_permission === 'owner'
                      ? <button className="btn-ghost !p-1.5 text-red-600" title="Excluir" onClick={() => setDeleting(p)}><Trash2 size={15} /></button>
                      : <button className="btn-ghost !p-1.5" title="Sair do projeto" onClick={() => leave(p)}><LogOut size={15} /></button>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </main>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} onCreated={p => nav(`/projetos/${p.id}`)} />}
      {sharing && <ShareDialog projectId={sharing.id} projectName={sharing.name} owner={sharing.owner} myPermission={sharing.my_permission} onClose={() => setSharing(null)} onChanged={load} />}
      {deleting && (
        <Modal title="Excluir projeto" onClose={() => setDeleting(null)}>
          <p className="text-sm">Excluir <b>{deleting.name}</b> definitivamente? Quem tem acesso compartilhado também perderá o projeto.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setDeleting(null)}>Cancelar</button>
            <button className="btn-danger" onClick={async () => { await api(`/api/projects/${deleting.id}`, { method: 'DELETE' }); setDeleting(null); load() }}>Excluir</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function NewProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Project) => void }) {
  const cranes = useCranes()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [crane, setCrane] = useState('')
  const [config, setConfig] = useState('principal')
  const [error, setError] = useState('')
  const selected = cranes.find(c => c.id === crane)

  useEffect(() => { if (!crane && cranes.length) setCrane(cranes[0].id) }, [cranes, crane])

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    // cena inicial: carga atrás do caminhão (área válida para os dois modelos)
    const scene = { crane: { x: 0, z: 0, heading_deg: 0, base_elevation_m: 0 }, load: { x: 0, z: -8, weight_kg: 2000 }, boom: { mode: 'manual', length_m: null } }
    try { onCreated(await api<Project>('/api/projects', { body: { name, description, crane_model_id: crane, config_id: config, scene } })) }
    catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title="Novo projeto" onClose={onClose} wide>
      <form onSubmit={submit}>
        <label className="label">Nome do projeto</label>
        <input className="input" required maxLength={150} autoFocus placeholder="Ex.: Içamento do transformador – Subestação Norte" value={name} onChange={e => setName(e.target.value)} />
        <label className="label mt-3">Descrição (opcional)</label>
        <textarea className="input" rows={2} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} />
        <div className="mt-4 mb-1 flex items-center gap-1.5"><span className="label !mb-0">Marca / modelo do guindaste</span><HelpTip help={HELP.modelo} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          {cranes.map(c => (
            <button type="button" key={c.id} onClick={() => { setCrane(c.id); setConfig('principal') }}
              className={`rounded-xl border-2 p-3 text-left transition ${crane === c.id ? 'border-amber-500 bg-amber-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2"><span className="rounded bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-white">{c.brand}</span><span className="font-semibold">{c.name}</span></div>
              <p className="mt-1 text-xs text-slate-500">{c.manufacturer}</p>
              <p className="mt-1 text-xs text-slate-600">{c.description}</p>
            </button>
          ))}
        </div>
        {selected && (
          <>
            <div className="mt-4 mb-1 flex items-center gap-1.5"><span className="label !mb-0">Configuração da lança</span><HelpTip help={HELP.configuracao} /></div>
            <select className="input" value={config} onChange={e => setConfig(e.target.value)}>
              {selected.configurations.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </>
        )}
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={!crane}>Criar e abrir</button>
        </div>
      </form>
    </Modal>
  )
}
