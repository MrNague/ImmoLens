import { useEffect, useState } from 'react'
import { mlDemo } from '../data/mlDemo'
import { demoPrice, loadDemoModel } from '../data/mlDemoModel'
import type { DemoModel } from '../data/mlDemoModel'
import { useI18n } from '../i18n/context'
import { Field, Select } from './FormFields'

const { regions, conditions, limits } = mlDemo.calculator
const REGIONS = Object.fromEntries([...regions].sort((a, b) => a.localeCompare(b, 'de')).map((name) => [name, name]))
const FLAGS = ['kitchen', 'balcony', 'garden', 'garage'] as const

const numbers = ([min, max]: number[]) =>
  Object.fromEntries(Array.from({ length: max - min + 1 }, (_, i) => [String(min + i), String(min + i)]))

/** Accepts a decimal comma; null when empty, not a number or outside the training data. */
function parse(text: string, [min, max]: number[], whole: boolean): number | null {
  const value = text.trim() === '' ? NaN : Number(text.replace(',', '.'))
  return value >= min && value <= max && (!whole || Number.isInteger(value)) ? value : null
}

/** Values an invented home with every feature the model knows. */
export default function DemoCalculator({ load = loadDemoModel }: { load?: () => Promise<DemoModel> }) {
  const { t, f } = useI18n()
  const g = t.mlDemo
  const [model, setModel] = useState<DemoModel | null>(null)
  const [failed, setFailed] = useState(false)
  const [region, setRegion] = useState('Berlin')
  const [type, setType] = useState('wohnung')
  const [condition, setCondition] = useState('gepflegt')
  const [area, setArea] = useState('80')
  const [year, setYear] = useState('1990')
  const [station, setStation] = useState('1')
  const [rooms, setRooms] = useState('3')
  const [floor, setFloor] = useState('1')
  const [bathrooms, setBathrooms] = useState('1')
  const [flags, setFlags] = useState({ kitchen: false, balcony: false, garden: false, garage: false })

  useEffect(() => {
    let current = true
    load().then(
      (value) => current && setModel(value),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [load])

  const range = limits[type]
  const areaValue = parse(area, range.area_m2, false)
  const yearValue = parse(year, range.year_built, true)
  const stationValue = parse(station, range.station_km, false)

  const price =
    model && areaValue !== null && yearValue !== null && stationValue !== null
      ? demoPrice(model, {
          region,
          type,
          condition,
          area: areaValue,
          year: yearValue,
          stationKm: stationValue,
          rooms: Number(rooms),
          floor: type === 'haus' ? 0 : Number(floor),
          bathrooms: Number(bathrooms),
          ...flags,
        })
      : null

  function changeType(next: string) {
    setType(next)
    // The data have houses with up to nine rooms, but no such apartments.
    setRooms(String(Math.min(Number(rooms), limits[next].rooms[1])))
  }

  const textField = (id: string, label: string, text: string, onChange: (value: string) => void, value: number | null, [min, max]: number[], unit?: string) => (
    <Field label={label} id={id} error={value === null ? g.rangeError(String(min), String(max)) : undefined}>
      {(describedBy) => (
        <div className={unit ? 'input-unit' : undefined}>
          <input
            id={id}
            className="input"
            inputMode="decimal"
            value={text}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={value === null}
            aria-describedby={describedBy}
          />
          {unit && <span aria-hidden="true">{unit}</span>}
        </div>
      )}
    </Field>
  )

  return (
    <>
      <div className="ml-demo__calculator">
        <Field label={g.region} id="ml-region">
          <Select id="ml-region" value={region} onChange={setRegion} options={REGIONS} />
        </Field>
        <Field label={g.type} id="ml-type">
          <Select id="ml-type" value={type} onChange={changeType} options={g.types} />
        </Field>
        {textField('ml-area', t.livingArea, area, setArea, areaValue, range.area_m2, 'm²')}
        <Field label={g.rooms} id="ml-rooms">
          <Select id="ml-rooms" value={rooms} onChange={setRooms} options={numbers(range.rooms)} />
        </Field>
        <Field label={g.bathrooms} id="ml-bathrooms">
          <Select id="ml-bathrooms" value={bathrooms} onChange={setBathrooms} options={numbers(range.bathrooms)} />
        </Field>
        {textField('ml-year', g.year, year, setYear, yearValue, range.year_built)}
        <Field label={g.condition} id="ml-condition">
          <Select
            id="ml-condition"
            value={condition}
            onChange={setCondition}
            options={Object.fromEntries(conditions.map((name) => [name, g.conditions[name]]))}
          />
        </Field>
        {type !== 'haus' && (
          <Field label={g.floor} id="ml-floor">
            <Select id="ml-floor" value={floor} onChange={setFloor} options={{ ...numbers(range.floor), 0: g.groundFloor }} />
          </Field>
        )}
        {textField('ml-station', g.station, station, setStation, stationValue, range.station_km, 'km')}
      </div>
      <fieldset className="ml-demo__flags">
        <legend>{g.equipment}</legend>
        {FLAGS.map((name) => (
          <label key={name}>
            <input type="checkbox" checked={flags[name]} onChange={(e) => setFlags({ ...flags, [name]: e.target.checked })} />
            {g.flags[name]}
          </label>
        ))}
      </fieldset>
      {failed ? (
        <p role="alert">{t.data.errors.network}</p>
      ) : (
        <div className="ml-demo__price" role="status">
          <span>{g.inventedPrice}</span>
          <strong>{price === null ? '–' : `≈ ${f.price(price)}`}</strong>
          {price !== null && areaValue !== null && <span>{f.perM2(price / areaValue)}</span>}
        </div>
      )}
    </>
  )
}
