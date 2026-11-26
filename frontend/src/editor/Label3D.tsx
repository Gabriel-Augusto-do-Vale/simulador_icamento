import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

/**
 * Etiqueta de texto desenhada dentro da própria cena 3D (sprite), sempre de frente para a câmera.
 * Substitui as etiquetas em HTML sobre o canvas: não intercepta cliques e não deixa nada
 * pendurado na página ao sair do editor.
 */
export default function Label3D({ text, color = '#0f172a', position, size = 0.03, opacity = 1 }: {
  text: string; color?: string; position: [number, number, number]; /** altura na tela, como fração da altura da vista (tamanho constante, legível em qualquer zoom) */ size?: number; opacity?: number
}) {
  const { tex, aspect } = useMemo(() => {
    const font = '600 40px system-ui, -apple-system, "Segoe UI", sans-serif'
    const c = document.createElement('canvas')
    let g = c.getContext('2d')!
    g.font = font
    const w = Math.ceil(g.measureText(text).width) + 44
    c.width = w; c.height = 72
    g = c.getContext('2d')!
    g.fillStyle = color; g.beginPath(); g.roundRect(2, 2, w - 4, 68, 14); g.fill()
    g.fillStyle = '#ffffff'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(text, w / 2, 38)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    return { tex: t, aspect: w / 72 }
  }, [text, color])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <sprite position={position} scale={[size * aspect, size, 1]} renderOrder={11} raycast={() => null}>
      <spriteMaterial map={tex} depthTest={false} transparent opacity={opacity} sizeAttenuation={false} />
    </sprite>
  )
}
