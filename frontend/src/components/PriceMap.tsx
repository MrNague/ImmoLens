import { memo, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { Band, GermanyAtlas, PriceKind } from '../data/germany'
import { priceClasses } from '../data/germany'

interface PriceMapProps {
  atlas: GermanyAtlas
  kind: PriceKind
  selected: string
  onSelect: (id: string) => void
  /** Price class as text, e.g. "3.800 bis unter 4.115 €". */
  formatBand: (band: Band) => string
  label: string
}

/** Areas coloured by price class. The search field offers the same choice without a pointer. */
export default function PriceMap({ atlas, kind, selected, onSelect, formatBand, label }: PriceMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const classes = useMemo(() => priceClasses(atlas, kind), [atlas, kind])
  const hovered = tip && atlas.regions[tip.id]

  function move(event: PointerEvent<SVGSVGElement>) {
    const id = (event.target as Element).getAttribute('data-id')
    const box = wrapRef.current?.getBoundingClientRect()
    if (!id || !box || event.pointerType === 'touch') return setTip(null)
    // Stay inside the map on its right edge.
    setTip({ id, x: Math.min(event.clientX - box.left + 14, box.width - 220), y: event.clientY - box.top + 16 })
  }

  return (
    <div className="price-map" ref={wrapRef}>
      <svg
        viewBox={atlas.viewBox}
        role="img"
        aria-label={label}
        onPointerMove={move}
        onPointerLeave={() => setTip(null)}
        onClick={(event) => {
          const id = (event.target as Element).getAttribute('data-id')
          if (id) onSelect(id)
        }}
      >
        <Areas atlas={atlas} kind={kind} classes={classes} />
        <path className="price-map__selected" d={atlas.regions[selected].path} />
      </svg>
      {hovered && (
        <p className="price-map__tip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
          <strong>{formatBand(hovered.years['2024'][kind])}</strong>
          {hovered.name}
        </p>
      )}
      <ul className="price-map__legend">
        {classes.map((band, i) => (
          <li key={band.join()}>
            <span className={`price-map__key price-map__c${i + 1}`} aria-hidden="true" />
            {formatBand(band)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 505 paths; kept apart so that moving the pointer does not render them again. */
const Areas = memo(function Areas({ atlas, kind, classes }: { atlas: GermanyAtlas; kind: PriceKind; classes: Band[] }) {
  const order = new Map(classes.map((band, i) => [band.join(), i + 1]))
  return Object.entries(atlas.regions).map(([id, region]) => (
    <path key={id} data-id={id} className={`price-map__area price-map__c${order.get(region.years['2024'][kind].join())}`} d={region.path} />
  ))
})
