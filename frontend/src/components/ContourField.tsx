import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * Decorative contour lines, like an elevation map, drawn on a canvas that
 * fills its parent. The field drifts slowly; the pointer and occasional drops
 * send ripples through it like through water. It shows no data and is hidden
 * from assistive technology. With `interactive` off, or when the user prefers
 * reduced motion, it draws one still frame.
 *
 * `tone` picks the line colours: 'dark' for dark surfaces, 'light' for white
 * ones, 'auto' follows the page theme (data-theme on <html>).
 */

type Tone = 'dark' | 'light' | 'auto'

type Props = {
  interactive?: boolean
  /** Number of contour levels across the field. */
  levels?: number
  /** Opacity multiplier for the lines, 0–1. */
  intensity?: number
  seed?: number
  tone?: Tone
  className?: string
}

type Ripple = { x: number; y: number; born: number; amp: number }

type Palette = { minor: string; major: string; glow: string; light: string }

const PALETTES: Record<'dark' | 'light', (k: number) => Palette> = {
  dark: (k) => ({
    minor: `rgba(84, 160, 255, ${0.4 * k})`,
    major: `rgba(160, 225, 255, ${0.72 * k})`,
    glow: `rgba(94, 200, 255, ${0.1 * k})`,
    light: 'rgba(160, 240, 255, 0.95)',
  }),
  // Tuned for intensity 0.6, the backdrop default.
  light: (k) => ({
    minor: `rgba(31, 95, 224, ${0.17 * k})`,
    major: `rgba(31, 95, 224, ${0.37 * k})`,
    glow: `rgba(76, 147, 255, ${0.08 * k})`,
    light: 'rgba(14, 116, 240, 0.85)',
  }),
}

const MIN_CELL = 10
/** Grid nodes per frame stay around this budget, so tall areas use coarser cells. */
const NODE_BUDGET = 13000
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

export default function ContourField({ interactive = true, levels = 28, intensity = 1, seed = 7, tone = 'dark', className }: Props) {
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
    const palette = () => {
      const dark = tone === 'auto' ? document.documentElement.dataset.theme === 'dark' : tone === 'dark'
      return PALETTES[dark ? 'dark' : 'light'](intensity)
    }

    let width = 0
    let height = 0
    let cell = MIN_CELL
    let cols = 0
    let rows = 0
    let field = new Float32Array(0)
    let raf = 0
    let last = 0
    let visible = true
    let nextRain = 0

    function resize() {
      const rect = host!.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width))
      height = Math.max(1, Math.round(rect.height))
      // Large areas draw at 1x: the lines are faint and the canvas stays light on memory.
      const dpr = width * height > 900_000 ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      canvas!.width = Math.round(width * dpr)
      canvas!.height = Math.round(height * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      cell = Math.max(MIN_CELL, Math.ceil(Math.sqrt((width * height) / NODE_BUDGET)))
      cols = Math.ceil(width / cell) + 1
      rows = Math.ceil(height / cell) + 1
      field = new Float32Array(cols * rows)
    }

    function sample(now: number) {
      const t = now * 0.00004
      const live = ripples.filter((r) => now - r.born < RIPPLE_LIFE)
      ripples.length = 0
      ripples.push(...live)
      for (let j = 0; j < rows; j++) {
        const y = j * cell
        for (let i = 0; i < cols; i++) {
          const x = i * cell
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
            const off = Math.sqrt(dx * dx + dy * dy) - age * RIPPLE_SPEED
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
      const colors = palette()
      ctx!.clearRect(0, 0, width, height)
      const lo = -0.75
      const step = 1.5 / levels
      const c = cell
      for (let k = 1; k < levels; k++) {
        const level = lo + k * step
        const major = k % 4 === 0
        ctx!.beginPath()
        for (let j = 0; j < rows - 1; j++) {
          for (let i = 0; i < cols - 1; i++) {
            const a = field[j * cols + i]
            const b = field[j * cols + i + 1]
            const cc = field[(j + 1) * cols + i + 1]
            const d = field[(j + 1) * cols + i]
            const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (cc > level ? 2 : 0) | (d > level ? 1 : 0)
            if (idx === 0 || idx === 15) continue
            const x = i * c
            const y = j * c
            // Crossing points on the four cell edges, by linear interpolation.
            const tx = x + (c * (level - a)) / (b - a)
            const ry = y + (c * (level - b)) / (cc - b)
            const bx = x + (c * (level - d)) / (cc - d)
            const ly = y + (c * (level - a)) / (d - a)
            switch (idx) {
              case 1:
              case 14:
                ctx!.moveTo(x, ly)
                ctx!.lineTo(bx, y + c)
                break
              case 2:
              case 13:
                ctx!.moveTo(bx, y + c)
                ctx!.lineTo(x + c, ry)
                break
              case 3:
              case 12:
                ctx!.moveTo(x, ly)
                ctx!.lineTo(x + c, ry)
                break
              case 4:
              case 11:
                ctx!.moveTo(tx, y)
                ctx!.lineTo(x + c, ry)
                break
              case 6:
              case 9:
                ctx!.moveTo(tx, y)
                ctx!.lineTo(bx, y + c)
                break
              case 7:
              case 8:
                ctx!.moveTo(x, ly)
                ctx!.lineTo(tx, y)
                break
              case 5:
                ctx!.moveTo(x, ly)
                ctx!.lineTo(tx, y)
                ctx!.moveTo(bx, y + c)
                ctx!.lineTo(x + c, ry)
                break
              case 10:
                ctx!.moveTo(tx, y)
                ctx!.lineTo(x + c, ry)
                ctx!.moveTo(x, ly)
                ctx!.lineTo(bx, y + c)
                break
            }
          }
        }
        if (major) {
          // A wide, faint stroke under the major lines reads as a soft glow.
          ctx!.lineWidth = 5
          ctx!.strokeStyle = colors.glow
          ctx!.stroke()
        }
        ctx!.lineWidth = major ? 1.5 : 1
        ctx!.strokeStyle = major ? colors.major : colors.minor
        ctx!.stroke()
      }

      // Light up the lines around the pointer, like light caught on water.
      if (pointer.on) {
        const glow = ctx!.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 220)
        glow.addColorStop(0, colors.light)
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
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

    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            resize()
            draw(performance.now())
          })
    ro?.observe(host)

    // A theme switch repaints the still frame; the animation picks it up on its own.
    const mo = tone === 'auto' && !animate ? new MutationObserver(() => draw(performance.now())) : null
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    if (!animate) {
      return () => {
        ro?.disconnect()
        mo?.disconnect()
      }
    }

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
  }, [interactive, levels, intensity, seed, tone])

  return <canvas ref={ref} className={`contour${className ? ` ${className}` : ''}`} aria-hidden="true" />
}

/** Wraps page content in a light contour field that follows the theme. */
export function ContourBackdrop({ children }: { children: ReactNode }) {
  return (
    <div className="contour-backdrop">
      <ContourField tone="auto" levels={22} intensity={0.6} seed={11} />
      {children}
    </div>
  )
}
