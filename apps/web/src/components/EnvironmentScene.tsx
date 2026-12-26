import type { EnvironmentId } from '../game/environments'

/**
 * Ambient full-viewport scenery layer behind the lobby and 2D fallback tabletop.
 * Implements Hoan Kiem Park (Day), Old Quarter Cafe (Evening), and Red River Rooftop (Sunset).
 */
export function EnvironmentScene({ environment }: { environment: EnvironmentId }) {
  if (environment === 'cafe-evening') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
        style={{
          background: 'radial-gradient(circle at 50% 38%, #5a3822 0%, #342116 46%, #1f140e 100%)',
        }}
      >
        {/* Warm lantern glow pooling over the wooden table */}
        <div
          className="absolute left-1/2 top-1/2 h-[min(92vw,960px)] w-[min(92vw,960px)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-55"
          style={{
            background:
              'radial-gradient(circle, rgba(255,196,112,0.36) 0%, rgba(255,168,84,0.08) 46%, rgba(31,20,14,0) 72%)',
          }}
        />

        {/* Old Quarter colonial facade arch silhouettes along back edge */}
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[36vh] w-full opacity-55"
          viewBox="0 0 1280 320"
          fill="none"
          preserveAspectRatio="xMidYMax slice"
        >
          <path d="M0 160 H260 V320 H0 Z" fill="#2A1B12" />
          <path d="M240 120 H520 V320 H240 Z" fill="#23160F" />
          <path d="M760 135 H1060 V320 H760 Z" fill="#23160F" />
          <path d="M1040 165 H1280 V320 H1040 Z" fill="#2A1B12" />
          {/* Curved clay roof eaves */}
          <path d="M225 126 Q380 86 535 126" stroke="#4D2F1C" strokeWidth="10" />
          <path d="M745 141 Q910 100 1075 141" stroke="#4D2F1C" strokeWidth="10" />
          {/* Warm lit shuttered windows */}
          <rect x="65" y="205" width="44" height="62" rx="22" fill="#F2B35A" opacity="0.32" />
          <rect x="148" y="205" width="44" height="62" rx="22" fill="#F2B35A" opacity="0.24" />
          <rect x="302" y="168" width="52" height="72" rx="26" fill="#FFCA75" opacity="0.38" />
          <rect x="394" y="168" width="52" height="72" rx="26" fill="#E8924C" opacity="0.28" />
          <rect x="832" y="182" width="50" height="68" rx="25" fill="#FFCA75" opacity="0.34" />
          <rect x="922" y="182" width="50" height="68" rx="25" fill="#F2B35A" opacity="0.26" />
          <rect x="1115" y="208" width="44" height="60" rx="22" fill="#E8924C" opacity="0.28" />
        </svg>

        {/* Left hanging silk lanterns */}
        <svg
          aria-hidden="true"
          className="lantern-sway absolute -top-2 left-3 h-[34vh] w-[28vw] min-h-[210px] min-w-[200px]"
          viewBox="0 0 320 260"
          fill="none"
        >
          <path d="M-10 14 Q150 58 320 8" stroke="#1A100A" strokeWidth="3" />
          <g transform="translate(68 38)">
            <circle cx="0" cy="68" r="56" fill="#FFB347" opacity="0.16" />
            <line x1="0" y1="-10" x2="0" y2="30" stroke="#1A100A" strokeWidth="2.5" />
            <rect
              x="-26"
              y="30"
              width="52"
              height="72"
              rx="26"
              fill="#D9533D"
              stroke="#24150C"
              strokeWidth="3"
            />
            <path
              d="M-16 32 Q0 66 -16 100 M16 32 Q0 66 16 100"
              stroke="#F8C87C"
              strokeWidth="1.8"
              opacity="0.55"
            />
            <rect x="-12" y="25" width="24" height="8" rx="2" fill="#2A180D" />
            <rect x="-10" y="99" width="20" height="7" rx="2" fill="#2A180D" />
            <line x1="0" y1="106" x2="0" y2="128" stroke="#E0A854" strokeWidth="2.5" />
          </g>
          <g transform="translate(182 32)">
            <circle cx="0" cy="56" r="46" fill="#FFD17A" opacity="0.18" />
            <line x1="0" y1="-2" x2="0" y2="24" stroke="#1A100A" strokeWidth="2.5" />
            <ellipse
              cx="0"
              cy="56"
              rx="28"
              ry="30"
              fill="#F4B254"
              stroke="#24150C"
              strokeWidth="3"
            />
            <ellipse
              cx="0"
              cy="56"
              rx="14"
              ry="30"
              stroke="#FFF0C4"
              strokeWidth="1.8"
              opacity="0.6"
            />
            <rect x="-11" y="22" width="22" height="7" rx="2" fill="#2A180D" />
            <rect x="-9" y="83" width="18" height="6" rx="2" fill="#2A180D" />
            <line x1="0" y1="89" x2="0" y2="112" stroke="#D9533D" strokeWidth="2.5" />
          </g>
        </svg>

        {/* Right hanging silk lanterns */}
        <svg
          aria-hidden="true"
          className="lantern-sway-alt absolute -top-2 right-3 h-[34vh] w-[28vw] min-h-[210px] min-w-[200px]"
          viewBox="0 0 320 260"
          fill="none"
        >
          <path d="M0 10 Q170 60 330 16" stroke="#1A100A" strokeWidth="3" />
          <g transform="translate(132 36)">
            <circle cx="0" cy="52" r="44" fill="#FFD17A" opacity="0.16" />
            <line x1="0" y1="-2" x2="0" y2="24" stroke="#1A100A" strokeWidth="2.5" />
            <ellipse
              cx="0"
              cy="52"
              rx="24"
              ry="27"
              fill="#F6E3B8"
              stroke="#24150C"
              strokeWidth="3"
            />
            <rect x="-10" y="21" width="20" height="7" rx="2" fill="#2A180D" />
            <rect x="-8" y="77" width="16" height="6" rx="2" fill="#2A180D" />
            <line x1="0" y1="83" x2="0" y2="104" stroke="#C87A40" strokeWidth="2.2" />
          </g>
          <g transform="translate(242 40)">
            <circle cx="0" cy="64" r="52" fill="#FF9A52" opacity="0.18" />
            <line x1="0" y1="-10" x2="0" y2="28" stroke="#1A100A" strokeWidth="2.5" />
            <rect
              x="-24"
              y="28"
              width="48"
              height="66"
              rx="24"
              fill="#E37B3E"
              stroke="#24150C"
              strokeWidth="3"
            />
            <path
              d="M-14 30 Q0 61 -14 92 M14 30 Q0 61 14 92"
              stroke="#FFE3A8"
              strokeWidth="1.8"
              opacity="0.55"
            />
            <rect x="-11" y="23" width="22" height="7" rx="2" fill="#2A180D" />
            <rect x="-9" y="92" width="18" height="6" rx="2" fill="#2A180D" />
            <line x1="0" y1="98" x2="0" y2="120" stroke="#F4C05A" strokeWidth="2.5" />
          </g>
        </svg>

        {/* Bottom-right ceramic coffee phin cup silhouette with gentle rising steam */}
        <svg
          aria-hidden="true"
          className="absolute -bottom-3 right-6 h-[22vh] w-[180px] min-h-[140px] opacity-80"
          viewBox="0 0 180 170"
          fill="none"
        >
          <path
            d="M72 86 C64 72 80 60 72 44"
            stroke="#F6E6CE"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.38"
            className="steam-rise"
          />
          <path
            d="M96 82 C88 66 106 54 96 34"
            stroke="#F6E6CE"
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.35"
            className="steam-rise-delay"
          />
          <path
            d="M118 88 C112 76 124 64 118 50"
            stroke="#F6E6CE"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity="0.3"
            className="steam-rise"
          />
          <ellipse cx="95" cy="146" rx="58" ry="12" fill="#180F0A" opacity="0.65" />
          <ellipse cx="95" cy="140" rx="48" ry="9" fill="#D5C2A7" />
          <path d="M58 102 H132 L124 138 H66 Z" fill="#EDE2CE" stroke="#24150C" strokeWidth="3" />
          <path
            d="M130 108 H142 C148 108 148 128 140 128 H127"
            stroke="#EDE2CE"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <ellipse cx="95" cy="102" rx="37" ry="7" fill="#3E2416" />
          <rect
            x="64"
            y="88"
            width="62"
            height="12"
            rx="2"
            fill="#C49A6C"
            stroke="#24150C"
            strokeWidth="2.5"
          />
        </svg>
      </div>
    )
  }

  if (environment === 'rooftop-sunset') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
        style={{
          background:
            'linear-gradient(180deg, #352147 0%, #5c365c 30%, #a85561 62%, #ea9359 88%, #f8be75 100%)',
        }}
      >
        {/* Warm twilight sun glow behind the distant skyline */}
        <div
          className="absolute bottom-[18%] left-1/2 h-[320px] w-[320px] -translate-x-1/2 rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle, rgba(255,232,168,0.92) 0%, rgba(255,152,90,0.48) 45%, rgba(255,122,61,0) 74%)',
          }}
        />

        {/* Soft drifting sunset clouds */}
        <svg
          aria-hidden="true"
          className="cloud-drift absolute top-[12%] inset-x-0 h-[18vh] w-full opacity-35"
          viewBox="0 0 1200 140"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M80 95 H260 C272 95 278 78 262 72 C254 50 220 46 202 62 C188 42 142 46 136 72 C100 66 64 78 80 95 Z"
            fill="#FFD4BA"
          />
          <path
            d="M780 68 H990 C1005 68 1012 52 994 46 C982 26 942 22 924 40 C902 18 852 24 846 48 C812 44 768 54 780 68 Z"
            fill="#FFE2C8"
          />
        </svg>

        {/* Red River shimmer + Long Bien bridge truss + Hanoi skyline silhouette */}
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[34vh] w-full"
          viewBox="0 0 1280 280"
          fill="none"
          preserveAspectRatio="xMidYMax slice"
        >
          {/* Red River horizon ribbon */}
          <rect x="0" y="198" width="1280" height="82" fill="#5D3752" opacity="0.62" />
          <ellipse cx="640" cy="218" rx="190" ry="12" fill="#FFD194" opacity="0.35" />
          <ellipse cx="640" cy="242" rx="125" ry="7" fill="#FFAE74" opacity="0.3" />
          {/* Long Bien bridge truss silhouette */}
          <g stroke="#2F1C34" strokeWidth="4" opacity="0.72">
            <line x1="0" y1="202" x2="1280" y2="202" strokeWidth="6" />
            <path d="M120 202 Q230 144 340 202 Q450 144 560 202 Q670 144 780 202 Q890 144 1000 202 Q1110 144 1220 202" />
            <line x1="230" y1="173" x2="230" y2="202" />
            <line x1="450" y1="173" x2="450" y2="202" />
            <line x1="670" y1="173" x2="670" y2="202" />
            <line x1="890" y1="173" x2="890" y2="202" />
            <line x1="1110" y1="173" x2="1110" y2="202" />
          </g>
          {/* Flanking rooftop skyline */}
          <path d="M0 150 H68 V182 H112 V128 H172 V195 H228 V164 H272 V280 H0 Z" fill="#2B1830" />
          <path
            d="M990 162 H1042 V122 H1108 V176 H1156 V142 H1214 V168 H1280 V280 H990 Z"
            fill="#2B1830"
          />
          {/* Tiny lit dusk windows */}
          <rect x="128" y="146" width="8" height="10" fill="#FFD17A" opacity="0.8" />
          <rect x="146" y="164" width="8" height="10" fill="#FFAE6B" opacity="0.7" />
          <rect x="1062" y="140" width="9" height="11" fill="#FFD17A" opacity="0.8" />
          <rect x="1082" y="158" width="9" height="11" fill="#FFE7AE" opacity="0.65" />
          <rect x="1172" y="158" width="8" height="10" fill="#FFAE6B" opacity="0.75" />
        </svg>

        {/* Draped catenary string lights across upper corners */}
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[24vh] w-full min-h-[140px]"
          viewBox="0 0 1280 180"
          fill="none"
          preserveAspectRatio="xMidYMin slice"
        >
          <path d="M-20 20 Q230 135 500 18" stroke="#241529" strokeWidth="3" />
          <path d="M780 18 Q1050 135 1300 20" stroke="#241529" strokeWidth="3" />
          {[
            [62, 54],
            [144, 76],
            [236, 80],
            [330, 72],
            [420, 48],
            [860, 48],
            [950, 72],
            [1044, 80],
            [1136, 76],
            [1218, 54],
          ].map(([cx, cy], idx) => (
            <g
              key={`${cx}-${cy}`}
              className={idx % 2 === 0 ? 'bulb-twinkle' : 'bulb-twinkle-delay'}
            >
              <circle cx={cx} cy={(cy ?? 0) + 8} r="18" fill="#FFD582" opacity="0.22" />
              <circle cx={cx} cy={(cy ?? 0) + 8} r="6.5" fill="#FFF0C2" />
            </g>
          ))}
        </svg>
      </div>
    )
  }

  // Hoan Kiem Park (Day)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
      style={{
        background: 'radial-gradient(circle at 50% 42%, #f1f8ec 0%, #dcefd8 48%, #c5e3c2 100%)',
      }}
    >
      {/* Sunlit clearing stone halo behind the tabletop */}
      <div
        className="absolute left-1/2 top-1/2 h-[min(92vw,960px)] w-[min(92vw,960px)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-55"
        style={{
          background: 'radial-gradient(circle, rgba(246,239,226,0.75) 0%, rgba(246,239,226,0) 70%)',
        }}
      />

      {/* Hoan Kiem Lake corner wash + Turtle Tower silhouette + concentric ripples */}
      <svg
        aria-hidden="true"
        className="absolute -right-8 -top-8 h-[48vh] w-[48vw] min-h-[260px] min-w-[300px]"
        viewBox="0 0 600 440"
        fill="none"
        preserveAspectRatio="xMaxYMin slice"
      >
        <path
          d="M120 0 H600 V350 C520 340 430 375 340 315 C250 255 180 265 115 190 C70 138 68 58 120 0 Z"
          fill="#8AC7BC"
          opacity="0.72"
        />
        <path
          d="M165 0 H600 V305 C510 295 425 322 350 268 C275 215 215 218 160 155 C125 115 125 50 165 0 Z"
          fill="#73B5A9"
          opacity="0.55"
        />
        {/* Ripples */}
        <ellipse
          cx="395"
          cy="195"
          rx="86"
          ry="24"
          stroke="#EAF7F4"
          strokeWidth="2"
          className="lake-ripple"
        />
        <ellipse
          cx="395"
          cy="195"
          rx="126"
          ry="34"
          stroke="#EAF7F4"
          strokeWidth="1.5"
          opacity="0.5"
          className="lake-ripple-delay"
        />
        <ellipse
          cx="255"
          cy="108"
          rx="52"
          ry="14"
          stroke="#EAF7F4"
          strokeWidth="1.6"
          className="lake-ripple-delay"
        />
        {/* Distant red arc bridge hint (Cầu Thê Húc) */}
        <path
          d="M445 112 Q515 62 595 104"
          stroke="#C8533D"
          strokeWidth="6"
          strokeLinecap="round"
          opacity="0.45"
        />
        {/* Soft Turtle Tower (Tháp Rùa) silhouette */}
        <g transform="translate(362 126)" opacity="0.42" fill="#2B4A3E">
          <ellipse cx="33" cy="60" rx="54" ry="12" fill="#9BC497" />
          <rect x="17" y="42" width="32" height="18" rx="2" />
          <rect x="21" y="29" width="24" height="14" rx="2" />
          <rect x="25" y="18" width="16" height="12" rx="1.5" />
          <path d="M22 18 L33 6 L44 18 Z" />
          <rect x="28" y="49" width="10" height="10" rx="5" fill="#73B5A9" />
        </g>
      </svg>

      {/* Dappled leaf shadows drifting over the park grass */}
      <svg
        aria-hidden="true"
        className="leaf-shadow-drift absolute inset-0 h-full w-full opacity-25"
        viewBox="0 0 1200 800"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <ellipse
          cx="190"
          cy="210"
          rx="120"
          ry="62"
          fill="#5D9268"
          transform="rotate(-14 190 210)"
        />
        <ellipse cx="290" cy="295" rx="78" ry="38" fill="#5D9268" transform="rotate(8 290 295)" />
        <ellipse
          cx="970"
          cy="610"
          rx="145"
          ry="70"
          fill="#5D9268"
          transform="rotate(-18 970 610)"
        />
        <ellipse cx="835" cy="690" rx="95" ry="42" fill="#5D9268" transform="rotate(12 835 690)" />
      </svg>

      {/* Top-left swaying banyan/willow canopy */}
      <svg
        aria-hidden="true"
        className="canopy-sway absolute -left-10 -top-10 h-[38vh] w-[36vw] min-h-[200px] min-w-[220px]"
        viewBox="0 0 420 340"
        fill="none"
      >
        <circle cx="62" cy="52" r="96" fill="#6AA86D" opacity="0.6" />
        <circle cx="158" cy="36" r="78" fill="#82BC7E" opacity="0.58" />
        <circle cx="38" cy="148" r="74" fill="#5B9860" opacity="0.55" />
        <circle cx="122" cy="118" r="64" fill="#9FD08F" opacity="0.62" />
        <circle cx="222" cy="86" r="46" fill="#B2DA9E" opacity="0.55" />
        {/* Delicate park leaves */}
        <path d="M170 155c18-10 38-6 48 6-18 12-38 8-48-6Z" fill="#6AA86D" opacity="0.55" />
        <path d="M84 218c16-12 36-10 46 2-16 14-36 12-46-2Z" fill="#82BC7E" opacity="0.55" />
      </svg>

      {/* Bottom-right swaying park canopy */}
      <svg
        aria-hidden="true"
        className="canopy-sway-alt absolute -bottom-12 -right-10 h-[34vh] w-[32vw] min-h-[180px] min-w-[200px]"
        viewBox="0 0 380 300"
        fill="none"
      >
        <circle cx="320" cy="240" r="92" fill="#6AA86D" opacity="0.56" />
        <circle cx="225" cy="260" r="70" fill="#82BC7E" opacity="0.52" />
        <circle cx="338" cy="140" r="64" fill="#5B9860" opacity="0.5" />
        <circle cx="258" cy="186" r="56" fill="#A0CF8E" opacity="0.58" />
      </svg>
    </div>
  )
}
