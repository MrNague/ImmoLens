import type { ReactNode } from 'react'
import { IconChevronDown } from './Icons'

/** Label, control, hint and error of one form field. */
export function Field({
  label,
  id,
  error,
  hint,
  children,
}: {
  label: string
  id: string
  error?: string
  hint?: string
  /** A function receives the ids of the hint and error for aria-describedby. */
  children: ReactNode | ((describedBy: string | undefined) => ReactNode)
}) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      {typeof children === 'function' ? children(describedBy) : children}
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  )
}

export function Select({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <div className="select">
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <IconChevronDown size={18} />
    </div>
  )
}
