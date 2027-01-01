import type { LobbyEmoteKind } from '@antitrust/net'
import type { ReactionKind } from '../game/reactions'

export type UiIconName =
  | 'dice'
  | 'coin'
  | 'gavel'
  | 'card'
  | 'jail'
  | 'house'
  | 'arrow'
  | 'skull'
  | 'volumeOn'
  | 'volumeOff'
  | 'history'
  | 'leaf'
  | 'close'
  | 'plus'
  | 'globe'
  | 'flag'
  | 'parking'
  | 'tax'
  | 'rail'
  | 'utility'
  | 'start'
  | 'info'
  | 'build'
  | 'pay'
  | 'win'
  | 'cash'
  | 'bankrupt'
  | 'lantern'
  | 'sunset'
  | 'crosshair'
  | 'cube'
  | 'zoomIn'
  | 'zoomOut'
  | 'reset'
  | 'chat'
  | 'link'
  | 'copy'
  | 'check'
  | 'users'
  | 'wifi'
  | 'send'
  | 'logout'
  | 'crown'
  | 'trade'
  | 'clock'
  | 'music'
  | 'cheers'
  | 'poke'
  | 'applause'
  | 'trophy'
  | 'shuffle'
  | 'sliders'

function uiIconPaths(name: UiIconName) {
  switch (name) {
    case 'dice':
      return (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
        </>
      )
    case 'coin':
    case 'cash':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10M9.5 9.8c0-1 1.1-1.8 2.5-1.8s2.5.7 2.5 1.7-1.1 1.5-2.5 1.8-2.5.8-2.5 1.8 1.1 1.7 2.5 1.7 2.5-.7 2.5-1.7" />
        </>
      )
    case 'pay':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v8m-3-3 3 3 3-3" />
        </>
      )
    case 'gavel':
      return (
        <>
          <path d="m14 5 5 5-2 2-5-5zM9 10l5 5-2 2-5-5zM3 20l7-7" />
          <path d="M13 20h8" />
        </>
      )
    case 'card':
      return (
        <>
          <rect x="4" y="3" width="16" height="18" rx="3" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </>
      )
    case 'jail':
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M8 4v16M12 4v16M16 4v16" />
        </>
      )
    case 'house':
    case 'build':
      return (
        <>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5M9.5 20v-5h5v5" />
        </>
      )
    case 'arrow':
      return <path d="M5 12h14m-6-6 6 6-6 6" />
    case 'skull':
    case 'bankrupt':
      return (
        <>
          <path d="M12 3a7 7 0 0 0-7 7c0 2.6 1.4 4.8 3.5 6v2h7v-2c2.1-1.2 3.5-3.4 3.5-6a7 7 0 0 0-7-7Z" />
          <circle cx="9.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
          <path d="M10 18v3M14 18v3" />
        </>
      )
    case 'volumeOn':
      return (
        <>
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
        </>
      )
    case 'volumeOff':
      return (
        <>
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="m16 9 5 6m0-6-5 6" />
        </>
      )
    case 'history':
      return (
        <>
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5M12 7v5l3.5 2" />
        </>
      )
    case 'leaf':
      return (
        <>
          <path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14Z" />
          <path d="M5 19c3-4 6.5-7.5 11-11" />
        </>
      )
    case 'lantern':
      return (
        <>
          <path d="M9 3h6M10 21h4M12 3v3M12 18v3" />
          <rect x="6.5" y="6" width="11" height="12" rx="5.5" />
          <path d="M6.8 10h10.4M6.8 14h10.4" />
        </>
      )
    case 'sunset':
      return (
        <>
          <path d="M3 17h18M7 17a5 5 0 0 1 10 0M12 5v3M5.5 8.5l2 2M18.5 8.5l-2 2" />
          <path d="M6 20h12" />
        </>
      )
    case 'close':
      return <path d="M6 6l12 12M18 6 6 18" />
    case 'plus':
      return <path d="M12 5v14M5 12h14" />
    case 'globe':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
        </>
      )
    case 'flag':
    case 'start':
      return (
        <>
          <path d="M5 3v18" />
          <path d="M5 4h12l-2.5 4.5L17 13H5" />
        </>
      )
    case 'parking':
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" />
        </>
      )
    case 'tax':
      return (
        <>
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </>
      )
    case 'rail':
      return (
        <>
          <rect x="6" y="3" width="12" height="13" rx="3" />
          <path d="M6 10h12M9 19l-2 2M15 19l2 2M9 16h6" />
          <circle cx="9.5" cy="13" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="13" r="1" fill="currentColor" stroke="none" />
        </>
      )
    case 'utility':
      return <path d="M13 2 5 13h6l-1 9 8-11h-6l1-9Z" />
    case 'win':
      return <path d="M4 18h16M5 18 3.5 8.5 8.5 12 12 6l3.5 6 5-3.5L19 18" />
    case 'info':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </>
      )
    case 'crosshair':
      return (
        <>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </>
      )
    case 'cube':
      return (
        <>
          <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
          <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
        </>
      )
    case 'zoomIn':
      return (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4.2-4.2M11 8v6M8 11h6" />
        </>
      )
    case 'zoomOut':
      return (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4.2-4.2M8 11h6" />
        </>
      )
    case 'reset':
      return (
        <>
          <path d="M4 12a8 8 0 1 0 2.3-5.6L4 9" />
          <path d="M4 4v5h5" />
        </>
      )
    case 'chat':
      return <path d="M21 12a8 8 0 0 1-8 8H7l-4 3 1.3-4.6A8 8 0 1 1 21 12Z" />
    case 'link':
      return (
        <>
          <path d="M10 13a5 5 0 0 0 7.1.1l2.8-2.8a5 5 0 0 0-7.1-7.1L11.3 4.7" />
          <path d="M14 11a5 5 0 0 0-7.1-.1L4.1 13.7a5 5 0 0 0 7.1 7.1l1.5-1.5" />
        </>
      )
    case 'copy':
      return (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </>
      )
    case 'check':
      return <path d="m5 12.5 4.5 4.5L19 7.5" />
    case 'users':
      return (
        <>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 19c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16.5 14c2.8.2 5 2 5 4.5" />
        </>
      )
    case 'wifi':
      return (
        <>
          <path d="M2 9a15 15 0 0 1 20 0" />
          <path d="M5.5 13a10 10 0 0 1 13 0" />
          <path d="M9 17a5 5 0 0 1 6 0" />
          <circle cx="12" cy="20" r="1" fill="currentColor" stroke="none" />
        </>
      )
    case 'send':
      return (
        <>
          <path d="M22 2 11 13" />
          <path d="M22 2 15 22l-4-9-9-4Z" />
        </>
      )
    case 'logout':
      return (
        <>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="m16 17 5-5-5-5M21 12H9" />
        </>
      )
    case 'crown':
      return <path d="m3 18 2-10 4.5 4L12 5l2.5 7L19 8l2 10H3Z" />
    case 'trade':
      return (
        <>
          <path d="m16 4 4 4-4 4" />
          <path d="M4 8h16" />
          <path d="m8 20-4-4 4-4" />
          <path d="M20 16H4" />
        </>
      )
    case 'clock':
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )
    case 'music':
      return (
        <>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </>
      )
    case 'cheers':
      return (
        <>
          <path d="M8 22h8M12 15v7M6 3h12l-1.6 7.5a4.5 4.5 0 0 1-8.8 0L6 3Z" />
          <path d="M7.2 8h9.6" />
          <path d="M3 7l1.8 1M21 7l-1.8 1" />
        </>
      )
    case 'poke':
      return (
        <>
          <path d="M12 3l2.2 4.4 4.8.7-3.5 3.4.8 4.8-4.3-2.3-4.3 2.3.8-4.8L5 8.1l4.8-.7Z" />
          <path d="M4 19l3-2M20 19l-3-2" />
        </>
      )
    case 'applause':
      return (
        <>
          <path d="M12 3v3M5.6 5.6l2.1 2.1M18.4 5.6l-2.1 2.1" />
          <path d="M7 14l4.5-4.5a1.5 1.5 0 0 1 2.1 2.1L12 13.2l2.6-2.6a1.5 1.5 0 0 1 2.1 2.1l-4.2 4.2a4.5 4.5 0 0 1-6.4 0L4.8 15.6A1.8 1.8 0 0 1 7 14Z" />
        </>
      )
    case 'trophy':
      return (
        <>
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />
        </>
      )
    case 'shuffle':
      return (
        <>
          <path d="m16 3 4 4-4 4" />
          <path d="M4 17h3c2 0 3-1 5-4s3-4 5-4h3" />
          <path d="m16 13 4 4-4 4" />
          <path d="M4 7h3c1.5 0 2.5.6 3.7 2.2" />
        </>
      )
    case 'sliders':
      return (
        <>
          <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
          <path d="M2 14h4M10 8h4M18 16h4" />
        </>
      )
  }
}

