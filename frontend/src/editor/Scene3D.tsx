import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Grid, Line, OrbitControls } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useEditor, radiusOf } from './store'
import { STATUS } from '../lib/format'
import CraneModel3D from './CraneModel3D'
import Label3D from './Label3D'
import type { CapacityBand, Scene, SimResult } from '../types'

const rad = (d: number) => (d * Math.PI) / 180
const snap = (v: number) => Math.round(v * 10) / 10

export default function Scene3D({ onCanvas }: { onCanvas?: (c: HTMLCanvasElement) => void }) {
  const dragging = useEditor(s => s.dragging)
  return (
    <Canvas shadows="percentage" camera={{ position: [22, 20, 22], fov: 45, near: 0.1, far: 1000 }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      onCreated={({ gl }) => onCanvas?.(gl.domElement)}
      onPointerMissed={() => { const st = useEditor.getState(); st.setSelected(null); st.setEditing(null) }}>
      <color attach="background" args={['#dfe7ef']} />
      <fog attach="fog" args={['#dfe7ef', 90, 220]} />
      <hemisphereLight args={['#ffffff', '#9aa5b1', 0.9]} />
      <directionalLight position={[30, 50, 20]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={60} shadow-camera-bottom={-60} />
      <SceneContent />
      {/* mouse parecido com CAD: esquerdo ou botão do meio giram, direito (ou Ctrl + arrastar) move, roda = zoom */}
      <OrbitControls makeDefault enabled={!dragging} maxPolarAngle={Math.PI / 2} minDistance={5} maxDistance={220}
        mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }} />
    </Canvas>
  )
}

function SceneContent() {
  const scene = useEditor(s => s.scene)
  const model = useEditor(s => s.model)
  const result = useEditor(s => s.result)
  const configId = useEditor(s => s.configId)
  const cfg = model?.configurations.find(c => c.id === configId) ?? null
  const status = result?.status ?? 'blocked'

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#d9d6cf" />
      </mesh>
      <Grid args={[200, 200]} cellSize={1} sectionSize={5} cellColor="#c2bdb3" sectionColor="#9c968a" fadeDistance={140} fadeStrength={1.5} infiniteGrid position-y={0.005} />
      {model && <SlewDial front={model.geometry.truck.rotation_center_from_front_m}
        rear={model.geometry.truck.rotation_center_from_front_m - model.geometry.truck.length_m}
        side={model.geometry.truck.outrigger_spread_m / 2} />}
      <DragPlane />
      <ViewController />
      {scene.crane.base_elevation_m !== 0 && <Platform x={scene.crane.x} z={scene.crane.z} h={scene.crane.base_elevation_m} size={16} />}
      {scene.load.ground_elevation_m !== 0 && <Platform x={scene.load.x} z={scene.load.z} h={scene.load.ground_elevation_m} size={Math.max(scene.load.length_m, scene.load.width_m) + 3} />}
      {result?.capacity_map && <CapacityRings bands={result.capacity_map} scene={scene} />}
      {model && cfg && <CraneModel3D model={model} cfg={cfg} scene={scene} result={result} />}
      <Load scene={scene} result={result} status={status} />
      <RadiusLine scene={scene} result={result} />
    </>
  )
}

/** marcas de ângulo de giro em volta do guindaste: 0° = frente do caminhão, 180° = traseira */
function SlewDial({ front, rear, side }: { front: number; rear: number; side: number }) {
  const marks: { text: string; pos: [number, number, number] }[] = [
    { text: '0°', pos: [0, 0.5, front + 1.6] },
    { text: '180°', pos: [0, 0.5, rear - 1.6] },
    { text: '90°', pos: [side + 1.4, 0.5, 0] },
    { text: '−90°', pos: [-side - 1.4, 0.5, 0] },
  ]
  return <>{marks.map(m => <Label3D key={m.text} text={m.text} color="#334155" position={m.pos} size={0.02} opacity={0.75} />)}</>
}

/** plano invisível que recebe os movimentos do mouse enquanto a carga é arrastada */
function DragPlane() {
  const dragging = useEditor(s => s.dragging)
  const offset = useRef<[number, number] | null>(null)
  useEffect(() => {
    const up = () => { useEditor.getState().setDragging(null); offset.current = null }
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [])
  if (!dragging) return null
  const move = (e: ThreeEvent<PointerEvent>) => {
    const st = useEditor.getState()
    const { x, z } = e.point
    // no primeiro quadro o plano ainda não foi posicionado: ignora pontos fora do chão
    if (Math.abs(e.point.y - 0.05) > 0.02) return
    const obj = st.scene.load
    if (!offset.current) offset.current = [obj.x - x, obj.z - z]
    st.setLoad({ x: snap(x + offset.current[0]), z: snap(z + offset.current[1]) })
  }
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.05} onPointerMove={move}>
      <planeGeometry args={[1000, 1000]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  )
}

