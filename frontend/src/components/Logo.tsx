/** Flat brand mark: blue disc, house outline, magnifier. Same artwork as public/favicon.svg. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="16" fill="#1F5FE0" />
      <path d="M8 16.5 16 9.5l8 7V23H8z" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinejoin="round" />
      <circle cx="17" cy="18.5" r="2.6" fill="none" stroke="#8EC1FF" strokeWidth="1.7" />
      <path d="m19 20.5 2 2" stroke="#8EC1FF" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

export default function Logo() {
  return (
    <span className="brand">
      <LogoMark />
      <span className="brand__text">ImmoLens</span>
    </span>
  )
}
