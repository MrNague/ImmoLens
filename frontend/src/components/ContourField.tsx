import { useEffect, useRef } from 'react'

/**
 * Decorative contour lines, like an elevation map, drawn on a canvas.
 * The field drifts slowly; the pointer and occasional drops send ripples
 * through it like through water. It shows no data and is hidden from
 * assistive technology. With `interactive` off, or when the user prefers
 * reduced motion, it draws one still frame.
 */

type Props = {
  interactive?: boolean
  /** Number of contour levels across the field. */
  levels?: number
  /** Base opacity of the lines, 0–1. */
  intensity?: number
  seed?: number
  className?: string
}

type Ripple = { x: number; y: number; born: number; amp: number }

const CELL = 10
const FRAME_MS = 1000 / 30
const RIPPLE_SPEED = 0.16 // px per ms
const RIPPLE_LIFE = 3200 // ms
const MAX_RIPPLES = 14

/** Classic 2D Perlin noise with a fixed permutation, so every visit looks the same. */
function makeNoise(seed: number) {
  const p = new Uint8Array(512)
  const base = Array.from({ length: 256 }, (_, i) => i)
  let s = seed >>> 0 || 1
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0
    const j = s % (i + 1)
    ;[base[i], base[j]] = [base[j], base[i]]
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255]
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const grad = (h: number, x: number, y: number) => {
    const v = h & 3
    return (v & 1 ? -x : x) + (v & 2 ? -y : y)
  }
  return (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const X = xi & 255
    const Y = yi & 255
    const xf = x - xi
    const yf = y - yi
    const u = fade(xf)
    const v = fade(yf)
    const aa = p[p[X] + Y]
    const ab = p[p[X] + Y + 1]
    const ba = p[p[X + 1] + Y]
    const bb = p[p[X + 1] + Y + 1]
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf))
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1))
    return x1 + v * (x2 - x1)
  }
}

