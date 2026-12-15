// Python motoru bağlanana kadar arayüzü besleyen örnek veri.
// Tüm değerler tohumlu rastgele üretilir, her açılışta aynı görünür.
import { OTHER_COLOR, PERSON_COLORS, purposeInfo } from './catalog'
import type { Person, Purpose, Session } from './types'

export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Can', null, 'Elif', null, 'Burak', null, null]

export function makePeople(seed: number, count: number, video = false, duration = 0): Person[] {
  const r = rng(seed)
  return Array.from({ length: count }, (_, i) => {
    const faceCount = Math.round(4 + r() * (i < 3 ? 60 : 24))
    const angle = (i / count) * Math.PI * 2 + r() * 0.5
    const radius = 0.22 + r() * 0.16
    const appearances: [number, number][] = []
    if (video) {
      let t = r() * duration * 0.2
      while (t < duration) {
        const len = 4 + r() * 40
        appearances.push([t, Math.min(duration, t + len)])
        t += len + 10 + r() * duration * 0.25
      }
    }
    return {
      id: `p${i + 1}`,
      name: NAMES[i % NAMES.length],
      color: PERSON_COLORS[i] ?? OTHER_COLOR,
      faceCount,
      identity: Math.floor(r() * 1e9),
      faceSeeds: Array.from({ length: Math.min(faceCount, 12) }, () => Math.floor(r() * 1e9)),
      center: [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius],
      appearances
    }
  })
}

function session(
  id: string,
  name: string,
  purpose: Purpose,
  source: string,
  createdAt: string,
  photoCount: number,
  personCount: number,
  durationSec?: number
): Session {
  const faceCount = Math.round(photoCount * (purpose === 'count' ? 6.2 : 1.8))
  return {
    id,
    name,
    purpose,
    source,
    createdAt,
    settings: purposeInfo(purpose).defaults,
    photoCount,
    faceCount,
    personCount,
    unmatchedCount: Math.round(faceCount * 0.06),
    durationSec
  }
}

export const SAMPLE_SESSIONS: Session[] = [
  session('s1', 'Bahar şenliği 2025', 'count', 'D:\\Fotoğraflar\\Şenlik', '2026-12-12T14:20:00', 214, 87),
  session('s2', 'Aile arşivi', 'archive', 'D:\\Fotoğraflar\\Aile', '2026-12-09T20:05:00', 1312, 9),
  session('s3', 'Giriş kamerası, 3 Aralık', 'video', 'D:\\Kayıtlar\\giris-0312.mp4', '2026-12-04T09:40:00', 1860, 6, 620)
]

export function peopleFor(session: Session): Person[] {
  const seed = [...session.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)
  const shown = Math.min(session.personCount, PERSON_COLORS.length)
  return makePeople(seed, shown, session.purpose === 'video', session.durationSec ?? 0)
}

export interface LabRow {
  detector: string
  recognizer: string
  reducer: string
  /** Koşul başına [purity, ARI, NMI] */
  scores: Record<Condition, [number, number, number]>
  secondsPer100: number
}

export type Condition = 'normal' | 'lowlight' | 'pose' | 'lowres'

export const CONDITIONS: { id: Condition; name: string; note: string }[] = [
  { id: 'normal', name: 'Normal', note: 'Değiştirilmemiş görüntüler' },
  { id: 'lowlight', name: 'Düşük ışık', note: 'Gamma 2.2 ile karartma, gürültü' },
  { id: 'pose', name: 'Poz', note: 'Yalnızca 30° üzeri yan profiller' },
  { id: 'lowres', name: 'Düşük çözünürlük', note: 'Yüzler 24 piksele küçültülüp büyütülür' }
]

export const LAB_ROWS: LabRow[] = (() => {
  const combos: [string, string, string, number, number][] = [
    ['RetinaFace', 'ArcFace', 'UMAP', 0.95, 41],
    ['RetinaFace', 'ArcFace', 'PCA', 0.93, 38],
    ['YuNet', 'ArcFace', 'UMAP', 0.91, 19],
    ['YuNet', 'FaceNet', 'UMAP', 0.86, 14],
    ['MTCNN', 'FaceNet', 'PCA', 0.82, 33],
    ['YuNet', 'AuraFace', 'Yok', 0.88, 17]
  ]
  const drop: Record<Condition, number> = { normal: 0, lowlight: 0.09, pose: 0.14, lowres: 0.2 }
  const r = rng(42)
  return combos.map(([detector, recognizer, reducer, base, speed]) => {
    const scores = {} as LabRow['scores']
    for (const c of Object.keys(drop) as Condition[]) {
      const p = Math.max(0.4, base - drop[c] * (0.7 + r() * 0.6))
      scores[c] = [p, Math.max(0.2, p - 0.07 - r() * 0.06), Math.max(0.3, p - 0.03 - r() * 0.04)]
    }
    return { detector, recognizer, reducer, scores, secondsPer100: speed }
  })
})()
