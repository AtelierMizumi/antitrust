import type { EnvironmentId } from '../game/environments'

/**
 * Ambient full-viewport scenery layer behind the tabletop.
 * Phase 1 implements Hoan Kiem Park (Day); cafe-evening and rooftop-sunset
 * expose clean themed backdrops ready for Phase 4 art passes.
 */
export function EnvironmentScene({ environment }: { environment: EnvironmentId }) {
  if (environment === 'cafe-evening') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#3b2d22] via-[#2b2118] to-[#211912]"
      />
    )
  }

  if (environment === 'rooftop-sunset') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#493259] via-[#7c4d66] to-[#d98c58]"
      />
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