export default function ContourField({ interactive = true, levels = 28, intensity = 1, seed = 7, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const animate = interactive && !reduced
    const noise = makeNoise(seed)
    const ripples: Ripple[] = []
    const pointer = { x: -1e4, y: -1e4, on: false, lastDrop: 0 }

    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let field = new Float32Array(0)
    let raf = 0
    let last = 0
    let visible = true
    let nextRain = 0

    function resize() {
      const rect = host!.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, Math.round(rect.width))
      height = Math.max(1, Math.round(rect.height))
      canvas!.width = Math.round(width * dpr)
      canvas!.height = Math.round(height * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(width / CELL) + 1
      rows = Math.ceil(height / CELL) + 1
      field = new Float32Array(cols * rows)
    }

    function sample(now: number) {
      const t = now * 0.00004
      const live = ripples.filter((r) => now - r.born < RIPPLE_LIFE)
      ripples.length = 0
      ripples.push(...live)
      for (let j = 0; j < rows; j++) {
        const y = j * CELL
        for (let i = 0; i < cols; i++) {
          const x = i * CELL
          let v =
            0.66 * noise(x / 320 + t, y / 320 - t * 0.6) +
            0.28 * noise(x / 150 - t * 1.4 + 17, y / 150 + t + 5) +
            0.06 * noise(x / 70 + 31, y / 70 - t * 2)
          if (pointer.on) {
            const dx = x - pointer.x
            const dy = y - pointer.y
            v += 0.32 * Math.exp(-(dx * dx + dy * dy) / 9000)
          }
          for (const r of ripples) {
            const age = now - r.born
            const dx = x - r.x
            const dy = y - r.y
            const d = Math.sqrt(dx * dx + dy * dy)
            const off = d - age * RIPPLE_SPEED
            if (off > -60 && off < 60) {
              v += r.amp * Math.exp(-age / 1100) * Math.exp(-(off * off) / 700) * Math.cos(off / 9)
            }
          }
          field[j * cols + i] = v
        }
      }
    }

    function draw(now: number) {
      sample(now)
      ctx!.clearRect(0, 0, width, height)
      const lo = -0.75
      const hi = 0.75
      const step = (hi - lo) / levels
      for (let k = 1; k < levels; k++) {
        const level = lo + k * step
        const major = k % 4 === 0
        ctx!.beginPath()
        for (let j = 0; j < rows - 1; j++) {
          for (let i = 0; i < cols - 1; i++) {
            const a = field[j * cols + i]
            const b = field[j * cols + i + 1]
            const c = field[(j + 1) * cols + i + 1]
            const d = field[(j + 1) * cols + i]
            const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)
            if (idx === 0 || idx === 15) continue
            const x = i * CELL
            const y = j * CELL
            const top = () => [x + (CELL * (level - a)) / (b - a), y] as const
            const right = () => [x + CELL, y + (CELL * (level - b)) / (c - b)] as const
            const bottom = () => [x + (CELL * (level - d)) / (c - d), y + CELL] as const
            const left = () => [x, y + (CELL * (level - a)) / (d - a)] as const
            const seg = (p: readonly [number, number], q: readonly [number, number]) => {
              ctx!.moveTo(p[0], p[1])
              ctx!.lineTo(q[0], q[1])
            }
            switch (idx) {
              case 1:
              case 14:
                seg(left(), bottom())
                break
              case 2:
              case 13:
                seg(bottom(), right())
                break
              case 3:
              case 12:
                seg(left(), right())
                break
              case 4:
              case 11:
                seg(top(), right())
                break
              case 6:
              case 9:
                seg(top(), bottom())
                break
              case 7:
              case 8:
                seg(left(), top())
                break
              case 5:
                seg(left(), top())
                seg(bottom(), right())
                break
              case 10:
                seg(top(), right())
                seg(left(), bottom())
                break
            }
          }
        }
        if (major) {
          // A wide, faint stroke under the major lines reads as a soft glow.
          ctx!.lineWidth = 5
          ctx!.strokeStyle = `rgba(94, 200, 255, ${0.1 * intensity})`
          ctx!.stroke()
        }
        ctx!.lineWidth = major ? 1.5 : 1
        ctx!.strokeStyle = major ? `rgba(160, 225, 255, ${0.72 * intensity})` : `rgba(84, 160, 255, ${0.4 * intensity})`
        ctx!.stroke()
      }

      // Light up the lines around the pointer, like light caught on water.
      if (pointer.on) {
        const glow = ctx!.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 220)
        glow.addColorStop(0, 'rgba(160, 240, 255, 0.95)')
        glow.addColorStop(1, 'rgba(160, 240, 255, 0)')
        ctx!.globalCompositeOperation = 'source-atop'
        ctx!.fillStyle = glow
        ctx!.fillRect(0, 0, width, height)
        ctx!.globalCompositeOperation = 'source-over'
      }
    }

    function frame(now: number) {
      raf = requestAnimationFrame(frame)
      if (!visible || now - last < FRAME_MS) return
      last = now
      if (now > nextRain) {
        ripples.push({ x: Math.random() * width, y: Math.random() * height, born: now, amp: 0.22 })
        nextRain = now + 1800 + Math.random() * 2600
      }
      draw(now)
    }

    function onMove(e: PointerEvent) {
      const rect = host!.getBoundingClientRect()
      pointer.x = e.clientX - rect.left
      pointer.y = e.clientY - rect.top
      pointer.on = true
      const now = performance.now()
      if (now - pointer.lastDrop > 140) {
        pointer.lastDrop = now
        ripples.push({ x: pointer.x, y: pointer.y, born: now, amp: 0.3 })
        if (ripples.length > MAX_RIPPLES) ripples.shift()
      }
    }

    function onLeave() {
      pointer.on = false
    }

    resize()
    draw(performance.now())

    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      resize()
      draw(performance.now())
    })
    ro?.observe(host)

    if (!animate) return () => ro?.disconnect()

    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
          })
    io?.observe(host)
    host.addEventListener('pointermove', onMove)
    host.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      io?.disconnect()
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
    }
  }, [interactive, levels, intensity, seed])

  return <canvas ref={ref} className={`contour${className ? ` ${className}` : ''}`} aria-hidden="true" />
}
