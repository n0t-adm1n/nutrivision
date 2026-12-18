export default function HeroIllustration() {
  return (
    <div className="hero-visual-wrap" aria-hidden="true">
      <svg
        className="hero-svg-art"
        viewBox="0 0 460 360"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="packShadow" x="92" y="26" width="256" height="324" filterUnits="userSpaceOnUse">
            <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#0f172a" floodOpacity="0.06" />
          </filter>
          <filter id="tagShadow" x="-10%" y="-10%" width="120%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#0f172a" floodOpacity="0.05" />
          </filter>
          <linearGradient id="scanSweep" x1="116" y1="138" x2="116" y2="188" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.14" />
          </linearGradient>
        </defs>

        {/* Subtle Architectural Orbit Rings */}
        <circle cx="222" cy="180" r="154" stroke="#e2e8f0" strokeWidth="1" />
        <circle cx="222" cy="180" r="118" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 5" />

        {/* Central Indian Packaged Food Label Card */}
        <g filter="url(#packShadow)">
          <rect
            x="116"
            y="42"
            width="208"
            height="276"
            rx="16"
            fill="#ffffff"
            stroke="#cbd5e1"
            strokeWidth="1.25"
          />
        </g>

        {/* Top Pack Strip & FSSAI Vegetarian Dot */}
        <rect x="136" y="64" width="94" height="10" rx="5" fill="#0f172a" />
        <rect x="136" y="82" width="58" height="6" rx="3" fill="#e2e8f0" />

        {/* Official Green Veg Symbol */}
        <rect x="282" y="62" width="22" height="22" rx="4" fill="#ecfdf5" stroke="#059669" strokeWidth="1.5" />
        <circle cx="293" cy="73" r="5" fill="#059669" />

        {/* Hairline Section Divider */}
        <line x1="136" y1="104" x2="304" y2="104" stroke="#f1f5f9" strokeWidth="1.5" />

        {/* Ingredients Block Representation */}
        <text
          x="136"
          y="123"
          fill="#94a3b8"
          fontSize="8.5"
          fontFamily="'JetBrains Mono', monospace"
          fontWeight="600"
          letterSpacing="0.08em"
        >
          INGREDIENTS
        </text>

        <rect x="136" y="135" width="142" height="7" rx="3.5" fill="#cbd5e1" />
        {/* Flagged ingredient lines */}
        <rect x="136" y="150" width="92" height="8" rx="4" fill="#fecdd3" />
        <rect x="234" y="150" width="64" height="8" rx="4" fill="#fde68a" />
        <rect x="136" y="166" width="160" height="7" rx="3.5" fill="#e2e8f0" />
        <rect x="136" y="180" width="118" height="8" rx="4" fill="#fde68a" />
        <rect x="136" y="196" width="146" height="7" rx="3.5" fill="#e2e8f0" />

        {/* Emerald OCR Scan Beam & Precision Corner Brackets */}
        <rect x="116" y="138" width="208" height="50" fill="url(#scanSweep)" />
        <line x1="112" y1="188" x2="328" y2="188" stroke="#059669" strokeWidth="1.75" strokeLinecap="round" />

        {/* Scanner Reticle Corners */}
        <path d="M128 145 V135 H138" stroke="#059669" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M312 145 V135 H302" stroke="#059669" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M128 202 V212 H138" stroke="#059669" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M312 202 V212 H302" stroke="#059669" strokeWidth="1.5" strokeLinecap="round" />

        {/* Bottom Barcode Block */}
        <line x1="136" y1="234" x2="304" y2="234" stroke="#f1f5f9" strokeWidth="1.5" />
        <g fill="#0f172a">
          <rect x="136" y="250" width="3" height="34" rx="1" />
          <rect x="142" y="250" width="1.5" height="34" rx="0.75" />
          <rect x="147" y="250" width="4" height="34" rx="1" />
          <rect x="155" y="250" width="2" height="34" rx="1" />
          <rect x="160" y="250" width="1.5" height="34" rx="0.75" />
          <rect x="165" y="250" width="4.5" height="34" rx="1" />
          <rect x="173" y="250" width="2" height="34" rx="1" />
          <rect x="178" y="250" width="3" height="34" rx="1" />
          <rect x="184" y="250" width="1.5" height="34" rx="0.75" />
          <rect x="189" y="250" width="3.5" height="34" rx="1" />
          <rect x="196" y="250" width="2" height="34" rx="1" />
          <rect x="201" y="250" width="4" height="34" rx="1" />
        </g>

        {/* Nutri-Score / Compliance Mini Pills on Pack Bottom-Right */}
        <rect x="252" y="254" width="52" height="24" rx="6" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1" />
        <circle cx="264" cy="266" r="4" fill="#d97706" />
        <rect x="274" y="263" width="21" height="6" rx="3" fill="#cbd5e1" />

        {/* Leader Line + Tag 1: FSSAI Veg Mark (Top-Right) */}
        <path d="M306 73 H342" stroke="#cbd5e1" strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx="306" cy="73" r="2.5" fill="#059669" />
        <g filter="url(#tagShadow)">
          <rect x="342" y="57" width="106" height="32" rx="16" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
        </g>
        <circle cx="358" cy="73" r="4" fill="#059669" />
        <text
          x="369"
          y="76.5"
          fill="#0f172a"
          fontSize="10.5"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontWeight="600"
        >
          FSSAI Audit
        </text>

        {/* Leader Line + Tag 2: EU-Banned INS 171 (Mid-Right) */}
        <path d="M298 154 H336" stroke="#cbd5e1" strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx="298" cy="154" r="2.5" fill="#e11d48" />
        <g filter="url(#tagShadow)">
          <rect x="336" y="138" width="114" height="32" rx="16" fill="#ffffff" stroke="#fecdd3" strokeWidth="1" />
        </g>
        <circle cx="352" cy="154" r="4" fill="#e11d48" />
        <text
          x="363"
          y="157.5"
          fill="#9f1239"
          fontSize="10.5"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontWeight="700"
        >
          INS 171 · Flagged
        </text>

        {/* Leader Line + Tag 3: Hidden Sugars / Palmolein (Bottom-Left) */}
        <path d="M136 184 H102 L86 218" stroke="#cbd5e1" strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx="136" cy="184" r="2.5" fill="#d97706" />
        <g filter="url(#tagShadow)">
          <rect x="12" y="218" width="134" height="32" rx="16" fill="#ffffff" stroke="#fde68a" strokeWidth="1" />
        </g>
        <circle cx="28" cy="234" r="4" fill="#d97706" />
        <text
          x="39"
          y="237.5"
          fill="#92400e"
          fontSize="10.5"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontWeight="700"
        >
          Palmolein · TBHQ
        </text>
      </svg>
    </div>
  );
}
