import { useId } from 'react'

/**
 * The ImmoLens symbol: house, buildings and a magnifier over a bar chart on a
 * navy disc. Redrawn from public/brand/immolens-logo.png so it stays sharp at
 * small sizes; public/favicon.svg holds the same artwork.
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  const gradient = `logo-disc-${useId().replace(/:/g, '')}`
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={gradient} cx="50%" cy="35%" r="65%">
          <stop offset="0" stopColor="#0F45C2" />
          <stop offset="1" stopColor="#05195A" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="31" fill={`url(#${gradient})`} stroke="#2F7BFF" strokeWidth="1.4" />
      <g transform="translate(32 33) scale(1.22) translate(-31.8 -27)">
        <g fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16.9 23.9 31.2 12.6 46.7 24.4" />
          <path d="M40 18.6V15.2h2.4v5.2" strokeLinecap="butt" />
          <path d="M18.6 29.6 22.6 27V39L18.6 37.8Z" strokeWidth="2" />
          <path d="M25.2 39.6V23.6L30.8 19.2 34.6 21.8" />
          <path d="M17.8 37.6Q18.2 41.2 22.8 41.3H33.8" />
        </g>
        <circle cx="37.9" cy="31.9" r="7.4" fill="#06206B" stroke="#3B8CFF" strokeWidth="2.1" />
        <path d="M43.3 37.4 46.6 40.7" stroke="#3B8CFF" strokeWidth="2.9" strokeLinecap="round" />
        <g fill="#FFFFFF">
          <rect x="33.6" y="32.4" width="1.8" height="4" rx="0.4" />
          <rect x="36.5" y="30.3" width="1.8" height="6.1" rx="0.4" />
          <rect x="39.4" y="27.9" width="1.8" height="8.5" rx="0.4" />
        </g>
      </g>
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
