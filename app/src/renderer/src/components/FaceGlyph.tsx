import { rng } from '@/data/random'

const SKIN = ['#F1D3BC', '#E5B998', '#D4A27C', '#B98361', '#8E5F43', '#F3DCCB']
const HAIR = ['#2B211C', '#4A3326', '#7A5233', '#1E1E24', '#9A7A55', '#B9B2A8']

interface Props {
  /** Bu kırpmaya özgü tohum: poz ve küçük farklar. */
  seed: number
  /** Kişiye özgü tohum: ten, saç, gözlük. Verilmezse seed kullanılır. */
  identity?: number
  /** Kişinin rengi: kırpmanın arka planına hafifçe karışır. */
  tint?: string
  className?: string
  title?: string
}

/**
 * Motor bağlanana kadar gerçek yüz kırpmalarının yerini tutan, tohumdan üretilen sade yüz çizimi.
 * Aynı kişinin yüzleri ortak özellikler taşısın diye kimlik özellikleri identity tohumundan,
 * poz ise her kırpmanın kendi tohumundan gelir.
 */
export function FaceGlyph({ seed, identity, tint = '#8C95A4', className = 'face', title }: Props) {
  const id = rng(identity ?? seed)
  const r = rng(seed)
  const skin = SKIN[Math.floor(id() * SKIN.length)]
  const hair = HAIR[Math.floor(id() * HAIR.length)]
  const hairStyle = Math.floor(id() * 3)
  const glasses = id() < 0.18
  const w = 22 + id() * 6 + r() * 1.5
  const h = 28 + id() * 5 + r() * 1.5
  const tilt = (r() - 0.5) * 16
  const dx = (r() - 0.5) * 7

  return (
    <svg className={className} viewBox="0 0 60 70" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <rect width="60" height="70" fill={tint} opacity="0.16" />
      <g transform={`translate(${30 + dx} 38) rotate(${tilt})`}>
        <path d="M-26 36 Q-24 16 0 14 Q24 16 26 36 Z" fill={hair} opacity="0.55" />
        <rect x="-6" y="8" width="12" height="12" rx="4" fill={skin} />
        {hairStyle === 2 && <ellipse cx="0" cy="-2" rx={w * 0.62} ry={h * 0.66} fill={hair} />}
        <ellipse cx="0" cy="0" rx={w / 2} ry={h / 2} fill={skin} />
        {hairStyle === 0 && <path d={`M${-w / 2} -2 Q${-w / 2} ${-h / 2 - 4} 0 ${-h / 2 - 3} Q${w / 2} ${-h / 2 - 4} ${w / 2} -2 Q${w / 4} ${-h / 2 + 4} ${-w / 2} -2 Z`} fill={hair} />}
        {hairStyle === 1 && <path d={`M${-w / 2 - 1} 0 Q${-w / 2} ${-h / 2 - 5} 0 ${-h / 2 - 2} Q${w / 2} ${-h / 2 - 5} ${w / 2 + 1} 0 L${w / 2 - 2} -4 Q0 ${-h / 2 + 2} ${-w / 2 + 2} -4 Z`} fill={hair} />}
        {hairStyle === 2 && <path d={`M${-w / 2} -3 Q0 ${-h / 2 - 2} ${w / 2} -3 Q0 ${-h / 2 + 5} ${-w / 2} -3 Z`} fill={hair} />}
        <circle cx="-5" cy="-1" r="1.4" fill="#2A2420" />
        <circle cx="5" cy="-1" r="1.4" fill="#2A2420" />
        {glasses && (
          <g fill="none" stroke="#2A2420" strokeWidth="0.9">
            <circle cx="-5" cy="-1" r="3.6" />
            <circle cx="5" cy="-1" r="3.6" />
            <path d="M-1.4 -1 H1.4" />
          </g>
        )}
        <path d="M-3.5 7 Q0 9 3.5 7" fill="none" stroke="#7A4B3A" strokeWidth="1.1" strokeLinecap="round" />
      </g>
    </svg>
  )
}