export type ViewName = 'front' | 'back' | 'left' | 'right' | 'top' | 'iso' | 'fit'
/** direção da câmera (a partir do alvo) em cada vista padrão; +Z = frente do caminhão */
const VIEW_DIR: Record<ViewName, [number, number, number]> = {
  front: [0, 0.02, 1], back: [0, 0.02, -1], left: [1, 0.02, 0], right: [-1, 0.02, 0],
  top: [0, 1, -0.002], iso: [1, 1, 1], fit: [0.75, 0.8, 0.85],
}

/** vistas padrão (frente, trás, laterais, topo, isométrica) com transição suave da câmera */
function ViewController() {
  const { controls, camera } = useThree() as unknown as { controls: { target: THREE.Vector3; update: () => void } | null; camera: THREE.Camera }
  const anim = useRef<{ p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; k: number } | null>(null)
  useEffect(() => {
    if (!controls) return
    const go = (name: ViewName, instant = false) => {
      const st = useEditor.getState()
      const s = st.scene
      const tipH = st.result?.tip_height_m ?? 6
      const r = radiusOf(s)
      const target = new THREE.Vector3(s.load.x / 2, Math.min(15, Math.max(3, tipH / 2)), s.load.z / 2)
      const dist = Math.max(30, r * 2.6, tipH * 2.6)
      const dir = new THREE.Vector3(...VIEW_DIR[name]).normalize()
      const pos = target.clone().addScaledVector(dir, dist)
      if (instant) { controls.target.copy(target); camera.position.copy(pos); controls.update(); anim.current = null; return }
      anim.current = { p0: camera.position.clone(), p1: pos, t0: controls.target.clone(), t1: target, k: 0 }
    }
    const onView = (e: Event) => go(((e as CustomEvent).detail as ViewName) ?? 'fit')
    const onFocus = () => go('fit')
    window.addEventListener('scene:view', onView)
    window.addEventListener('scene:focus', onFocus)
    go('fit', true)
    return () => { window.removeEventListener('scene:view', onView); window.removeEventListener('scene:focus', onFocus) }
  }, [controls, camera])
  useFrame((_, dt) => {
    const a = anim.current
    if (!a || !controls) return
    a.k = Math.min(1, a.k + dt / 0.45)
    const e = 1 - (1 - a.k) ** 3
    camera.position.lerpVectors(a.p0, a.p1, e)
    controls.target.lerpVectors(a.t0, a.t1, e)
    controls.update()
    if (a.k >= 1) anim.current = null
  })
  return null
}

function Platform({ x, z, h, size }: { x: number; z: number; h: number; size: number }) {
  const hh = Math.abs(h)
  return (
    <mesh position={[x, h > 0 ? h / 2 : -0.01, z]} receiveShadow castShadow>
      <boxGeometry args={[size, h > 0 ? hh : 0.02, size]} />
      <meshStandardMaterial color={h > 0 ? '#a8a29e' : '#78716c'} />
    </mesh>
  )
}

