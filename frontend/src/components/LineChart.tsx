import { useLayoutEffect, useRef, useState } from 'react'

export interface ChartPoint {
  value: number
}

interface LineChartProps {
  points: ChartPoint[]
  ariaLabel: string
  height?: number
  /** Index → label for the x axis. */
  xTicks?: { index: number; label: string }[]
  formatY?: (value: number) => string
  /** Side of the value labels; 'none' draws the grid only. */
  yAxis?: 'left' | 'right' | 'none'
  showGrid?: boolean
  smooth?: boolean
  /** Point that gets the pulsing marker. */
  activeIndex?: number
  yTickCount?: number
  /** Points from this index on are a scenario: dashed line, no area fill. */
  forecastFrom?: number
  /** Range per point (null where there is none), drawn as a shaded band. */
  band?: ({ low: number; high: number } | null)[]
  /** Dashed vertical line, e.g. at the last market report. */
  marker?: { index: number; label: string }
  /** Label next to the last point. */
  endLabel?: string
  /** Value tag on the axis at the active point. */
  valueTag?: string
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

/**
 * Responsive SVG line chart. Colours come from CSS (`.chart__*`), so the same chart
 * works on the light cards and on the dark glass cards (`.on-photo`, `.on-dark`).
 */
export default function LineChart({
  points,
  ariaLabel,
  height = 220,
  xTicks = [],
  formatY = (v) => String(v),
  yAxis = 'right',
  showGrid = true,
  smooth = false,
  activeIndex,
  yTickCount = 4,
  forecastFrom,
  band = [],
  marker,
  endLabel,
  valueTag,
}: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.max(160, el.clientWidth))
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  if (points.length === 0) return null

  // Narrow charts drop the value labels; the numbers are always written next to the chart.
  const axis = width < 300 ? 'none' : yAxis
  const bandValues = band.flatMap((b) => (b ? [b.low, b.high] : []))
  const values = [...points.map((p) => p.value), ...bandValues]
  const min = Math.min(...values)
  const max = Math.max(...values)
  const step = niceStep(Math.max(max - min, max * 0.02) / (yTickCount - 1))
  const lo = Math.floor(min / step) * step
  const hi = Math.max(Math.ceil(max / step) * step, lo + step)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v)

  const labelWidth = Math.max(...ticks.map((v) => formatY(v).length)) * 7 + 14
  const pad = {
    left: axis === 'left' ? labelWidth : 10,
    right: axis === 'right' ? labelWidth : endLabel ? 14 : 10,
    top: endLabel ? 26 : 12,
    bottom: xTicks.length ? 28 : 8,
  }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const x = (i: number) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const y = (v: number) => pad.top + innerH - ((v - lo) / (hi - lo)) * innerH
  const baseY = pad.top + innerH

  const coords = points.map((p, i) => [x(i), y(p.value)] as [number, number])
  const split = forecastFrom === undefined ? coords.length : Math.min(Math.max(forecastFrom, 1), coords.length)
  const past = coords.slice(0, split)
  const line = buildPath(past, smooth)
  const future = split < coords.length ? buildPath(coords.slice(split - 1), smooth) : ''
  const area = `${line}L${past[past.length - 1][0].toFixed(1)},${baseY}L${past[0][0].toFixed(1)},${baseY}Z`
  const banded = band.map((b, i) => (b ? { i, b } : null)).filter((v): v is { i: number; b: { low: number; high: number } } => v !== null)
  const bandPath =
    banded.length > 1
      ? `${banded.map(({ i, b }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(b.high).toFixed(1)}`).join('')}${[...banded]
          .reverse()
          .map(({ i, b }) => `L${x(i).toFixed(1)},${y(b.low).toFixed(1)}`)
          .join('')}Z`
      : ''
  const active = activeIndex !== undefined ? coords[activeIndex] : undefined
  const last = coords[coords.length - 1]

  // Thin out x labels so they never collide; keep the most recent one.
  const tickGap = xTicks.length > 1 ? Math.abs(x(xTicks[1].index) - x(xTicks[0].index)) : innerW
  const every = Math.max(1, Math.ceil(56 / Math.max(tickGap, 1)))
  const shownTicks = xTicks.filter((_, i) => (xTicks.length - 1 - i) % every === 0)
  const markerX = marker ? x(marker.index) : 0

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        {showGrid &&
          ticks.map((v) => <line key={v} x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} className="chart__grid" />)}
        {axis !== 'none' &&
          ticks.map((v) => (
            <text
              key={`l${v}`}
              x={axis === 'left' ? pad.left - 10 : width - pad.right + 10}
              y={y(v)}
              className="chart__label chart__label--mono"
              textAnchor={axis === 'left' ? 'end' : 'start'}
              dominantBaseline="middle"
            >
              {formatY(v)}
            </text>
          ))}

        {marker && (
          <g className="chart__marker">
            <line x1={markerX} x2={markerX} y1={pad.top} y2={baseY} />
            <text x={markerX + 6} y={baseY - 8} className="chart__label">
              {marker.label}
            </text>
          </g>
        )}

        <path d={area} className="chart__area" />
        {bandPath && <path d={bandPath} className="chart__band" />}
        <path d={line} className="chart__line" pathLength={100} />
        {future && <path d={future} className="chart__forecast" />}

        {future && <circle cx={last[0]} cy={last[1]} r={4} className="chart__end" />}
        {endLabel && (
          <text x={last[0] - 6} y={last[1] - 12} className="chart__end-label" textAnchor="end">
            {endLabel}
          </text>
        )}
        {active && (
          <g>
            <circle cx={active[0]} cy={active[1]} r={5} className="chart__pulse" />
            <circle cx={active[0]} cy={active[1]} r={5} className="chart__dot" />
          </g>
        )}
        {active && valueTag && axis === 'right' && (
          <g className="chart__tag">
            <rect x={width - pad.right + 4} y={active[1] - 10} width={labelWidth - 6} height={20} rx={3} />
            <text x={width - pad.right + 4 + (labelWidth - 6) / 2} y={active[1] + 4} textAnchor="middle">
              {valueTag}
            </text>
          </g>
        )}

        {shownTicks.map((tick) => (
          <text key={tick.index} x={x(tick.index)} y={height - 6} className="chart__label" textAnchor="middle">
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  )
}
