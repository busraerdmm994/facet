const PATHS = {
  folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  video: 'M3.5 6h11A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 16.5v-9A1.5 1.5 0 0 1 3.5 6zM16 10l5-3v10l-5-3',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.6 5.2',
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  merge: 'M6 4v5a4 4 0 0 0 4 4h8M14 9l4 4-4 4M6 20v-4',
  export: 'M12 4v11M7.5 8.5 12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  close: 'M6 6l12 12M18 6 6 18',
  play: 'M7 5v14l12-7z'
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  )
}

/** Facet işareti: tek bir yüz ışını, üç kişiye ayrılıyor. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M2 12h8" stroke="#18202E" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 5.5 16 12l-6 6.5z" fill="#18202E" />
      <path d="M16 12 22 6.5" stroke="#D1495B" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 12h6" stroke="#0089A8" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 12 22 17.5" stroke="#B97A06" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