export function UiIcon({ name, className = 'h-4 w-4' }: { name: UiIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {uiIconPaths(name)}
    </svg>
  )
}

function tokenGlyph(token: string) {
  switch (token) {
    case 'crown':
      return <path d="M5 17h14M6 17 4.8 9.2 9 12l3-5 3 5 4.2-2.8L18 17" />
    case 'anchor':
      return <path d="M12 6v12m-3-9h6M7 14a5 5 0 0 0 10 0M12 5a1.2 1.2 0 1 0 0 .01" />
    case 'rocket':
      return (
        <path d="M12 4c2.8 2 4 5.2 4 9H8c0-3.8 1.2-7 4-9ZM8 13l-2 3h2m8-3 2 3h-2M10 16l2 3 2-3" />
      )
    case 'shield':
      return <path d="M12 4 6 6.8V12c0 4 2.8 6.8 6 8 3.2-1.2 6-4 6-8V6.8L12 4Z" />
    case 'compass':
      return (
        <>
          <circle cx="12" cy="12" r="7" />
          <path d="m14.8 9.2-1.6 4.2-4 1.6 1.6-4.2 4-1.6Z" />
        </>
      )
    case 'lantern':
      return (
        <>
          <path d="M9.5 5h5M10 19h4" />
          <rect x="7.5" y="7" width="9" height="10" rx="4.5" />
        </>
      )
    case 'bell':
      return <path d="M12 4a5 5 0 0 0-5 5v4l-1.5 2h13L17 13V9a5 5 0 0 0-5-5ZM10 18a2 2 0 0 0 4 0" />
    case 'gem':
      return <path d="m7 6 10 0 2 4-7 9-7-9 2-4Z" />
    case 'key':
      return (
        <>
          <circle cx="8.5" cy="12" r="3" />
          <path d="M11.5 12H19m-2 0v3m-3-3v2" />
        </>
      )
    case 'leaf':
      return <path d="M6 18c0-6.5 4-11.5 12-11.5 0 7.5-5 11.5-12 11.5Zm0 0 8-8" />
    case 'wave':
      return <path d="M5 10c2-2 4-2 6 0s4 2 6 0 2-1 2-1M5 15c2-2 4-2 6 0s4 2 6 0 2-1 2-1" />
    case 'bolt':
      return <path d="M13 4 6.5 13H12l-1 7 6.5-9H12l1-7Z" />
    case 'flame':
      return <path d="M12 4c3 3 5 6 5 9a5 5 0 0 1-10 0c0-2 1-4 2.5-5.5C9.5 9.5 11 10 12 8V4Z" />
    case 'star':
      return (
        <path d="m12 4 2.3 4.8 5.2.7-3.8 3.6.9 5.2-4.6-2.4-4.6 2.4.9-5.2-3.8-3.6 5.2-.7L12 4Z" />
      )
    case 'moon':
      return <path d="M15.5 14.5A6 6 0 0 1 9.5 5.8 6.5 6.5 0 1 0 18.2 14a5.8 5.8 0 0 1-2.7.5Z" />
    case 'sun':
      return (
        <>
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 4.5v2M12 17.5v2M4.5 12h2M17.5 12h2M6.7 6.7l1.4 1.4M15.9 15.9l1.4 1.4M17.3 6.7l-1.4 1.4M8.1 15.9l-1.4 1.4" />
        </>
      )
    case 'hex':
      return <path d="m12 4 6.5 3.8v8.4L12 20l-6.5-3.8V7.8L12 4Z" />
    case 'prism':
      return <path d="M12 4.5 4.5 18h15L12 4.5Zm0 0v13.5" />
    case 'rook':
      return <path d="M7 19h10M8.5 19v-8h7v8M7 6h2v2.5h2V6h2v2.5h2V6h2v5H7V6Z" />
    case 'knight':
      return <path d="M8 19h9m-7-2 1-5-3-1.5L11 5l4 1.5c1.5 1 2 3 1.5 5.5l-1 5H10Z" />
    case 'bishop':
      return <path d="M8 19h8m-4-14a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-3.5 12L12 9l3.5 8h-7Z" />
    case 'dice':
      return (
        <>
          <rect x="6" y="6" width="12" height="12" rx="2.5" />
          <circle cx="9.5" cy="9.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
        </>
      )
    case 'coin':
      return (
        <>
          <circle cx="12" cy="12" r="6.5" />
          <circle cx="12" cy="12" r="2.2" />
        </>
      )
    case 'wheel':
      return (
        <>
          <circle cx="12" cy="12" r="6.5" />
          <path d="M12 5.5v13M5.5 12h13" />
        </>
      )
    case 'tower':
      return <path d="M7 19h10M9 19l1-9h4l1 9M8 10l4-5 4 5H8Z" />
    case 'bridge':
      return <path d="M4 16h16M5 16c1.5-5 12.5-5 14 0M9 12.5V16m6-3.5V16" />
    case 'train':
      return <path d="M7 5h10v9H7V5Zm0 5h10M9 17l-1.5 2M15 17l1.5 2" />
    case 'ship':
      return <path d="M5 15h14l-2 4H7l-2-4Zm3 0V9h8v6m-4-6V6" />
    case 'wing':
      return <path d="M5 17c4 0 9-2.5 13-11-3.5 1-6.5 2-9 5l-4 6Z" />
    default:
      // Classic wooden pawn silhouette
      return (
        <>
          <circle cx="12" cy="8" r="3" />
          <path d="M7.5 18.5h9l-2-6.5h-5l-2 6.5Z" />
        </>
      )
  }
}

