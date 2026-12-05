/**
 * Illustrated hero scene (modern white apartment block against a blue sky).
 * Drawn as SVG so the hero needs no photo asset; swap for a licensed photo later if wanted.
 */

const FLOORS = 5

// Long facade (left), drawn with simple two-point perspective.
const A = { x0: 300, x1: 600, yL: 200, yR: 110, hL: 80, hR: 98 }
// Short facade (right).
const B = { x0: 600, x1: 760, yL: 110, yR: 150, hL: 98, hR: 90 }

type Face = typeof A

function pt(face: Face, t: number, level: number): string {
  const x = face.x0 + (face.x1 - face.x0) * t
  const y = face.yL + (face.yR - face.yL) * t + level * (face.hL + (face.hR - face.hL) * t)
  return `${x.toFixed(1)},${y.toFixed(1)}`
}

function quad(face: Face, t0: number, t1: number, l0: number, l1: number): string {
  return [pt(face, t0, l0), pt(face, t1, l0), pt(face, t1, l1), pt(face, t0, l1)].join(' ')
}

const BAYS_A = [0, 0.34, 0.67, 1]
const BAYS_B = [0, 0.5, 1]
const PILLAR = 0.022

function facade(face: Face, bays: number[], shade: string, id: string) {
  const parts = []
  for (let i = 0; i < FLOORS; i++) {
    // window band
    parts.push(<polygon key={`${id}w${i}`} points={quad(face, 0, 1, i + 0.17, i + 1)} fill={`url(#${id}-glass)`} />)
    // window mullions
    for (let b = 0; b < bays.length - 1; b++) {
      const mid = (bays[b] + bays[b + 1]) / 2
      parts.push(
        <polygon key={`${id}m${i}-${b}`} points={quad(face, mid - 0.003, mid + 0.003, i + 0.17, i + 1)} fill="rgba(255,255,255,0.35)" />,
      )
    }
    // pillars
    for (const t of bays) {
      parts.push(
        <polygon
          key={`${id}p${i}-${t}`}
          points={quad(face, Math.max(0, t - PILLAR), Math.min(1, t + PILLAR), i, i + 1)}
          fill={shade}
        />,
      )
    }
    // glass railing
    parts.push(
      <polygon
        key={`${id}r${i}`}
        points={quad(face, -0.02, 1.01, i + 0.72, i + 1)}
        fill="rgba(190,214,248,0.42)"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.2"
      />,
    )
    // slab (top of floor) + underside shadow
    parts.push(<polygon key={`${id}s${i}`} points={quad(face, -0.035, 1.01, i, i + 0.12)} fill="#ffffff" />)
    parts.push(<polygon key={`${id}u${i}`} points={quad(face, -0.035, 1.01, i + 0.12, i + 0.17)} fill="#c9d4e4" />)
  }
  // ground floor slab
  parts.push(<polygon key={`${id}g`} points={quad(face, -0.035, 1.01, FLOORS, FLOORS + 0.12)} fill="#ffffff" />)
  return parts
}

export default function BuildingScene() {
  return (
    <svg
      className="hero-scene__svg"
      viewBox="0 0 800 600"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1546c4" />
          <stop offset="0.55" stopColor="#3f7df2" />
          <stop offset="1" stopColor="#b5d2ff" />
        </linearGradient>
        <linearGradient id="a-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0d1a33" />
          <stop offset="0.6" stopColor="#1b3561" />
          <stop offset="1" stopColor="#3d6aa8" />
        </linearGradient>
        <linearGradient id="b-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1a3360" />
          <stop offset="1" stopColor="#5b86c4" />
        </linearGradient>
        <radialGradient id="glow" cx="0.75" cy="0.15" r="0.6">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <filter id="soft" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>

      <rect width="800" height="600" fill="url(#sky)" />
      <rect width="800" height="600" fill="url(#glow)" />

      <g filter="url(#soft)" fill="#ffffff" opacity="0.5">
        <ellipse cx="180" cy="140" rx="130" ry="26" />
        <ellipse cx="560" cy="60" rx="160" ry="22" />
        <ellipse cx="260" cy="300" rx="110" ry="20" />
      </g>

      {/* roof parapets */}
      <polygon points={quad(A, -0.035, 1.01, -0.14, 0)} fill="#ffffff" />
      <polygon points={quad(B, 0, 1.02, -0.14, 0)} fill="#e9eef6" />

      {/* short side first (it is behind the corner) */}
      <polygon points={quad(B, 0, 1, 0, FLOORS + 0.12)} fill="#e3e9f2" />
      {facade(B, BAYS_B, '#e3e9f2', 'b')}

      <polygon points={quad(A, 0, 1, 0, FLOORS + 0.12)} fill="#f6f8fc" />
      {facade(A, BAYS_A, '#f6f8fc', 'a')}

      {/* corner highlight */}
      <polygon points={quad(A, 0.985, 1.01, -0.14, FLOORS + 0.12)} fill="#ffffff" />

      {/* trees */}
      <g>
        <circle cx="250" cy="560" r="46" fill="#1d4a2a" />
        <circle cx="300" cy="540" r="40" fill="#2a6337" />
        <circle cx="275" cy="515" r="28" fill="#3b7d47" />
        <circle cx="340" cy="580" r="34" fill="#1f5230" />
        <circle cx="760" cy="520" r="52" fill="#1d4a2a" />
        <circle cx="720" cy="560" r="42" fill="#2a6337" />
        <circle cx="785" cy="470" r="30" fill="#3b7d47" />
        <circle cx="640" cy="590" r="30" fill="#24583a" />
      </g>
    </svg>
  )
}
