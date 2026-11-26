export type Role = 'admin' | 'user'
export type Status = 'ok' | 'near' | 'max' | 'over' | 'blocked'
export type Permission = 'owner' | 'edit' | 'view'

export interface User {
  id: string; email: string; name: string; role: Role; is_active: boolean
  must_change_password: boolean; created_at: string; last_login_at?: string | null
}
export interface UserBrief { id: string; email: string; name: string }

export interface Scene {
  crane: { x: number; z: number; heading_deg: number; base_elevation_m: number }
  load: {
    x: number; z: number; weight_kg: number; rigging_weight_kg: number; hook_weight_kg: number | null
    height_m: number; width_m: number; length_m: number; ground_elevation_m: number
    lift_height_m: number; rigging_height_m: number; name: string
  }
  boom: { mode: 'auto' | 'manual'; length_m: number | null }
  /** percentuais de utilização que separam as situações (definidos em cada projeto) */
  limits: { near_pct: number; max_pct: number; over_pct: number }
}
export type CollisionPart = 'cabine' | 'caminhao' | 'sapatas' | 'base_giratoria' | 'lanca'
export interface Collision { part: CollisionPart; label: string }

export interface ResultSummary {
  status: Status; status_label: string; utilization: number | null; capacity_kg: number | null
  effective_load_kg: number; radius_m: number; sector_label: string; boom_length_m: number | null
  collisions?: Collision[]
}

export interface ProjectListItem {
  id: string; name: string; description: string; crane_model_id: string; config_id: string
  owner: UserBrief; my_permission: Permission; result_summary: ResultSummary | null
  shared_count: number; updated_at: string; updated_by: UserBrief | null
}
export interface Project extends ProjectListItem { scene: Scene; version: number; created_at: string }
export interface Share { user: UserBrief; permission: 'view' | 'edit'; created_at: string }

export interface CraneConfigSummary { id: string; label: string; kind: 'main' | 'jib' }
export interface CraneSummary {
  id: string; brand: string; name: string; manufacturer: string; description: string
  configurations: CraneConfigSummary[]
}
export interface CraneTable { axis: 'radius' | 'angle'; keys: number[]; columns: { boom_length_m: number | null; parts_of_line: number | null; values: (number | null)[] }[]; sha256?: string; integrity_ok?: boolean; blocked?: boolean }
export interface CraneConfig extends CraneConfigSummary {
  hook_weight_kg: number; hook_weight_note: string
  boom: { min_length_m: number; max_length_m: number; discrete_lengths: boolean; max_angle_deg: number }
  jib: { length_m: number; offset_deg: number } | null
  tables: Record<string, CraneTable>
}
export interface CraneModel extends Omit<CraneSummary, 'configurations'> {
  source: string; chart_notes: string[]
  geometry: {
    pivot_height_m: number; hook_clearance_m: number
    truck: {
      length_m: number; width_m: number; cab_length_m: number; rotation_center_from_front_m: number
      outrigger_spread_m: number; outrigger_front_from_front_m: number; outrigger_rear_from_front_m: number
      superstructure_color: string; boom_color: string
    }
  }
  sectors: { id: string; label: string; ranges: [number, number][] }[]
  configurations: CraneConfig[]
  integrity?: { ok: boolean; violations: { config_id: string; sector_id: string }[] }
}

export interface CapacityBand {
  sector_id: string; ranges: [number, number][]; r_inner: number; r_outer: number
  capacity_kg: number; status: Status
}
export interface SimResult {
  status: Status; status_label: string
  radius_m: number; slew_angle_deg: number; sector_id: string | null; sector_label: string
  load_kg: number; hook_kg: number; rigging_kg: number; effective_load_kg: number
  required_hook_height_m: number; capacity_kg: number | null; utilization: number | null
  margin_kg: number | null; max_payload_kg: number | null
  boom_length_m: number | null; boom_angle_deg: number | null; tip_height_m: number | null
  hook_height_available_m: number | null
  table_ref: { axis: string; key: number; boom_column_m: number | null; parts_of_line: number | null } | null
  geometry: { pivot: [number, number]; boom_tip: [number, number]; tip: [number, number]; hook: [number, number] } | null
  reasons: string[]; notes: string[]
  collisions: Collision[]
  thresholds: { near: number; max: number; over: number }
  capacity_map?: CapacityBand[]
}
