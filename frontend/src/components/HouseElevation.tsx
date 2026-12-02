/**
 * Original, decorative architectural elevation for the synthetic ImmoLens demo.
 * No external images, geographic claims, or proprietary reference material.
 */
export default function HouseElevation() {
  const floors = [172, 271, 370]
  const windows = [216, 334, 452]
  return (
    <svg
      className="house-elevation"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 720 570"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="currentColor" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M92 482H635" strokeWidth="1.5" />
        <path d="M125 474V152L360 74L595 152V474" strokeWidth="2.2" />
        <path d="M118 153L360 69L602 153M125 164H595" strokeWidth="1" />
        <path d="M146 173V459H574V173" strokeWidth="1" opacity=".5" />
        {floors.map((y) => (
          <path key={y} d={`M149 ${y + 84}H572`} strokeWidth=".8" opacity=".27" />
        ))}
        {windows.map((x) => (
          <g key={x}>
            <path d={`M${x - 30} 203H${x + 30}V269H${x - 30}Z`} strokeWidth="1.7" />
            <path d={`M${x} 203V269M${x - 30} 238H${x + 30}`} strokeWidth=".85" />
            <path d={`M${x - 33} 276H${x + 33}`} strokeWidth="1" />
          </g>
        ))}
        {[320, 439].map((y) => (
          <g key={y}>
            {[216, 452].map((x) => (
              <g key={x}>
                <path d={`M${x - 30} ${y}H${x + 30}V${y + 66}H${x - 30}Z`} strokeWidth="1.6" />
                <path d={`M${x} ${y}V${y + 66}M${x - 30} ${y + 33}H${x + 30}`} strokeWidth=".8" />
              </g>
            ))}
          </g>
        ))}
        <path d="M307 473V331C307 302 330 283 360 283S413 302 413 331V473" strokeWidth="2" />
        <path d="M326 473V331C326 313 340 301 360 301S394 313 394 331V473" strokeWidth=".8" />
        <circle cx="382" cy="396" r="2.2" fill="currentColor" stroke="none" />
        <path d="M301 478H419M287 486H433" strokeWidth="1" />
        <path d="M84 153V474M78 153H94M78 474H94M84 171l-4 8 8-8M84 455l-4 8 8-8" strokeWidth=".8" />
        <path d="M125 521H595M125 513V530M595 513V530M141 521l8-4-8 8M579 521l-8-4 8 8" strokeWidth=".8" />
        <path d="M614 173H655M614 474H655M646 173V474" strokeWidth=".8" opacity=".5" />
        <path d="M142 490H574" strokeWidth=".6" opacity=".4" />
        <path d="M258 117L360 82L462 117" strokeWidth=".7" opacity=".35" />
      </g>
      <g fill="currentColor" fontFamily="ui-monospace, SFMono-Regular, monospace" fontSize="12" letterSpacing="2">
        <text x="360" y="547" textAnchor="middle">ANSICHT / 01</text>
        <text x="72" y="319" transform="rotate(-90 72 319)" textAnchor="middle">TYPOLOGIE</text>
        <text x="658" y="322" transform="rotate(90 658 322)" textAnchor="middle">ARCHITEKTUR</text>
        <text x="360" y="43" textAnchor="middle">IMMOLENS — OBJEKTSKIZZE</text>
      </g>
      <g stroke="#C93A16" strokeWidth="1.6">
        <circle cx="452" cy="238" r="25" />
        <path d="M469 221L533 159" />
        <circle cx="452" cy="238" r="3" fill="#C93A16" stroke="none" />
      </g>
      <g fill="#C93A16" fontFamily="ui-monospace, SFMono-Regular, monospace" fontSize="11" fontWeight="600" letterSpacing="1.4">
        <text x="525" y="149">01 / LENS</text>
      </g>
    </svg>
  )
}
