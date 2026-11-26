import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react'
import { api } from '../lib/api'
import { dateTime } from '../lib/format'

interface TableRow { model_id: string; config_id: string; sector_id: string; sha256: string; ok: boolean; registered_at: string }
interface Chain { ok: boolean; total: number; broken_at?: number; problem?: string; last_hash?: string | null }
interface Report { tables: TableRow[]; history: Chain }

/** Conferência sob demanda: SHA-256 de cada tabela de carga e cadeia do histórico de simulações. */
export default function IntegrityPanel() {
  const [rep, setRep] = useState<Report | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = () => {
    setBusy(true); setError('')
    api<Report>('/api/admin/integrity').then(setRep).catch(e => setError(e.message)).finally(() => setBusy(false))
  }
  useEffect(run, [])
  const bad = rep?.tables.filter(t => !t.ok) ?? []

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">O sistema confere o hash SHA-256 de cada tabela sempre que ela é carregada. Aqui a conferência é feita em todas de uma vez, junto com a cadeia do histórico de simulações.</p>
        <button className="btn-dark" onClick={run} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}Verificar agora</button>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {rep && (
        <div className="grid gap-4 md:grid-cols-2">
          <Status ok={bad.length === 0} title="Tabelas de carga"
            text={bad.length === 0 ? `${rep.tables.length} tabelas conferidas: todas idênticas ao cadastro.`
              : `${bad.length} de ${rep.tables.length} tabelas com hash diferente do cadastro. Elas estão bloqueadas para uso.`} />
          <Status ok={rep.history.ok} title="Histórico de simulações"
            text={rep.history.ok
              ? `${rep.history.total} registros: encadeamento, hashes e assinaturas digitais conferem.`
              : `Cadeia quebrada no registro nº ${rep.history.broken_at}: ${rep.history.problem}.`} />
        </div>
      )}
      {rep && (
        <div className="card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2">Modelo</th><th className="px-4 py-2">Configuração</th><th className="px-4 py-2">Setor</th><th className="px-4 py-2">SHA-256 do cadastro</th><th className="px-4 py-2">Cadastro</th><th className="px-4 py-2">Situação</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rep.tables.map(t => (
                <tr key={`${t.model_id}/${t.config_id}/${t.sector_id}`} className={t.ok ? '' : 'bg-red-50'}>
                  <td className="px-4 py-2 font-medium">{t.model_id}</td><td className="px-4 py-2">{t.config_id}</td><td className="px-4 py-2">{t.sector_id}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500" title={t.sha256}>{t.sha256.slice(0, 16)}…</td>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-500">{dateTime(t.registered_at)}</td>
                  <td className="px-4 py-2">{t.ok
                    ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 size={14} />confere</span>
                    : <span className="inline-flex items-center gap-1 font-semibold text-red-700"><XCircle size={14} />bloqueada</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Status({ ok, title, text }: { ok: boolean; title: string; text: string }) {
  return (
    <div className={`flex gap-3 rounded-xl p-4 ring-1 ${ok ? 'bg-green-50 ring-green-200' : 'bg-red-50 ring-red-200'}`}>
      {ok ? <CheckCircle2 className="shrink-0 text-green-600" /> : <ShieldAlert className="shrink-0 text-red-600" />}
      <div><p className={`font-semibold ${ok ? 'text-green-800' : 'text-red-800'}`}>{title}</p><p className="text-sm text-slate-600">{text}</p></div>
    </div>
  )
}
