import { Link, useNavigate } from 'react-router-dom'
import { LogOut, Shield } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import Logo from './Logo'

export default function TopBar({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth()
  const nav = useNavigate()
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 bg-slate-900 px-4 text-white">
      <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
        <Logo className="h-7 w-7" /> <span className="hidden sm:inline">Simulador de Içamento</span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {user?.role === 'admin' && (
        <Link to="/admin" className="btn text-slate-300 hover:bg-slate-800" title="Administração"><Shield size={16} /><span className="hidden md:inline">Admin</span></Link>
      )}
      <span className="hidden text-sm text-slate-400 md:inline">{user?.name}</span>
      <button className="btn text-slate-300 hover:bg-slate-800" title="Sair" onClick={async () => { await logout(); nav('/login') }}>
        <LogOut size={16} />
      </button>
    </header>
  )
}
