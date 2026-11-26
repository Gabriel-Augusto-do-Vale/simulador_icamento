import { create } from 'zustand'
import type { CraneModel, Project, Scene, SimResult } from '../types'

export type DragKind = 'load' | null
export type EditKind = 'crane' | 'load'
/** janelinha de edição aberta ao clicar no guindaste ou na carga (posição na tela) */
export interface Editing { kind: EditKind; x: number; y: number }

export const DEFAULT_LIMITS: Scene['limits'] = { near_pct: 75, max_pct: 90, over_pct: 100 }

interface EditorState {
  project: Project | null
  model: CraneModel | null
  scene: Scene
  modelId: string
  configId: string
  name: string
  description: string
  readOnly: boolean
  dirty: boolean
  result: SimResult | null
  dragging: DragKind
  selected: EditKind | null
  editing: Editing | null

  init: (p: Project, readOnly: boolean) => void
  reset: () => void
  setModel: (m: CraneModel) => void
  setModelId: (id: string) => void
  setConfigId: (id: string) => void
  setMeta: (patch: Partial<Pick<EditorState, 'name' | 'description'>>) => void
  setCrane: (patch: Partial<Pick<Scene['crane'], 'base_elevation_m'>>) => void
  setLoad: (patch: Partial<Scene['load']>) => void
  setBoom: (patch: Partial<Scene['boom']>) => void
  setLimits: (patch: Partial<Scene['limits']>) => void
  setResult: (r: SimResult | null) => void
  setDragging: (d: DragKind) => void
  setSelected: (s: EditKind | null) => void
  setEditing: (e: Editing | null) => void
  markSaved: (p: Project) => void
}

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d

export const DEFAULT_SCENE: Scene = {
  crane: { x: 0, z: 0, heading_deg: 0, base_elevation_m: 0 },
  load: { x: 0, z: -8, weight_kg: 2000, rigging_weight_kg: 0, hook_weight_kg: null, height_m: 1, width_m: 1.5, length_m: 2, ground_elevation_m: 0, lift_height_m: 3, rigging_height_m: 2, name: 'Carga' },
  boom: { mode: 'manual', length_m: null },
  limits: DEFAULT_LIMITS,
}

/**
 * O guindaste fica FIXO no centro da cena, com a frente do caminhão sempre na mesma direção.
 * Projetos antigos (em que o caminhão podia ser movido/girado) são convertidos mantendo
 * exatamente o mesmo raio e o mesmo ângulo de giro, que são o que entra no cálculo.
 */
export function normalizeScene(raw: Scene): Scene {
  const s = structuredClone(raw)
  const r = radiusOf(s), a = slewOf(s)
  s.crane = { x: 0, z: 0, heading_deg: 0, base_elevation_m: s.crane.base_elevation_m ?? 0 }
  s.load = { ...s.load, ...polar(r, a) }
  s.limits = { ...DEFAULT_LIMITS, ...(s.limits ?? {}) }
  return s
}

const EMPTY = {
  project: null, model: null, scene: DEFAULT_SCENE, modelId: '', configId: 'principal', name: '', description: '',
  readOnly: true, dirty: false, result: null, dragging: null, selected: null, editing: null,
} as const

export const useEditor = create<EditorState>((set, get) => ({
  ...EMPTY,

  // o modelo já carregado é mantido quando o novo projeto usa o mesmo guindaste
  init: (p, readOnly) => set(s => ({
    project: p, scene: normalizeScene(p.scene), modelId: p.crane_model_id, configId: p.config_id,
    name: p.name, description: p.description, readOnly, dirty: false, result: null,
    model: s.model?.id === p.crane_model_id ? s.model : null, selected: null, editing: null, dragging: null,
  })),
  reset: () => set({ ...EMPTY }),
  setModel: m => set({ model: m }),
  setModelId: id => set({ modelId: id, configId: 'principal', dirty: true, result: null, scene: { ...get().scene, boom: { mode: 'manual', length_m: null }, load: { ...get().scene.load, hook_weight_kg: null } } }),
  setConfigId: id => set({ configId: id, dirty: true, scene: { ...get().scene, boom: { ...get().scene.boom, mode: 'manual' }, load: { ...get().scene.load, hook_weight_kg: null } } }),
  setMeta: patch => set({ ...patch, dirty: true }),
  setCrane: patch => { if (get().readOnly) return; set(s => ({ dirty: true, scene: { ...s.scene, crane: { ...s.scene.crane, ...patch } } })) },
  setLoad: patch => { if (get().readOnly) return; set(s => ({ dirty: true, scene: { ...s.scene, load: { ...s.scene.load, ...clean(patch) } } })) },
  setBoom: patch => { if (get().readOnly) return; set(s => ({ dirty: true, scene: { ...s.scene, boom: { ...s.scene.boom, ...patch } } })) },
  setLimits: patch => { if (get().readOnly) return; set(s => ({ dirty: true, scene: { ...s.scene, limits: { ...s.scene.limits, ...patch } } })) },
  setResult: r => set({ result: r }),
  setDragging: d => set({ dragging: d }),
  setSelected: s => set({ selected: s }),
  setEditing: e => set({ editing: e, selected: e ? e.kind : get().selected }),
  markSaved: p => set({ project: p, dirty: false }),
}))

function clean<T extends object>(patch: T): T {
  const out = { ...patch } as Record<string, unknown>
  for (const k of ['x', 'z']) if (typeof out[k] === 'number') out[k] = round(out[k] as number, 3)
  return out as T
}

// ----- geometria auxiliar (mesma convenção do backend)
export function radiusOf(scene: Scene) {
  return Math.hypot(scene.load.x - scene.crane.x, scene.load.z - scene.crane.z)
}
/** ângulo de giro: direção da carga em relação à frente do caminhão, em (-180, 180] */
export function slewOf(scene: Scene) {
  const phi = (Math.atan2(scene.load.x - scene.crane.x, scene.load.z - scene.crane.z) * 180) / Math.PI
  const a = ((phi - scene.crane.heading_deg + 180) % 360 + 360) % 360 - 180
  return a === -180 ? 180 : a
}
/** posição da carga a partir do raio e do ângulo de giro (guindaste fixo em 0, 0) */
export function polar(radius: number, slewDeg: number) {
  const b = (slewDeg * Math.PI) / 180
  return { x: round(radius * Math.sin(b), 3), z: round(radius * Math.cos(b), 3) }
}
