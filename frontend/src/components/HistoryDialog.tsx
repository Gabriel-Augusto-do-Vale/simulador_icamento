import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import Modal from './Modal'
import { api } from '../lib/api'
import { STATUS, dateTime, kg, m, pct } from '../lib/format'
import type { Status } from '../types'

interface Entry {
  seq: number; event: 'criacao' | 'salvamento' | 'relatorio'; created_at: string; user: string | null; version: number | null
  status: Status | null; status_label: string | null; utilization: number | null; capacity_kg: number | null
  effective_load_kg: number | null; radius_m: number | null; boom_length_m: number | null; record_hash: string; integrity_ok: boolean
}
const EVENT = { criacao: 'Criação', salvamento: 'Salvamento', relatorio: 'Relatório PDF' }

/** Histórico de simulações do projeto: registros cifrados no banco, encadeados por hash e assinados. */
export default function HistoryDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [rows, setRows] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api<Entry[]>(`/api/projects/${projectId}/history`).then(setRows).catch(e => setError(e.message)) }, [projectId])
  return (
    <Modal title="Histórico de simulações" onClose={onClose} wide="xl">
      <p className="text-sm text-slate-500">Cada salvamento e cada relatório gera um registro que não pode ser alterado: o conteúdo fica encriptado no banco, cada registro carrega o hash do anterior e é assinado digitalmente pelo servidor.</p>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!rows && !error && <p className="mt-6 flex items-center gap-2 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" />Carregando…</p>}
      {rows && rows.length === 0 && <p className="mt-6 text-sm text-slate-400">Nenhum registro ainda. Salve o projeto para registrar a simulação.</p>}
      {rows && rows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs" data-testid="history-table">
            <thead className="bg-slate-50 text-left uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Nº</th><th className="px-3 py-2">Quando</th><th className="px-3 py-2">Evento</th><th className="px-3 py-2">Quem</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Carga / capacidade</th><th className="px-3 py-2">Raio · lança</th><th className="px-3 py-2">Integridade</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(r => (
                <tr key={r.seq}>
                  <td className="px-3 py-2 text-slate-400">{r.seq}</td>
                  <td className="whitespace-nowrap px-3 py-2">{dateTime(r.created_at)}</td>
                  <td className="px-3 py-2">{EVENT[r.event]}{r.version ? <span className="text-slate-400"> · v{r.version}</span> : null}</td>
                  <td className="px-3 py-2">{r.user ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2">{r.status && <span className="rounded-full px-2 py-0.5 font-semibold text-white" style={{ background: STATUS[r.status].color }}>{STATUS[r.status].label}</span>} <span className="text-slate-500">{pct(r.utilization)}</span></td>
                  <td className="whitespace-nowrap px-3 py-2">{kg(r.effective_load_kg)} / {kg(r.capacity_kg)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{m(r.radius_m)} · {m(r.boom_length_m, 1)}</td>
                  <td className="px-3 py-2" title={`hash ${r.record_hash}`}>{r.integrity_ok
                    ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 size={14} />assinado</span>
                    : <span className="inline-flex items-center gap-1 font-semibold text-red-700"><XCircle size={14} />adulterado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
