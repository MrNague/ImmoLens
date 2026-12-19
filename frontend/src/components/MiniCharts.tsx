/** Small decorative-but-labelled charts for the glass cards on the Übersicht. */

interface GaugeProps {
  /** Share of the scale that is filled, 0–1. */
  fraction: number
  label: string
  min: string
  max: string
  ariaLabel: string
}

/** Semicircle gauge. */
export function Gauge({ fraction, label, min, max, ariaLabel }: GaugeProps) {
  const filled = Math.max(0, Math.min(1, fraction)) * 100
  return (
    <svg className="gauge" viewBox="0 0 200 122" role="img" aria-label={ariaLabel}>
      <path d="M20 105A80 80 0 0 1 180 105" className="gauge__track" pathLength={100} />
      <path d="M20 105A80 80 0 0 1 180 105" className="gauge__fill" pathLength={100} style={{ strokeDasharray: `${filled} 100` }} />
      <text x="100" y="94" textAnchor="middle" className="gauge__value">
        {label}
      </text>
      <text x="14" y="121" className="gauge__scale">
        {min}
      </text>
      <text x="186" y="121" textAnchor="end" className="gauge__scale">
        {max}
      </text>
    </svg>
  )
}

interface LollipopProps {
  values: { label: string; value: number }[]
  ariaLabel: string
}

/** One stick per year; the last one is highlighted. */
export function Lollipops({ values, ariaLabel }: LollipopProps) {
  if (values.length === 0) return null
  const top = 14
  const base = 118
  const maxValue = Math.max(...values.map((v) => v.value))
  const minValue = Math.min(...values.map((v) => v.value))
  // Start the scale below the smallest value so the differences are visible, like the mockup.
  const floor = Math.max(0, minValue - (maxValue - minValue) * 1.2)
  const span = maxValue - floor || 1
  const gap = values.length > 1 ? 178 / (values.length - 1) : 0
  const xOf = (i: number) => (values.length > 1 ? 11 + i * gap : 100)
  const yOf = (v: number) => base - ((v - floor) / span) * (base - top)
  const lastIndex = values.length - 1
  const labelled = new Set([0, Math.floor(lastIndex / 2), lastIndex])

  return (
    <svg className="lollipop" viewBox="0 0 200 140" role="img" aria-label={ariaLabel}>
      <line x1="4" x2="196" y1={base} y2={base} className="lollipop__base" />
      {values.map((v, i) => (
        <line
          key={v.label}
          x1={xOf(i)}
          x2={xOf(i)}
          y1={base}
          y2={yOf(v.value)}
          className={`lollipop__stick a-grow${i === lastIndex ? ' lollipop__stick--last' : ''}`}
          style={{ animationDelay: `${i * 0.08}s` }}
        />
      ))}
      <circle cx={xOf(lastIndex)} cy={yOf(values[lastIndex].value)} r="5" className="lollipop__head" />
      {values.map((v, i) =>
        labelled.has(i) ? (
          <text key={`t${v.label}`} x={xOf(i)} y="135" textAnchor="middle" className="lollipop__label">
            {v.label}
          </text>
        ) : null,
      )}
    </svg>
  )
}
