import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import LoginPage from './pages/LoginPage'
import ChangePasswordPage from './pages/ChangePasswordPage'
import ProjectsPage from './pages/ProjectsPage'
import EditorPage from './pages/EditorPage'
import AdminPage from './pages/AdminPage'
import type { ReactNode } from 'react'

function Guard({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="grid h-full place-items-center text-slate-500">Carregando…</div>
  if (!user) return <Navigate to="/login" replace />
  if (user.must_change_password) return <Navigate to="/trocar-senha" replace />
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/trocar-senha" element={<ChangePasswordPage />} />
          <Route path="/" element={<Guard><ProjectsPage /></Guard>} />
          <Route path="/projetos/:id" element={<Guard><EditorPage /></Guard>} />
          <Route path="/admin" element={<Guard admin><AdminPage /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
