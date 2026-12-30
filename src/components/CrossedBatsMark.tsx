/**
 * Bespoke crossed wooden table tennis paddles centerpiece for the Royal Pong
 * title screen. Features crimson-red & charcoal-black inverted rubber faces,
 * layered 5-ply wood edges, flared raw-ash handles with walnut stripes,
 * a subtle brushed-gold ring, and a natural orange 40+ ball above the cross.
 */
export function CrossedBatsMark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 260"
      className={className}
      role="img"
      aria-label="Two crossed wooden table tennis bats with an orange ball"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id="rp-glow" cx="50%" cy="48%" r="46%">
          <stop offset="0%" stopColor="#f6b25e" stopOpacity="0.28" />
          <stop offset="62%" stopColor="#d97724" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#d97724" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="rp-crimson" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d9382e" />
          <stop offset="52%" stopColor="#b01f1f" />
          <stop offset="100%" stopColor="#7a1114" />
        </linearGradient>

        <linearGradient id="rp-charcoal" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#433e3c" />
          <stop offset="55%" stopColor="#262221" />
          <stop offset="100%" stopColor="#141111" />
        </linearGradient>

        <linearGradient id="rp-wood-l" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#b5834b" />
          <stop offset="28%" stopColor="#e0b57c" />
          <stop offset="50%" stopColor="#5e3a20" />
          <stop offset="72%" stopColor="#d9aa6f" />
          <stop offset="100%" stopColor="#9c6c3b" />
        </linearGradient>

        <linearGradient id="rp-wood-r" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#a97843" />
          <stop offset="30%" stopColor="#d9ad74" />
          <stop offset="50%" stopColor="#8c1d18" />
          <stop offset="70%" stopColor="#e2b882" />
          <stop offset="100%" stopColor="#986736" />
        </linearGradient>

        <linearGradient id="rp-ply" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f3d6a7" />
          <stop offset="50%" stopColor="#c79558" />
          <stop offset="100%" stopColor="#7c522c" />
        </linearGradient>

        <linearGradient id="rp-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffe1a6" />
          <stop offset="48%" stopColor="#e2a44b" />
          <stop offset="100%" stopColor="#9d6321" />
        </linearGradient>

        <radialGradient id="rp-ball" cx="35%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#ffca7a" />
          <stop offset="45%" stopColor="#f07e24" />
          <stop offset="100%" stopColor="#b6480e" />
        </radialGradient>

        <filter id="rp-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#0c0704" floodOpacity="0.65" />
        </filter>
      </defs>

      {/* Warm atmospheric halo */}
      <circle cx="160" cy="132" r="112" fill="url(#rp-glow)" />

      {/* Subtle gold crest ring behind crossed bats */}
      <circle cx="160" cy="132" r="88" stroke="url(#rp-gold)" strokeWidth="2.2" strokeOpacity="0.72" />
      <circle cx="160" cy="132" r="81" stroke="#f6d6a8" strokeWidth="0.9" strokeOpacity="0.28" />

      {/* Crossed paddles group */}
      <g filter="url(#rp-shadow)">
        {/* Back bat: Charcoal-black rubber paddle angled down-left */}
        <g transform="translate(160 132) rotate(41)">
          {/* Layered plywood edge */}
          <ellipse cx="0" cy="-34" rx="51" ry="57" fill="url(#rp-ply)" />
          {/* Charcoal rubber face */}
          <ellipse cx="0" cy="-34" rx="46.5" ry="52.5" fill="url(#rp-charcoal)" />
          {/* Subtle rubber sheen */}
          <path
            d="M -29 -62 C -14 -80 18 -80 30 -60 C 12 -64 -10 -64 -29 -62 Z"
            fill="#ffffff"
            fillOpacity="0.11"
          />
          {/* Handle throat */}
          <path d="M -14 16 L 14 16 L 11 32 L -11 32 Z" fill="#c99962" />
          {/* Flared raw wood handle */}
          <path
            d="M -10.5 22 L 10.5 22 L 15.5 96 C 16 102 10 106 0 106 C -10 106 -16 102 -15.5 96 Z"
            fill="url(#rp-wood-l)"
          />
          {/* Edge tape accent */}
          <rect x="-11.5" y="18" width="23" height="6" rx="1.5" fill="#1e1917" />
          {/* Brass butt-cap inlay */}
          <rect x="-11" y="99.5" width="22" height="4.5" rx="2" fill="url(#rp-gold)" />
        </g>

        {/* Front bat: Crimson-red rubber paddle angled down-right */}
        <g transform="translate(160 132) rotate(-41)">
          {/* Layered plywood edge */}
          <ellipse cx="0" cy="-34" rx="51" ry="57" fill="url(#rp-ply)" />
          {/* Crimson rubber face */}
          <ellipse cx="0" cy="-34" rx="46.5" ry="52.5" fill="url(#rp-crimson)" />
          {/* Subtle dimple/grain specular sheen */}
          <path
            d="M -30 -61 C -15 -81 18 -81 31 -59 C 14 -64 -12 -64 -30 -61 Z"
            fill="#ffe2cf"
            fillOpacity="0.22"
          />
          {/* Subtle inverted rubber edge ring */}
          <ellipse cx="0" cy="-34" rx="44.5" ry="50.5" stroke="#ff9c8a" strokeOpacity="0.24" strokeWidth="1" />
          {/* Handle throat */}
          <path d="M -14 16 L 14 16 L 11 32 L -11 32 Z" fill="#d3a36a" />
          {/* Flared raw wood handle */}
          <path
            d="M -10.5 22 L 10.5 22 L 15.5 96 C 16 102 10 106 0 106 C -10 106 -16 102 -15.5 96 Z"
            fill="url(#rp-wood-r)"
          />
          {/* Subtle crimson neck tape */}
          <rect x="-11.5" y="18" width="23" height="6" rx="1.5" fill="#7c1414" />
          {/* Brass butt-cap inlay */}
          <rect x="-11" y="99.5" width="22" height="4.5" rx="2" fill="url(#rp-gold)" />
        </g>

        {/* Natural orange 3-star 40+ ball perched delicately above the crossing */}
        <g transform="translate(160 44)">
          <circle cx="0" cy="0" r="19" fill="url(#rp-ball)" />
          <ellipse cx="-6.5" cy="-6.5" rx="6" ry="4" transform="rotate(-32 -6.5 -6.5)" fill="#fff2d6" fillOpacity="0.48" />
          <path d="M -16 5 Q 0 11 16 4" stroke="#ffd2a6" strokeOpacity="0.35" strokeWidth="1.2" fill="none" />
          {/* Tiny 3-star emblem hint */}
          <text
            x="0"
            y="6"
            textAnchor="middle"
            fontSize="7"
            fontWeight="700"
            fill="#5e2003"
            fillOpacity="0.58"
            fontFamily="sans-serif"
          >
            ★★★
          </text>
        </g>
      </g>
    </svg>
  );
}
