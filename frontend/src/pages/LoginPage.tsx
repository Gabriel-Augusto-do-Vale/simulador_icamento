import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Lock, Mail } from 'lucide-react'
import { useAuth } from '../lib/auth'
import Logo from '../components/Logo'

export default function LoginPage() {
  const { user, login, loading } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to={user.must_change_password ? '/trocar-senha' : '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try { await login(email, password); nav('/') } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-900 lg:block">
        <svg className="absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden>
          <defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0v40" fill="none" stroke="white" /></pattern></defs>
          <rect width="100%" height="100%" fill="url(#g)" />
        </svg>
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3 text-lg font-semibold"><Logo /> Simulador de Içamento</div>
          <div>
            <h1 className="max-w-md text-4xl font-bold leading-tight">Planeje o içamento antes de chegar na obra.</h1>
            <p className="mt-4 max-w-md text-slate-300">Posicione guindaste e carga em 3D, escolha o modelo e veja na hora se a operação está dentro da tabela de carga do fabricante.</p>
          </div>
          <p className="text-xs text-slate-500">Ferramenta de apoio — não substitui o plano de rigging assinado por profissional habilitado.</p>
        </div>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Logo /><span className="text-lg font-semibold">Simulador de Içamento</span></div>
          <h2 className="text-2xl font-bold">Entrar</h2>
          <p className="mt-1 text-sm text-slate-500">Use o acesso criado pelo administrador.</p>
          <label className="label mt-6" htmlFor="email">E-mail</label>
          <div className="relative"><Mail size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input id="email" type="email" autoComplete="username" required className="input pl-9" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <label className="label mt-4" htmlFor="password">Senha</label>
          <div className="relative"><Lock size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input id="password" type="password" autoComplete="current-password" required className="input pl-9" value={password} onChange={e => setPassword(e.target.value)} /></div>
          {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        </form>
      </div>
    </div>
  )
}
