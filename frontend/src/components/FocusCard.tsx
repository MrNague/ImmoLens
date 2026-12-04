import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconClose, IconExpand } from './Icons'
import { useI18n } from '../i18n/context'

/** Hover this long before the box opens, so a cursor merely passing by does nothing. */
const HOVER_INTENT_MS = 450
/** Grace period when the cursor leaves the open panel. */
const LEAVE_GRACE_MS = 220
const EASING = 'cubic-bezier(0.2, 0.7, 0.2, 1)'

interface FocusCardProps {
  className: string
  /** Panel heading (also its accessible name). */
  title: string
  /** Key figure repeated large at the top of the panel. */
  headline?: ReactNode
  /** The normal (small) box content. */
  children: ReactNode
  /** Extra details only shown in the enlarged panel. */
  detail: ReactNode
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * A result box that, on hover (with a short delay), click or Enter, moves to the
 * centre of the screen, grows and reveals more details. Esc, the close button,
 * a click on the backdrop or leaving the panel with the cursor closes it again.
 */
export default function FocusCard({ className, title, headline, children, detail }: FocusCardProps) {
  const { t } = useI18n()
  const cardRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const originRef = useRef<DOMRect | null>(null)
  const intentTimer = useRef<number | undefined>(undefined)
  const leaveTimer = useRef<number | undefined>(undefined)
  const enteredPanel = useRef(false)
  const closing = useRef(false)
  // After closing, the cursor may sit on the box again: wait until it leaves before re-arming.
  const suppressHover = useRef(false)
  const openedByKeyboard = useRef(false)
  const restoreFocus = useRef(false)
  const [open, setOpen] = useState(false)

  const openPanel = useCallback((byKeyboard: boolean) => {
    window.clearTimeout(intentTimer.current)
    if (!cardRef.current) return
    originRef.current = cardRef.current.getBoundingClientRect()
    openedByKeyboard.current = byKeyboard
    enteredPanel.current = false
    closing.current = false
    setOpen(true)
  }, [])

  const closePanel = useCallback(() => {
    if (closing.current) return
    closing.current = true
    window.clearTimeout(leaveTimer.current)
    suppressHover.current = true

    const finish = () => {
      // The box is hidden while open; focus goes back to it after the re-render (see effect below).
      restoreFocus.current = openedByKeyboard.current
      setOpen(false)
    }

    const panel = panelRef.current
    const origin = originRef.current
    if (!panel || !origin || prefersReducedMotion()) {
      finish()
      return
    }
    const rect = panel.getBoundingClientRect()
    const dx = origin.left + origin.width / 2 - (rect.left + rect.width / 2)
    const dy = origin.top + origin.height / 2 - (rect.top + rect.height / 2)
    const scale = Math.min(origin.width / rect.width, 1)
    backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: EASING, fill: 'forwards' })
    panel
      .animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
        ],
        { duration: 280, easing: EASING, fill: 'forwards' },
      )
      .finished.then(finish, finish)
  }, [])

  // Opening animation: the panel grows out of the box's position on screen.
  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    const origin = originRef.current
    panel?.focus({ preventScroll: true })
    if (!panel || !origin || prefersReducedMotion()) return
    const rect = panel.getBoundingClientRect()
    const dx = origin.left + origin.width / 2 - (rect.left + rect.width / 2)
    const dy = origin.top + origin.height / 2 - (rect.top + rect.height / 2)
    const scale = Math.min(origin.width / rect.width, 1)
    panel.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.35 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420, easing: EASING },
    )
    backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: EASING })
  }, [open])

  useEffect(() => {
    if (open || !restoreFocus.current) return
    restoreFocus.current = false
    cardRef.current?.focus({ preventScroll: true })
  }, [open])

  // Esc to close, no page scroll behind the panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePanel()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [open, closePanel])

  useEffect(
    () => () => {
      window.clearTimeout(intentTimer.current)
      window.clearTimeout(leaveTimer.current)
    },
    [],
  )

  function onCardPointerEnter(e: ReactPointerEvent) {
    if (e.pointerType !== 'mouse' || open || suppressHover.current) return
    intentTimer.current = window.setTimeout(() => openPanel(false), HOVER_INTENT_MS)
  }

  function onCardPointerLeave() {
    window.clearTimeout(intentTimer.current)
    suppressHover.current = false
  }

  function onCardKeyDown(e: ReactKeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      openPanel(true)
    }
  }

  function onPanelPointerEnter() {
    enteredPanel.current = true
    window.clearTimeout(leaveTimer.current)
  }

  function onPanelPointerLeave(e: ReactPointerEvent) {
    if (e.pointerType !== 'mouse' || !enteredPanel.current) return
    leaveTimer.current = window.setTimeout(closePanel, LEAVE_GRACE_MS)
  }

  // Keep keyboard focus inside the dialog.
  function onPanelKeyDown(e: ReactKeyboardEvent) {
    if (e.key !== 'Tab' || !panelRef.current) return
    const focusables = panelRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, [tabindex]:not([tabindex="-1"])')
    if (focusables.length === 0) {
      e.preventDefault()
      return
    }
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <>
      <div
        ref={cardRef}
        className={`${className} focus-card${open ? ' focus-card--open' : ''}`}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${title} – ${t.focus.showDetails}`}
        onPointerEnter={onCardPointerEnter}
        onPointerLeave={onCardPointerLeave}
        onClick={() => openPanel(false)}
        onKeyDown={onCardKeyDown}
      >
        {children}
        <span className="focus-card__hint" aria-hidden="true">
          <IconExpand size={14} />
          {t.focus.details}
        </span>
      </div>

      {open &&
        createPortal(
          <div className="focus-layer">
            <div ref={backdropRef} className="focus-layer__backdrop" onClick={closePanel} />
            <div
              ref={panelRef}
              className="focus-panel"
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
              onPointerEnter={onPanelPointerEnter}
              onPointerLeave={onPanelPointerLeave}
              onKeyDown={onPanelKeyDown}
            >
              <button type="button" className="focus-panel__close" onClick={closePanel} aria-label={t.focus.close}>
                <IconClose size={20} />
              </button>
              <p className="focus-panel__eyebrow">{title}</p>
              {headline && <div className="focus-panel__headline">{headline}</div>}
              <div className="focus-panel__body">{detail}</div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
