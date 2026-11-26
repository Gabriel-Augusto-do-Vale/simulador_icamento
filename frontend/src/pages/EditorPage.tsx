import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, ChevronLeft, ChevronRight, Eye, FileDown, History, Loader2, Pencil, Save, Share2, Wrench } from 'lucide-react'
import TopBar from '../components/TopBar'
import ShareDialog from '../components/ShareDialog'
import HistoryDialog from '../components/HistoryDialog'
import Modal from '../components/Modal'
import { api, ApiError } from '../lib/api'
import { fetchCrane } from '../lib/cranes'
import Scene3D from '../editor/Scene3D'
import InputPanel from '../editor/InputPanel'
import ResultsPanel from '../editor/ResultsPanel'
import QuickEdit from '../editor/QuickEdit'
import { ViewBar, ViewPalette } from '../editor/ViewTools'
import { useEditor } from '../editor/store'
import type { Project, SimResult } from '../types'

export default function EditorPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const [conflict, setConflict] = useState('')
  const [sharing, setSharing] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [showResults, setShowResults] = useState(false) // painel de resultados começa recolhido
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)

  const project = useEditor(s => s.project)
  const readOnly = useEditor(s => s.readOnly)
  const dirty = useEditor(s => s.dirty)
  const name = useEditor(s => s.name)
  const modelId = useEditor(s => s.modelId)
  const configId = useEditor(s => s.configId)
  const scene = useEditor(s => s.scene)
  const dragging = useEditor(s => s.dragging)
  const result = useEditor(s => s.result)
  const boomWarning = result?.reasons.find(r => r.includes('comprimento da lança') || r.includes('Comprimento da lança'))
  const collision = result?.collisions?.length ? result.reasons[0] : ''

  // carrega o projeto
  const load = useCallback(async () => {
    setLoaded(false); setError('')
    try {
      const p = await api<Project>(`/api/projects/${id}`)
      useEditor.getState().init(p, p.my_permission === 'view')
      setLoaded(true)
    } catch (e) { setError((e as Error).message) }
  }, [id])
  useEffect(() => { load() }, [load])
  // ao sair do editor, limpa o estado para o próximo projeto não herdar nada do anterior
  useEffect(() => () => useEditor.getState().reset(), [])

  // carrega a tabela do modelo escolhido. Depende também do projeto aberto: ao trocar para outro
  // projeto com o MESMO guindaste, o modelo precisa ser reaplicado (antes a cena 3D ficava vazia).
  const projectId = project?.id
  useEffect(() => {
    if (!loaded || !modelId) return
    let alive = true
    fetchCrane(modelId).then(m => { if (alive) useEditor.getState().setModel(m) }).catch(e => setError(e.message))
    return () => { alive = false }
  }, [loaded, modelId, projectId])

  // simulação: recalcula a cada alteração (com pequena espera e cancelamento da anterior)
  useEffect(() => {
    if (!loaded || !modelId) return
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      api<SimResult>('/api/simulate', { body: { crane_model_id: modelId, config_id: configId, scene, include_map: true }, signal: ctrl.signal })
        .then(r => useEditor.getState().setResult(r))
        .catch(e => { if ((e as Error).name !== 'AbortError') setError((e as Error).message) })
    }, dragging ? 40 : 90)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [loaded, modelId, configId, scene, dragging])

  const save = useCallback(async () => {
    const st = useEditor.getState()
    if (!st.project || st.readOnly) return
    setSaving(true); setError('')
    try {
      const p = await api<Project>(`/api/projects/${st.project.id}`, {
        method: 'PUT',
        body: { version: st.project.version, name: st.name, description: st.description, crane_model_id: st.modelId, config_id: st.configId, scene: st.scene },
      })
      useEditor.getState().markSaved(p)
      setSavedFlash(true); setTimeout(() => setSavedFlash(false), 1800)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(e.message)
      else setError((e as Error).message)
    } finally { setSaving(false) }
  }, [])

  // Ctrl+S e aviso ao sair com alterações não salvas
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save() } }
    const unload = (e: BeforeUnloadEvent) => { if (useEditor.getState().dirty) e.preventDefault() }
    window.addEventListener('keydown', key); window.addEventListener('beforeunload', unload)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('beforeunload', unload) }
  }, [save])

  async function report() {
    if (!project) return
    if (dirty && !readOnly) await save()
    setReporting(true)
    try {
      let snapshot: string | undefined
      try { snapshot = canvasRef.current?.toDataURL('image/png') } catch { /* sem imagem */ }
      if (snapshot && snapshot.length > 3_900_000) snapshot = undefined
      const blob = await api<Blob>(`/api/projects/${project.id}/report`, { body: { snapshot_png: snapshot }, raw: true })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `plano-icamento-${project.name.replace(/[^\w-]+/g, '_').slice(0, 50)}.pdf`
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (e) { setError((e as Error).message) } finally { setReporting(false) }
  }

  if (error && !loaded) return (
    <div className="flex h-full flex-col"><TopBar />
      <div className="grid flex-1 place-items-center text-center"><div><p className="text-lg font-semibold">{error}</p><Link to="/" className="btn-primary mt-4">Voltar aos projetos</Link></div></div>
    </div>
  )

  return (
    <div className="flex h-full flex-col">
      <TopBar>
        <button className="btn !p-1.5 text-slate-300 hover:bg-slate-800" title="Voltar" onClick={() => { if (!dirty || confirm('Há alterações não salvas. Sair mesmo assim?')) nav('/') }}><ArrowLeft size={18} /></button>
        {editingName && !readOnly ? (
          <input autoFocus className="min-w-0 max-w-md flex-1 rounded bg-slate-800 px-2 py-1 text-sm text-white outline-none ring-1 ring-amber-500" value={name} maxLength={150}
            onChange={e => useEditor.getState().setMeta({ name: e.target.value })} onBlur={() => setEditingName(false)} onKeyDown={e => e.key === 'Enter' && setEditingName(false)} />
        ) : (
          <button className="flex min-w-0 items-center gap-1.5 truncate rounded px-1 text-sm font-medium hover:bg-slate-800" onClick={() => setEditingName(true)} disabled={readOnly}>
            <span className="truncate">{name || 'Projeto'}</span>{!readOnly && <Pencil size={12} className="shrink-0 text-slate-500" />}
          </button>
        )}
        {readOnly && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200"><Eye size={12} />Somente visualização</span>}
        {project && project.my_permission === 'edit' && <span className="hidden shrink-0 rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200 sm:inline">de {project.owner.name}</span>}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {!readOnly && (
            <span className="hidden text-xs text-slate-400 lg:inline">{saving ? 'Salvando…' : savedFlash ? 'Salvo' : dirty ? 'Alterações não salvas' : 'Tudo salvo'}</span>
          )}
          {!readOnly && <button className="btn-primary !py-1.5" onClick={save} disabled={saving || !dirty} title="Salvar (Ctrl+S)">{saving ? <Loader2 size={15} className="animate-spin" /> : savedFlash ? <Check size={15} /> : <Save size={15} />}<span className="hidden sm:inline">Salvar</span></button>}
          <button className="btn !py-1.5 text-slate-200 hover:bg-slate-800" onClick={() => setShowHistory(true)} title="Histórico de simulações"><History size={15} /><span className="hidden xl:inline">Histórico</span></button>
          <button className="btn !py-1.5 text-slate-200 hover:bg-slate-800" onClick={() => setSharing(true)} title="Compartilhar"><Share2 size={15} /><span className="hidden md:inline">Compartilhar</span></button>
          <button className="btn !py-1.5 text-slate-200 hover:bg-slate-800" onClick={report} disabled={reporting} title="Baixar relatório PDF">{reporting ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}<span className="hidden md:inline">PDF</span></button>
        </div>
      </TopBar>

      {error && loaded && <div className="bg-red-600 px-4 py-1.5 text-sm text-white">{error} <button className="ml-2 underline" onClick={() => setError('')}>fechar</button></div>}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="order-2 max-h-[45vh] shrink-0 overflow-y-auto border-r border-slate-200 bg-white lg:order-1 lg:max-h-none lg:w-80">
          {loaded && <InputPanel />}
        </aside>
        <main ref={mainRef} className="relative order-1 h-[55vh] min-w-0 flex-1 overflow-hidden lg:order-2 lg:h-auto">
          {loaded && <Scene3D key={projectId} onCanvas={c => { canvasRef.current = c }} />}
          {loaded && <ViewBar />}
          {loaded && <ViewPalette area={mainRef} />}
          {loaded && <QuickEdit area={mainRef} />}
          {collision && (
            <div className="absolute left-1/2 top-14 z-10 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white shadow-lg" role="alert" data-testid="collision-banner">
              <AlertTriangle size={15} className="shrink-0" />{collision}
            </div>
          )}
          {boomWarning && !collision && (
            <div className="absolute left-1/2 top-14 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-medium text-slate-900 shadow" role="status">
              <Wrench size={14} className="shrink-0" />{boomWarning}
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/85 px-3 py-2 text-xs text-slate-600 shadow backdrop-blur">
            {readOnly
              ? 'Arraste para girar a câmera · roda = zoom · Espaço = vistas · clique no guindaste ou na carga para ver os dados'
              : 'Clique no guindaste ou na carga para editar · arraste a carga para posicionar · Espaço = vistas · botão direito move a câmera'}
          </div>
          <button
            type="button" onClick={() => setShowResults(v => !v)}
            aria-expanded={showResults} aria-controls="painel-resultados"
            title={showResults ? 'Recolher painel de resultados' : 'Abrir painel de resultados'}
            className="absolute right-0 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-2 rounded-l-lg border border-r-0 border-slate-300 bg-white/95 px-1.5 py-3 text-slate-600 shadow-md transition hover:bg-amber-50 hover:text-amber-700"
          >
            {showResults ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            <span className="text-[11px] font-semibold uppercase tracking-wider [writing-mode:vertical-rl]">Resultados</span>
          </button>
        </main>
        <aside
          id="painel-resultados" aria-hidden={!showResults}
          className={`order-3 shrink-0 overflow-hidden bg-slate-50 transition-all duration-300 ease-in-out lg:max-h-none ${showResults ? 'max-h-[70vh] border-t border-slate-200 lg:w-[340px] lg:border-l lg:border-t-0' : 'max-h-0 lg:w-0'}`}
        >
          <div className="h-full max-h-[70vh] overflow-y-auto lg:max-h-none lg:w-[340px]" inert={!showResults}>
            {loaded && <ResultsPanel />}
          </div>
        </aside>
      </div>

      {showHistory && project && <HistoryDialog projectId={project.id} onClose={() => setShowHistory(false)} />}
      {sharing && project && <ShareDialog projectId={project.id} projectName={project.name} owner={project.owner} myPermission={project.my_permission} onClose={() => setSharing(false)} />}
      {conflict && (
        <Modal title="Projeto alterado por outra pessoa" onClose={() => setConflict('')}>
          <p className="text-sm">{conflict}</p>
          <p className="mt-2 text-sm text-slate-500">Recarregar traz a versão mais recente e descarta as suas alterações não salvas.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setConflict('')}>Continuar editando</button>
            <button className="btn-primary" onClick={() => { setConflict(''); load() }}>Recarregar projeto</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
