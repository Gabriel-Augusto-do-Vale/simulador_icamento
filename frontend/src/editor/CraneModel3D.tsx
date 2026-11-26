import { Line } from '@react-three/drei'
import Label3D from './Label3D'
import type { ThreeEvent } from '@react-three/fiber'
import { useEditor } from './store'
import type { CollisionPart, CraneConfig, CraneModel, Scene, SimResult } from '../types'

const rad = (d: number) => (d * Math.PI) / 180

/**
 * Guindaste montado com primitivas (caixas e cilindros) a partir das dimensões do catálogo.
 * Sistema local: +Z = frente do caminhão, origem = centro de giro, Y = altura.
 */
export default function CraneModel3D({ model, cfg, scene, result }: { model: CraneModel; cfg: CraneConfig; scene: Scene; result: SimResult | null }) {
  const selected = useEditor(s => s.selected === 'crane')
  const t = model.geometry.truck
  const front = t.rotation_center_from_front_m
  const rear = front - t.length_m
  const W = t.width_m
  const pivotH = model.geometry.pivot_height_m
  const base = scene.crane.base_elevation_m > 0 ? scene.crane.base_elevation_m : 0

  // lança: usa a geometria calculada; se inviável, mostra lança apontando para a carga em ângulo "de espera"
  const slew = result?.slew_angle_deg ?? 180
  const boomLen = result?.boom_length_m ?? scene.boom.length_m ?? cfg.boom.min_length_m
  const boomAngle = result?.boom_angle_deg ?? 12
  const jib = cfg.jib
  const hasGeo = !!result?.geometry

  // topo do gancho, relativo à base do guindaste
  const L = scene.load
  const hookWorldY = L.ground_elevation_m + L.lift_height_m + L.height_m + L.rigging_height_m
  const tip = result?.geometry?.tip ?? [boomLen * Math.cos(rad(boomAngle)), pivotH + boomLen * Math.sin(rad(boomAngle))]

  const nSections = cfg.boom.discrete_lengths && cfg.kind === 'main' ? 4 : 3
  const secLen = Math.min(cfg.boom.min_length_m, boomLen)
  const sections = Array.from({ length: nSections }, (_, i) => {
    const start = (i * (boomLen - secLen)) / (nSections - 1)
    const size = 0.75 - i * 0.12
    return { start, len: secLen, size }
  })

  // o guindaste é fixo: clicar nele abre a janelinha de edição (raio, giro, lança, JIB...)
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta <= 4) useEditor.getState().setEditing({ kind: 'crane', x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })
  }
  const over = () => { document.body.style.cursor = 'pointer' }
  const out = () => { document.body.style.cursor = '' }
  const bodyColor = selected ? '#e2e8f0' : '#f8fafc'
  // partes em que a carga encosta ficam vermelhas
  const hitParts = new Set((result?.collisions ?? []).map(c => c.part))
  const RED = '#dc2626'
  const tint = (part: CollisionPart, normal: string) => (hitParts.has(part) ? RED : normal)

  const wheelsZ = [front - 1.4, rear + 2.6, rear + 1.2]
  const outriggers = [front - t.outrigger_front_from_front_m, front - t.outrigger_rear_from_front_m]

  return (
    <group position={[scene.crane.x, base, scene.crane.z]} rotation-y={rad(scene.crane.heading_deg)}>
      {/* chassi + carroceria (clicável para editar) */}
      <group onClick={click} onPointerOver={over} onPointerOut={out}>
        <mesh position={[0, 1.05, (front - t.cab_length_m + rear) / 2]} castShadow>
          <boxGeometry args={[W * 0.95, 0.7, front - t.cab_length_m - rear]} />
          <meshStandardMaterial color={tint('caminhao', '#475569')} />
        </mesh>
        <mesh position={[0, 1.9, front - t.cab_length_m / 2]} castShadow>
          <boxGeometry args={[W, 2.2, t.cab_length_m]} />
          <meshStandardMaterial color={tint('cabine', bodyColor)} />
        </mesh>
        <mesh position={[0, 2.25, front - 0.02]}>
          <boxGeometry args={[W * 0.85, 0.9, 0.05]} />
          <meshStandardMaterial color="#1e3a5f" metalness={0.3} roughness={0.2} />
        </mesh>
        {wheelsZ.map(z => [-1, 1].map(s => (
          <mesh key={`${z}${s}`} position={[s * (W / 2 - 0.15), 0.5, z]} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.5, 0.5, 0.45, 20]} />
            <meshStandardMaterial color="#111827" />
          </mesh>
        )))}
        {/* sapatas estendidas */}
        {outriggers.map(z => (
          <group key={z}>
            <mesh position={[0, 0.9, z]} castShadow>
              <boxGeometry args={[t.outrigger_spread_m, 0.3, 0.35]} />
              <meshStandardMaterial color={tint('sapatas', '#334155')} />
            </mesh>
            {[-1, 1].map(s => (
              <group key={s}>
                <mesh position={[(s * t.outrigger_spread_m) / 2, 0.45, z]}><boxGeometry args={[0.2, 0.9, 0.2]} /><meshStandardMaterial color={tint('sapatas', '#334155')} /></mesh>
                <mesh position={[(s * t.outrigger_spread_m) / 2, 0.04, z]}><boxGeometry args={[0.7, 0.08, 0.7]} /><meshStandardMaterial color={tint('sapatas', '#f59e0b')} /></mesh>
              </group>
            ))}
          </group>
        ))}
      </group>

      {/* superestrutura giratória */}
      <group rotation-y={rad(slew)} onClick={click} onPointerOver={over} onPointerOut={out}>
        <mesh position={[0, 1.7, -0.6]} castShadow>
          <boxGeometry args={[2.3, 1.1, 3.2]} />
          <meshStandardMaterial color={tint('base_giratoria', t.superstructure_color)} />
        </mesh>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[1.0, 1.1, 0.4, 24]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        {/* lança telescópica */}
        <group position={[0, pivotH, 0]} rotation-x={-rad(boomAngle)}>
          {sections.map((s, i) => (
            <mesh key={i} position={[0, 0, s.start + s.len / 2]} castShadow>
              <boxGeometry args={[s.size, s.size * 1.2, s.len]} />
              <meshStandardMaterial color={tint('lanca', i % 2 ? '#e5e7eb' : t.boom_color)} />
            </mesh>
          ))}
          {jib && (
            <group position={[0, 0, boomLen]} rotation-x={rad(jib.offset_deg)}>
              <mesh position={[0, 0, jib.length_m / 2]} castShadow>
                <boxGeometry args={[0.28, 0.35, jib.length_m]} />
                <meshStandardMaterial color={tint('lanca', '#fbbf24')} />
              </mesh>
            </group>
          )}
        </group>
        {/* cilindro de elevação */}
        <Line points={[[0, 1.9, -0.2], [0, pivotH + Math.sin(rad(boomAngle)) * boomLen * 0.35, Math.cos(rad(boomAngle)) * boomLen * 0.35]]} color="#94a3b8" lineWidth={5} />
        {/* cabo do guincho até o gancho */}
        {hasGeo && (
          <>
            <Line points={[[0, tip[1], tip[0]], [0, hookWorldY - base, tip[0]]]} color="#111827" lineWidth={1.4} />
            <mesh position={[0, hookWorldY - base + 0.25, tip[0]]}>
              <boxGeometry args={[0.35, 0.5, 0.25]} />
              <meshStandardMaterial color="#f59e0b" />
            </mesh>
          </>
        )}
      </group>

      <Label3D position={[0, 4.2, front - t.cab_length_m / 2]} color="#0f172a" size={0.03} opacity={0.9} text={model.name} />
    </group>
  )
}
