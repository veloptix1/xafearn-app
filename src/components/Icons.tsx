// Icônes SVG arrondies (trait 2, angles arrondis) : remplacent les emojis dans toute l'app.
type P = { size?: number; className?: string; filled?: boolean }

const base = (size = 22, className = '') => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, className,
})

export const IconHeart = ({ size, className, filled }: P) => (
  <svg {...base(size, className)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20.5s-7.5-4.6-9.6-9.2C.9 8.2 2.8 4.5 6.5 4.5c2.1 0 3.6 1.2 4.5 2.6.9-1.4 2.4-2.6 4.5-2.6 3.7 0 5.6 3.7 4.1 6.8-2.1 4.6-9.6 9.2-9.6 9.2z" />
  </svg>
)
export const IconComment = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 20.5l1.4-4.9A8.5 8.5 0 1 1 21 11.5z" />
  </svg>
)
export const IconShare = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" />
    <path d="M8 12H6.5A2.5 2.5 0 0 0 4 14.5v4A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-4A2.5 2.5 0 0 0 17.5 12H16" />
  </svg>
)
export const IconDownload = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
    <path d="M4.5 16.5v1.5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-1.5" />
  </svg>
)
export const IconCoin = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v9M9.5 10c0-1 1-1.6 2.5-1.6s2.5.6 2.5 1.6-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.6 2.5 1.6 2.5-.6 2.5-1.6" />
  </svg>
)
export const IconVolume = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
    <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
)
export const IconVolumeOff = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </svg>
)
export const IconBack = ({ size, className }: P) => (
  <svg {...base(size, className)}><path d="M15 5l-7 7 7 7" /></svg>
)
export const IconClose = ({ size, className }: P) => (
  <svg {...base(size, className)}><path d="M6 6l12 12M18 6 6 18" /></svg>
)
export const IconSend = ({ size, className }: P) => (
  <svg {...base(size, className)}><path d="M21 3 10.5 13.5M21 3l-6.5 18-3.5-8-8-3.5L21 3z" /></svg>
)
export const IconTrash = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M4 7h16M9.5 7V5h5v2M6.5 7l1 13h9l1-13" />
  </svg>
)
export const IconPlay = ({ size, className }: P) => (
  <svg {...base(size, className)} fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z" /></svg>
)
export const IconLink = ({ size, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
)