function sculptedPawnSvg(token: string, color: string) {
  switch (token) {
    case 'crown':
      return (
        <>
          <path
            d="M3.5 18.5h17l1.3-10.2-5 4-4.8-7.5-4.8 7.5-5-4L3.5 18.5Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <rect
            x="4"
            y="18.2"
            width="16"
            height="3"
            rx="1.2"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.6"
          />
          <circle cx="12" cy="4.3" r="1.6" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.3" />
          <circle cx="2.3" cy="8.1" r="1.4" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.2" />
          <circle cx="21.7" cy="8.1" r="1.4" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.2" />
          <circle cx="12" cy="14.5" r="1.4" fill="#FFFDF9" />
        </>
      )
    case 'rocket':
      return (
        <>
          <path
            d="M8.5 14 4.5 18l4.5-.8Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 14 19.5 18l-4.5-.8Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M12 2.4c3.6 3 4.8 7.3 4.3 14.3H7.7C7.2 9.7 8.4 5.4 12 2.4Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 6.2c.8-1.5 1.6-2.7 2.4-3.4.8.7 1.6 1.9 2.4 3.4H9.6Z"
            fill="#FFFDF9"
            stroke="#0E1B33"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="11.2" r="2.2" fill="#F7F8F4" stroke="#0E1B33" strokeWidth="1.4" />
          <path
            d="M10 17.5 12 21.5l2-4Z"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </>
      )
    case 'rook':
      return (
        <>
          <path
            d="M5 4.2h3.2v2.6h2.2V4.2h3.2v2.6h2.2V4.2H19v5l-2 1.8v7.5h2v2.7H5v-2.7h2V11L5 9.2v-5Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M10.2 18.5v-4.2a1.8 1.8 0 0 1 3.6 0v4.2" fill="#0E1B33" />
          <path
            d="M7.2 9.2h9.6"
            stroke="#FFFDF9"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.65"
          />
        </>
      )
    case 'gem':
      return (
        <>
          <path
            d="M6.8 4.2h10.4L21.5 10 12 21.2 2.5 10l4.3-5.8Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M2.8 10h18.4M8.5 4.4 7.5 10 12 20.8 16.5 10l-1-5.6"
            fill="none"
            stroke="#FFFDF9"
            strokeWidth="1.35"
            strokeLinejoin="round"
            opacity="0.72"
          />
          <path d="M8.8 5.4h4.5L11.2 9H7.8l1-3.6Z" fill="#FFFDF9" opacity="0.45" />
        </>
      )
    case 'ship':
      return (
        <>
          <path
            d="M11 3.2v12.2M11.6 4.2c4.4 2.2 6.8 6 7 10H11.6V4.2Z"
            fill="#F7F8F4"
            stroke="#0E1B33"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M10.2 6.2 5.8 13.8h4.4V6.2Z"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M2.8 15.2h18.4l-2.6 5.2H5.4l-2.6-5.2Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M5.6 17.4h12.8"
            stroke="#FFFDF9"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.65"
          />
        </>
      )
    case 'lantern':
      return (
        <>
          <path
            d="M12 2.2v2.4M9 4.2h6M9.5 19.8h5M12 19.8v2"
            stroke="#0E1B33"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect
            x="5.2"
            y="5.6"
            width="13.6"
            height="13.2"
            rx="6.6"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
          />
          <path
            d="M9.6 5.8c-1.8 3.2-1.8 9.6 0 12.8M14.4 5.8c1.8 3.2 1.8 9.6 0 12.8M5.6 12.2h12.8"
            fill="none"
            stroke="#F4C05A"
            strokeWidth="1.4"
          />
          <rect x="8.8" y="4.2" width="6.4" height="2" rx="0.8" fill="#0E1B33" />
          <rect x="9.1" y="18.2" width="5.8" height="2" rx="0.8" fill="#0E1B33" />
        </>
      )
    case 'knight':
      return (
        <>
          <path
            d="M6.8 18.8h10.4l-.8-5.4c1.2-2.2 1.2-5-1.2-7l1-2.8-3.4 1.2-1.8-1.4-2.5 3.6-2.4 2.4c-.7.7-.2 2.1.9 2.3l2.6.5-2.8 6.6Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <rect
            x="5.2"
            y="18.4"
            width="13.6"
            height="3"
            rx="1.2"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.6"
          />
          <circle cx="10.2" cy="8.8" r="1.2" fill="#FFFDF9" stroke="#0E1B33" strokeWidth="0.9" />
          <path
            d="M14.8 7.6c1.2 1.4 1.2 3.6.3 5.2"
            stroke="#FFFDF9"
            strokeWidth="1.3"
            strokeLinecap="round"
            fill="none"
            opacity="0.6"
          />
        </>
      )
    case 'tower':
      return (
        <>
          <path d="M12 2.2v2.6" stroke="#0E1B33" strokeWidth="1.8" strokeLinecap="round" />
          <rect
            x="7.5"
            y="14.2"
            width="9"
            height="5.6"
            fill="#F7F8F4"
            stroke="#0E1B33"
            strokeWidth="1.7"
          />
          <rect
            x="8.8"
            y="8.8"
            width="6.4"
            height="4.8"
            fill="#F7F8F4"
            stroke="#0E1B33"
            strokeWidth="1.6"
          />
          <path
            d="M4.2 14.8 12 10.6l7.8 4.2H4.2Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M6.6 9.5 12 4.6l5.4 4.9H6.6Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M10.4 19.8v-2.8a1.6 1.6 0 0 1 3.2 0v2.8Z" fill="#0E1B33" />
          <rect
            x="5.5"
            y="19.4"
            width="13"
            height="2.4"
            rx="1"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.5"
          />
        </>
      )
    case 'star':
      return (
        <>
          <path
            d="m12 2.6 2.8 5.9 6.5.9-4.7 4.5 1.1 6.5L12 17.3l-5.7 3.1 1.1-6.5-4.7-4.5 6.5-.9L12 2.6Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.6" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.4" />
          <path
            d="M9.8 8.4 12 4.6"
            stroke="#FFFDF9"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.7"
          />
        </>
      )
    case 'shield':
      return (
        <>
          <path
            d="M12 2.6 4.4 5.8v6.1c0 4.6 3.1 7.9 7.6 9.6 4.5-1.7 7.6-5 7.6-9.6V5.8L12 2.6Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M12 5.4v13.2M7.2 11.2h9.6"
            stroke="#F4C05A"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="11.2" r="2.6" fill="#FFFDF9" stroke="#0E1B33" strokeWidth="1.4" />
        </>
      )
    case 'train':
      return (
        <>
          <rect
            x="4"
            y="6.8"
            width="7.2"
            height="8.8"
            rx="1"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.8"
          />
          <rect
            x="3"
            y="5.6"
            width="9"
            height="2"
            rx="0.8"
            fill="#F7F8F4"
            stroke="#0E1B33"
            strokeWidth="1.5"
          />
          <rect
            x="11"
            y="9.8"
            width="8.8"
            height="6.2"
            rx="1.4"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.8"
          />
          <path
            d="M16.2 9.8V5.6h2.8v4.2"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect
            x="5.6"
            y="9"
            width="3.8"
            height="2.8"
            rx="0.6"
            fill="#F7F8F4"
            stroke="#0E1B33"
            strokeWidth="1.2"
          />
          <path d="M19.6 15.8 22 18.2h-4.4" fill="#0E1B33" />
          <circle cx="7.4" cy="17.8" r="2.6" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.7" />
          <circle cx="16.2" cy="17.8" r="2.6" fill="#F4C05A" stroke="#0E1B33" strokeWidth="1.7" />
        </>
      )
    case 'pawn':
      return (
        <>
          <path
            d="M8.8 11.4h6.4l2.4 7.4H6.4l2.4-7.4Z"
            fill={color}
            stroke="#0E1B33"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <rect x="5.2" y="18.2" width="13.6" height="3.2" rx="1.4" fill="#0E1B33" />
          <rect
            x="7.8"
            y="10.2"
            width="8.4"
            height="2.2"
            rx="1"
            fill="#F4C05A"
            stroke="#0E1B33"
            strokeWidth="1.5"
          />
          <circle cx="12" cy="6.8" r="4.1" fill={color} stroke="#0E1B33" strokeWidth="1.9" />
          <path
            d="M9.8 5.2a2.6 2.6 0 0 1 2.8-1"
            stroke="#FFFDF9"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
            opacity="0.7"
          />
        </>
      )
    default:
      return null
  }
}

