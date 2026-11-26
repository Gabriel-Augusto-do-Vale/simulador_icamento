import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import { useAuth } from '../lib/auth'

export default function ChangePasswordPage() {
  const { user, loading, changePassword, logout } = useAuth()
  const nav = useNavigate()
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [conf, setConf] = useState('')
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const rules = [
    { ok: next.length >= 10, t: 'Pelo menos 10 caracteres' },
    { ok: /[A-Za-z]/.test(next) && /\d/.test(next), t: 'Letras e números' },
    { ok: next.length > 0 && next === conf, t: 'Confirmação igual' },
  ]
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('')
    if (!rules.every(r => r.ok)) { setError('A nova senha não atende aos requisitos.'); return }
    setBusy(true)
    try { await changePassword(cur, next); nav('/') } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-full place-items-center p-6">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-amber-100 text-amber-700"><KeyRound /></div>
        <h1 className="text-xl font-bold">{user.must_change_password ? 'Crie sua senha' : 'Trocar senha'}</h1>
        <p className="mt-1 text-sm text-slate-500">{user.must_change_password ? 'Por segurança, troque a senha temporária antes de continuar.' : ''}</p>
        <label className="label mt-5">Senha atual</label>
        <input type="password" className="input" autoComplete="current-password" value={cur} onChange={e => setCur(e.target.value)} required />
        <label className="label mt-3">Nova senha</label>
        <input type="password" className="input" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} required />
        <label className="label mt-3">Confirme a nova senha</label>
        <input type="password" className="input" autoComplete="new-password" value={conf} onChange={e => setConf(e.target.value)} required />
        <ul className="mt-3 space-y-1 text-xs">
          {rules.map(r => <li key={r.t} className={r.ok ? 'text-green-700' : 'text-slate-400'}>{r.ok ? '✓' : '•'} {r.t}</li>)}
        </ul>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary mt-5 w-full" disabled={busy}>Salvar nova senha</button>
        <button type="button" className="btn-ghost mt-2 w-full" onClick={async () => { await logout(); nav('/login') }}>Sair</button>
      </form>
    </div>
  )
}
