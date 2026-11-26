import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, Plus, RefreshCw, ShieldCheck, UserX, UserCheck } from 'lucide-react'
import TopBar from '../components/TopBar'
import Modal from '../components/Modal'
import { Avatar } from '../components/ShareDialog'
import HelpTip from '../components/HelpTip'
import IntegrityPanel from '../components/IntegrityPanel'
import { HELP } from '../lib/help'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { dateTime } from '../lib/format'
import type { User } from '../types'

interface AuditRow { id: number; user: string | null; action: string; target: string | null; ip: string | null; details: Record<string, unknown> | null; created_at: string }

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const arr = new Uint32Array(12); crypto.getRandomValues(arr)
  let p = Array.from(arr, n => chars[n % chars.length]).join('')
  if (!/\d/.test(p)) p = p.slice(0, 11) + '7'
  return p
}

export default function AdminPage() {
  const { user: me } = useAuth()
  const [tab, setTab] = useState<'users' | 'audit' | 'integrity'>('users')
  const [users, setUsers] = useState<User[]>([])
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [creating, setCreating] = useState(false)
  const [reset, setReset] = useState<User | null>(null)
  const [error, setError] = useState('')

  const load = () => {
    api<User[]>('/api/admin/users').then(setUsers).catch(e => setError(e.message))
    api<AuditRow[]>('/api/admin/audit?limit=200').then(setAudit).catch(() => {})
  }
  useEffect(load, [])

  async function patch(u: User, body: Partial<Pick<User, 'role' | 'is_active' | 'name'>>) {
    setError('')
    try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body }); load() } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold"><ShieldCheck className="text-amber-600" />Administração</h1>
            <p className="text-sm text-slate-500">Cadastre quem pode acessar o sistema. Administradores não veem os projetos dos outros usuários.</p>
          </div>
          {tab === 'users' && <button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16} />Novo usuário</button>}
        </div>
        <div className="mt-6 inline-flex rounded-lg bg-slate-200 p-1 text-sm">
          {([['users', 'Usuários'], ['audit', 'Registro de atividades'], ['integrity', 'Integridade']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 font-medium ${tab === k ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{l}</button>
          ))}
        </div>
        {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {tab === 'integrity' ? <IntegrityPanel /> : tab === 'users' ? (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">Usuário</th><th className="px-4 py-3">Perfil</th><th className="px-4 py-3">Situação</th><th className="px-4 py-3">Último acesso</th><th className="px-4 py-3 text-right">Ações</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map(u => (
                  <tr key={u.id} className={u.is_active ? '' : 'opacity-60'}>
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={u.name} /><div><p className="font-medium">{u.name}{u.id === me?.id && <span className="ml-1 text-xs text-slate-400">(você)</span>}</p><p className="text-xs text-slate-500">{u.email}</p></div></div></td>
                    <td className="px-4 py-3">
                      <select className="input !w-36 !py-1 text-xs" value={u.role} disabled={u.id === me?.id} onChange={e => patch(u, { role: e.target.value as User['role'] })}>
                        <option value="user">Usuário</option><option value="admin">Administrador</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {u.is_active ? <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">Ativo</span> : <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">Desativado</span>}
                      {u.must_change_password && u.is_active && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">senha temporária</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{u.last_login_at ? dateTime(u.last_login_at) : 'nunca'}</td>
                    <td className="px-4 py-3 text-right">
                      <button className="btn-ghost !p-1.5" title="Redefinir senha" onClick={() => setReset(u)}><KeyRound size={16} /></button>
                      {u.id !== me?.id && (u.is_active
                        ? <button className="btn-ghost !p-1.5 text-red-600" title="Desativar acesso" onClick={() => patch(u, { is_active: false })}><UserX size={16} /></button>
                        : <button className="btn-ghost !p-1.5 text-green-700" title="Reativar acesso" onClick={() => patch(u, { is_active: true })}><UserCheck size={16} /></button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card mt-4 overflow-x-auto">
            <div className="flex justify-end p-2"><button className="btn-ghost !text-xs" onClick={load}><RefreshCw size={14} />Atualizar</button></div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Quando</th><th className="px-4 py-2">Quem</th><th className="px-4 py-2">Ação</th><th className="px-4 py-2">Detalhes</th><th className="px-4 py-2">IP</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {audit.map(a => (
                  <tr key={a.id}><td className="whitespace-nowrap px-4 py-2">{dateTime(a.created_at)}</td><td className="px-4 py-2">{a.user ?? '—'}</td>
                    <td className="px-4 py-2 font-medium">{a.action.replace(/_/g, ' ')}</td>
                    <td className="max-w-xs truncate px-4 py-2 text-slate-500">{a.details ? Object.entries(a.details).map(([k, v]) => `${k}: ${v}`).join(', ') : ''}</td>
                    <td className="px-4 py-2 text-slate-400">{a.ip}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={load} />}
      {reset && <ResetPassword user={reset} onClose={() => setReset(null)} onDone={load} />}
    </div>
  )
}

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [role, setRole] = useState<'user' | 'admin'>('user')
  const [pwd, setPwd] = useState(genPassword()); const [error, setError] = useState(''); const [done, setDone] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    try { await api('/api/admin/users', { body: { name, email, role, temporary_password: pwd } }); setDone(true); onDone() } catch (err) { setError((err as Error).message) }
  }
  if (done) return (
    <Modal title="Usuário criado" onClose={onClose}>
      <p className="text-sm">Envie estes dados para <b>{name}</b> por um canal seguro. No primeiro acesso a senha deverá ser trocada.</p>
      <div className="mt-3 rounded-lg bg-slate-100 p-3 font-mono text-sm"><p>E-mail: {email}</p><p>Senha temporária: {pwd}</p></div>
      <div className="mt-4 flex justify-end"><button className="btn-primary" onClick={onClose}>Concluir</button></div>
    </Modal>
  )
  return (
    <Modal title="Novo usuário" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">Nome</span><input className="input" required minLength={2} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="block"><span className="label">E-mail</span><input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <div><div className="mb-1 flex items-center gap-1.5"><label htmlFor="novo-perfil" className="label !mb-0">Perfil</label><HelpTip help={HELP.perfil} /></div>
          <select id="novo-perfil" className="input" value={role} onChange={e => setRole(e.target.value as 'user' | 'admin')}><option value="user">Usuário</option><option value="admin">Administrador</option></select></div>
        <div><div className="mb-1 flex items-center gap-1.5"><label htmlFor="nova-senha" className="label !mb-0">Senha temporária</label><HelpTip help={HELP.senhaTemp} /></div>
          <div className="flex gap-2"><input id="nova-senha" className="input font-mono" required minLength={10} value={pwd} onChange={e => setPwd(e.target.value)} />
            <button type="button" className="btn-ghost" title="Gerar outra" onClick={() => setPwd(genPassword())}><RefreshCw size={16} /></button></div></div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary">Criar usuário</button></div>
      </form>
    </Modal>
  )
}

function ResetPassword({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const [pwd] = useState(genPassword()); const [done, setDone] = useState(false); const [error, setError] = useState('')
  async function go() {
    try { await api(`/api/admin/users/${user.id}/reset-password`, { body: { temporary_password: pwd } }); setDone(true); onDone() } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title="Redefinir senha" onClose={onClose}>
      {done ? (
        <>
          <p className="text-sm">Nova senha temporária de <b>{user.name}</b> (as sessões abertas dele foram encerradas):</p>
          <p className="mt-3 rounded-lg bg-slate-100 p-3 font-mono text-sm">{pwd}</p>
          <div className="mt-4 flex justify-end"><button className="btn-primary" onClick={onClose}>Concluir</button></div>
        </>
      ) : (
        <>
          <p className="text-sm">Gerar uma nova senha temporária para <b>{user.name}</b>? Todas as sessões abertas desse usuário serão encerradas.</p>
          {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={go}>Redefinir</button></div>
        </>
      )}
    </Modal>
  )
}