export function PawnSvg({
  token,
  color,
  size = 24,
  className = '',
}: {
  token: string
  color: string
  size?: number
  className?: string
}) {
  const sculpted = sculptedPawnSvg(token, color)
  if (sculpted) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
        {sculpted}
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M8 2.4h8l5.6 5.6v8L16 21.6H8L2.4 16V8L8 2.4Z"
        fill={color}
        stroke="#0E1B33"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <g
        fill="none"
        stroke="#FFFDF9"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {tokenGlyph(token)}
      </g>
    </svg>
  )
}

const PIP_MAP: Record<number, ReadonlyArray<[number, number]>> = {
  1: [[22, 22]],
  2: [
    [12, 12],
    [32, 32],
  ],
  3: [
    [12, 12],
    [22, 22],
    [32, 32],
  ],
  4: [
    [12, 12],
    [32, 12],
    [12, 32],
    [32, 32],
  ],
  5: [
    [12, 12],
    [32, 12],
    [22, 22],
    [12, 32],
    [32, 32],
  ],
  6: [
    [12, 11],
    [32, 11],
    [12, 22],
    [32, 22],
    [12, 33],
    [32, 33],
  ],
}

export function DiceSvg({
  value,
  rolling = false,
  size = 46,
}: {
  value: number
  rolling?: boolean
  size?: number
}) {
  const pips = PIP_MAP[value] ?? PIP_MAP[1] ?? []
  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-xl shadow-xl ${rolling ? 'dice-rolling' : ''}`}
      role="img"
      aria-label={`Die ${value}`}
    >
      <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
        <rect
          x="1.5"
          y="1.5"
          width="41"
          height="41"
          rx="9"
          fill="#FBF6EC"
          stroke="#0E1B33"
          strokeWidth="2.5"
        />
        <rect
          x="4.5"
          y="4.5"
          width="35"
          height="35"
          rx="6.5"
          fill="none"
          stroke="#E5D5BC"
          strokeWidth="1.5"
        />
        {pips.map(([cx, cy]) => (
          <circle
            key={`${cx}-${cy}`}
            cx={cx}
            cy={cy}
            r="3.8"
            fill={value === 1 ? '#C22F2F' : '#0E1B33'}
          />
        ))}
      </svg>
    </div>
  )
}

export function HouseBadge({ houses, hotelLabel }: { houses: number; hotelLabel: string }) {
  if (houses <= 0) return null
  if (houses >= 5) {
    return (
      <span className="inline-flex items-center" title={hotelLabel}>
        <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
          <path
            d="M1.5 9V4L7 1l5.5 3v5Z"
            fill="#C22F2F"
            stroke="#0E1B33"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-[1px]">
      {['h1', 'h2', 'h3', 'h4'].slice(0, houses).map((hid) => (
        <svg key={hid} width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
          <path
            d="M1.2 9V4.4L5 1.3l3.8 3.1V9Z"
            fill="#15803D"
            stroke="#0E1B33"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  )
}

function reactionAccent(kind: ReactionKind): { bg: string; stroke: string } {
  switch (kind) {
    case 'ouch':
    case 'bankrupt':
      return { bg: '#FEE2E2', stroke: '#991B1B' }
    case 'jail':
      return { bg: '#FEF3C7', stroke: '#92400E' }
    case 'free':
    case 'celebrate':
      return { bg: '#DCFCE7', stroke: '#166534' }
    case 'jackpot':
    case 'crown':
      return { bg: '#FEF08A', stroke: '#854D0E' }
    case 'wave':
      return { bg: '#DBEAFE', stroke: '#1E40AF' }
    case 'gg':
      return { bg: '#EDE9FE', stroke: '#5B21B6' }
  }
}

export function ReactionBubbleSvg({ kind, label }: { kind: ReactionKind; label: string }) {
  const accent = reactionAccent(kind)
  const iconName: UiIconName =
    kind === 'ouch'
      ? 'pay'
      : kind === 'bankrupt'
        ? 'skull'
        : kind === 'jail'
          ? 'jail'
          : kind === 'free'
            ? 'flag'
            : kind === 'jackpot'
              ? 'coin'
              : kind === 'crown'
                ? 'crown'
                : kind === 'wave'
                  ? 'users'
                  : kind === 'gg'
                    ? 'win'
                    : 'cash'

  return (
    <div
      className="reaction-pop pointer-events-none absolute -top-6 right-2 z-20 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-extrabold text-ink shadow-sm"
      style={{ backgroundColor: accent.bg, color: accent.stroke }}
    >
      <UiIcon name={iconName} className="h-3.5 w-3.5 shrink-0" />
      <span className="font-display whitespace-nowrap">{label}</span>
    </div>
  )
}

function lobbyEmoteAccent(emote: LobbyEmoteKind): {
  bg: string
  stroke: string
  icon: UiIconName
} {
  switch (emote) {
    case 'cheers':
      return { bg: '#FEF08A', stroke: '#854D0E', icon: 'cheers' }
    case 'poke':
      return { bg: '#FFE4E6', stroke: '#9F1239', icon: 'poke' }
    case 'wave':
      return { bg: '#DBEAFE', stroke: '#1E40AF', icon: 'users' }
    case 'applause':
      return { bg: '#DCFCE7', stroke: '#166534', icon: 'applause' }
  }
}

export function LobbyEmoteBubbleSvg({
  emote,
  label,
  fromName,
}: {
  emote: LobbyEmoteKind
  label: string
  fromName: string
}) {
  const accent = lobbyEmoteAccent(emote)
  return (
    <div
      className="reaction-pop pointer-events-none absolute -top-5 right-2 z-20 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-extrabold shadow-sm"
      style={{ backgroundColor: accent.bg, color: accent.stroke }}
    >
      <UiIcon name={accent.icon} className="h-3.5 w-3.5 shrink-0" />
      <span className="font-display whitespace-nowrap">
        {fromName}: {label}
      </span>
    </div>
  )
}
