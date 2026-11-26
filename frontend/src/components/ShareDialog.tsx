import { useEffect, useState, type FormEvent } from 'react'
import { Eye, Pencil, Trash2, UserPlus, Crown } from 'lucide-react'
import Modal from './Modal'
import HelpTip from './HelpTip'
import { HELP } from '../lib/help'
import { api } from '../lib/api'
import type { Permission, Share, UserBrief } from '../types'

export default function ShareDialog({ projectId, projectName, owner, myPermission, onClose, onChanged }: {
  projectId: string; projectName: string; owner: UserBrief; myPermission: Permission; onClose: () => void; onChanged?: () => void
}) {
  const [shares, setShares] = useState<Share[]>([])
  const [email, setEmail] = useState('')
  const [perm, setPerm] = useState<'view' | 'edit'>('view')
  const [error, setError] = useState('')
  const isOwner = myPermission === 'owner'

  const load = () => api<Share[]>(`/api/projects/${projectId}/shares`).then(setShares).catch(e => setError(e.message))
  useEffect(() => { load() }, [projectId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: FormEvent) {
    e.preventDefault(); setError('')
    try {
      await api(`/api/projects/${projectId}/shares`, { body: { email: email.trim(), permission: perm } })
      setEmail(''); await load(); onChanged?.()
    } catch (err) { setError((err as Error).message) }
  }
  async function change(userId: string, permission: 'view' | 'edit') {
    try { await api(`/api/projects/${projectId}/shares/${userId}`, { method: 'PATCH', body: { permission } }); await load() } catch (err) { setError((err as Error).message) }
  }
  async function remove(userId: string) {
    try { await api(`/api/projects/${projectId}/shares/${userId}`, { method: 'DELETE' }); await load(); onChanged?.() } catch (err) { setError((err as Error).message) }
  }

  return (
    <Modal title={`Compartilhar "${projectName}"`} onClose={onClose}>
      {isOwner ? (<>
        <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
          <input className="input flex-1" type="email" required placeholder="e-mail da pessoa" value={email} onChange={e => setEmail(e.target.value)} />
          <select className="input sm:w-36" value={perm} onChange={e => setPerm(e.target.value as 'view' | 'edit')}>
            <option value="view">Pode ver</option>
            <option value="edit">Pode editar</option>
          </select>
          <button className="btn-primary"><UserPlus size={16} />Adicionar</button>
        </form>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">O que cada permissão permite <HelpTip help={HELP.permissao} /></p>
      </>) : <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">Apenas o dono pode adicionar pessoas ou mudar permissões.</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Pessoas com acesso</h3>
      <ul className="divide-y divide-slate-100">
        <li className="flex items-center gap-3 py-2.5">
          <Avatar name={owner.name} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{owner.name}</p><p className="truncate text-xs text-slate-500">{owner.email}</p></div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700"><Crown size={14} />Dono</span>
        </li>
        {shares.map(s => (
          <li key={s.user.id} className="flex items-center gap-3 py-2.5">
            <Avatar name={s.user.name} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{s.user.name}</p><p className="truncate text-xs text-slate-500">{s.user.email}</p></div>
            {isOwner ? (
              <>
                <select className="input !w-32 !py-1 text-xs" value={s.permission} onChange={e => change(s.user.id, e.target.value as 'view' | 'edit')}>
                  <option value="view">Pode ver</option><option value="edit">Pode editar</option>
                </select>
                <button className="btn-ghost !p-1.5 text-red-600" title="Remover acesso" onClick={() => remove(s.user.id)}><Trash2 size={16} /></button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">{s.permission === 'edit' ? <><Pencil size={13} />Editor</> : <><Eye size={13} />Leitor</>}</span>
            )}
          </li>
        ))}
      </ul>
      {!shares.length && <p className="text-sm text-slate-400">Ainda não compartilhado com ninguém. O projeto é privado.</p>}
    </Modal>
  )
}

export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join('')
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
  return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: `hsl(${hue} 45% 45%)` }}>{initials}</span>
}
