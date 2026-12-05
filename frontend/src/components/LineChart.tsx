import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export interface ChartPoint {
  value: number
}

interface LineChartProps {
  points: ChartPoint[]
  height?: number
  /** Index → label for the x axis. */
  xTicks?: { index: number; label: string }[]
  formatY?: (value: number) => string
  showYAxis?: boolean
  showGrid?: boolean
  dots?: boolean
  smooth?: boolean
  /** Point that gets the marker, the drop line and the tooltip. */
  activeIndex?: number
  tooltip?: ReactNode
  ariaLabel: string
  yTickCount?: number
  /** Points from this index on are a forecast: dashed line, no area fill. */
  forecastFrom?: number
  /** Uncertainty range per point (null where there is none), drawn as a shaded band. */
  band?: ({ low: number; high: number } | null)[]
}

function niceStep(raw: number): number {
  const power = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / power
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return nice * power
}

function buildPath(coords: [number, number][], smooth: boolean): string {
  if (coords.length === 0) return ''
  if (!smooth || coords.length < 3) {
    return coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  }
  // Catmull-Rom → cubic Bézier
  let d = `M${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)}`
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i - 1] ?? coords[i]
    const p1 = coords[i]
    const p2 = coords[i + 1]
    const p3 = coords[i + 2] ?? p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}

export default function LineChart({
  points,
  height = 220,
  xTicks = [],
  formatY = (v) => String(v),
  showYAxis = true,
  showGrid = true,
  dots = false,
  smooth = false,
  activeIndex,
  tooltip,
  ariaLabel,
  yTickCount = 5,
  forecastFrom,
  band = [],
}: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)
  const gradientId = `area-${useId().replace(/[^a-zA-Z0-9]/g, '')}`

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.max(160, el.clientWidth))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  if (points.length === 0) return null

  // On narrow screens the y axis takes too much room (phone layout shows the line only).
  const yAxis = showYAxis && width >= 420

  const bandValues = band.flatMap((b) => (b ? [b.low, b.high] : []))
  const values = [...points.map((p) => p.value), ...bandValues]
  const min = Math.min(...values)
  const max = Math.max(...values)
  const step = niceStep(Math.max(max - min, max * 0.02) / (yTickCount - 1))
  const lo = Math.floor(min / step) * step
  const hi = Math.max(Math.ceil(max / step) * step, lo + step)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v)

  const pad = {
    left: yAxis ? 84 : 10,
    right: dots || activeIndex !== undefined ? 18 : 10,
    top: tooltip ? 64 : 14,
    bottom: xTicks.length ? 34 : 10,
  }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const x = (i: number) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const y = (v: number) => pad.top + innerH - ((v - lo) / (hi - lo)) * innerH

  const coords = points.map((p, i) => [x(i), y(p.value)] as [number, number])
  const split = forecastFrom === undefined ? coords.length : Math.min(Math.max(forecastFrom, 1), coords.length)
  const past = coords.slice(0, split)
  const line = buildPath(past, smooth)
  const future = split < coords.length ? buildPath(coords.slice(split - 1), smooth) : ''
  const baseY = pad.top + innerH
  const area = `${line}L${past[past.length - 1][0].toFixed(1)},${baseY}L${past[0][0].toFixed(1)},${baseY}Z`
  const banded = band.map((b, i) => (b ? { i, b } : null)).filter((v): v is { i: number; b: { low: number; high: number } } => v !== null)
  const bandPath =
    banded.length > 1
      ? `${banded.map(({ i, b }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(b.high).toFixed(1)}`).join('')}${banded
          .reverse()
          .map(({ i, b }) => `L${x(i).toFixed(1)},${y(b.low).toFixed(1)}`)
          .join('')}Z`
      : ''
  const active = activeIndex !== undefined ? coords[activeIndex] : undefined

  // Thin out x labels so they never collide; keep the most recent one.
  const tickGap = xTicks.length > 1 ? Math.abs(x(xTicks[1].index) - x(xTicks[0].index)) : innerW
  const every = Math.max(1, Math.ceil(64 / Math.max(tickGap, 1)))
  const shownTicks = xTicks.filter((_, i) => (xTicks.length - 1 - i) % every === 0)

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2f6bff" stopOpacity="0.32" />
            <stop offset="1" stopColor="#2f6bff" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {showGrid &&
          ticks.map((t) => (
            <line key={t} x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className="chart__grid" />
          ))}
        {yAxis &&
          ticks.map((t) => (
            <text key={`l${t}`} x={pad.left - 14} y={y(t)} className="chart__label" textAnchor="end" dominantBaseline="middle">
              {formatY(t)}
            </text>
          ))}
        {yAxis && <line x1={pad.left} x2={pad.left} y1={pad.top} y2={baseY} className="chart__axis" />}

        <path d={area} fill={`url(#${gradientId})`} />
        {bandPath && <path d={bandPath} className="chart__band" />}
        {active && <line x1={active[0]} x2={active[0]} y1={active[1]} y2={baseY} className="chart__drop" />}
        <path d={line} className="chart__line" />
        {future && <path d={future} className="chart__line chart__line--forecast" />}

        {dots &&
          coords.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r={i === activeIndex ? 0 : 5} className="chart__dot" />
          ))}
        {active && <circle cx={active[0]} cy={active[1]} r={7} className="chart__dot chart__dot--active" />}

        {shownTicks.map((t) => (
          <text key={t.index} x={x(t.index)} y={height - 8} className="chart__label" textAnchor="middle">
            {t.label}
          </text>
        ))}
      </svg>

      {active && tooltip && (
        <div
          className="chart__tooltip"
          style={{
            left: Math.min(Math.max(active[0], 70), width - 70),
            top: active[1] - 14,
          }}
        >
          {tooltip}
        </div>
      )}
    </div>
  )
}