function Load({ scene, result, status }: { scene: Scene; result: SimResult | null; status: keyof typeof STATUS }) {
  const L = scene.load
  const readOnly = useEditor(s => s.readOnly)
  const selected = useEditor(s => s.selected === 'load')
  const hit = !!result?.collisions?.length
  const color = hit ? '#dc2626' : STATUS[status].color
  const baseY = L.ground_elevation_m
  const liftedY = baseY + L.lift_height_m
  const heading = rad(scene.crane.heading_deg + (result?.slew_angle_deg ?? 0))
  const hookY = liftedY + L.height_m + L.rigging_height_m
  const corners = useMemo(() => {
    const hw = L.width_m / 2, hl = L.length_m / 2
    return [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]] as [number, number][]
  }, [L.width_m, L.length_m])

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    useEditor.getState().setSelected('load')
    if (!readOnly) useEditor.getState().setDragging('load')
  }
  // clique sem arrastar abre a janelinha de edição da carga
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta <= 4) useEditor.getState().setEditing({ kind: 'load', x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })
  }
  return (
    <group position={[L.x, 0, L.z]}>
      {/* posição de origem no chão (pegada) */}
      <mesh position-y={baseY + 0.02} rotation-x={-Math.PI / 2} rotation-z={heading}>
        <planeGeometry args={[L.width_m, L.length_m]} />
        <meshBasicMaterial color={color} transparent opacity={0.25} />
      </mesh>
      <group rotation-y={heading}>
        <mesh position-y={liftedY + L.height_m / 2} castShadow onPointerDown={down} onClick={click}
          onPointerOver={() => { document.body.style.cursor = readOnly ? 'pointer' : 'grab' }} onPointerOut={() => { document.body.style.cursor = '' }}>
          <boxGeometry args={[L.width_m, L.height_m, L.length_m]} />
          <meshStandardMaterial color={color} roughness={0.6} emissive={selected ? color : '#000'} emissiveIntensity={selected ? 0.25 : 0} />
        </mesh>
        <lineSegments position-y={liftedY + L.height_m / 2}>
          <edgesGeometry args={[new THREE.BoxGeometry(L.width_m, L.height_m, L.length_m)]} />
          <lineBasicMaterial color={hit ? '#7f1d1d' : '#111827'} />
        </lineSegments>
        {/* lingas */}
        {corners.map(([cx, cz], i) => (
          <Line key={i} points={[[cx * 0.9, liftedY + L.height_m, cz * 0.9], [0, hookY, 0]]} color="#1f2937" lineWidth={1.5} />
        ))}
        {L.lift_height_m > 0.05 && <Line points={[[0, baseY + 0.05, 0], [0, liftedY, 0]]} color={color} lineWidth={1} dashed dashSize={0.3} gapSize={0.2} />}
      </group>
      <Label3D position={[0, liftedY + L.height_m + 0.9, 0]} color={color} size={0.03}
        text={`${hit ? 'COLISÃO · ' : ''}${L.name || 'Carga'} · ${Math.round(L.weight_kg).toLocaleString('pt-BR')} kg`} />
    </group>
  )
}

function RadiusLine({ scene, result }: { scene: Scene; result: SimResult | null }) {
  const y = Math.max(scene.crane.base_elevation_m, 0) + 0.08
  const r = radiusOf(scene)
  if (r < 0.2) return null
  const f = 0.68 // mais perto da carga, para não ficar sobre o caminhão
  const mid: [number, number, number] = [scene.crane.x + (scene.load.x - scene.crane.x) * f, y + 0.3, scene.crane.z + (scene.load.z - scene.crane.z) * f]
  return (
    <>
      <Line points={[[scene.crane.x, y, scene.crane.z], [scene.load.x, y, scene.load.z]]} color="#0f172a" lineWidth={2} dashed dashSize={0.5} gapSize={0.3} />
      <Label3D position={mid} color="#0f172a" size={0.026} opacity={0.9}
        text={`R = ${r.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m${result ? ` · ${result.slew_angle_deg.toLocaleString('pt-BR')}°` : ''}`} />
    </>
  )
}

/** anéis coloridos no chão: onde a carga atual ficaria verde/amarela/laranja/vermelha */
function CapacityRings({ bands, scene }: { bands: CapacityBand[]; scene: Scene }) {
  const y = scene.crane.base_elevation_m > 0 ? scene.crane.base_elevation_m + 0.03 : 0.03
  const meshes = useMemo(() => {
    const out: { key: string; geo: THREE.RingGeometry; color: string }[] = []
    bands.forEach((b, i) => b.ranges.forEach(([a0, a1], j) => {
      const start = rad(scene.crane.heading_deg + a0) - Math.PI / 2
      const geo = new THREE.RingGeometry(Math.max(b.r_inner, 0.4), b.r_outer, Math.max(8, Math.ceil((a1 - a0) / 3)), 1, start, rad(a1 - a0))
      out.push({ key: `${i}-${j}`, geo, color: STATUS[b.status].color })
    }))
    return out
  }, [bands, scene.crane.heading_deg])
  useEffect(() => () => meshes.forEach(m => m.geo.dispose()), [meshes])
  return (
    <group position={[scene.crane.x, y, scene.crane.z]} rotation-x={-Math.PI / 2}>
      {meshes.map(m => (
        <mesh key={m.key} geometry={m.geo} renderOrder={1}>
          <meshBasicMaterial color={m.color} transparent opacity={0.32} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}
