export type Purpose = 'archive' | 'count' | 'video'

export type Detector = 'yunet' | 'haar'
export type Recognizer = 'arcface' | 'sface' | 'eigenfaces'
export type Reducer = 'none' | 'pca' | 'umap'

export interface PipelineSettings {
  detector: Detector
  recognizer: Recognizer
  reducer: Reducer
  /** Bir kişi sayılmak için gereken en az yüz sayısı (HDBSCAN min_cluster_size). */
  minClusterSize: number
  /** HDBSCAN min_samples: büyüdükçe kümeleme daha temkinli olur. */
  minSamples: number
  /** 0-1 arası; altındaki yüzler bulanık ya da çok küçük sayılıp elenir. */
  qualityThreshold: number
  /** CLAHE ile aydınlatma düzeltmesi. */
  lightCorrection: boolean
  /** Video için saniyede incelenecek kare sayısı. */
  framesPerSecond: number
}

export interface SessionMeta {
  id: string
  name: string
  purpose: Purpose
  source: string
  createdAt: string
  settings: PipelineSettings
}

export interface Person {
  id: string
  name?: string | null
  /** Renk kişiyle birlikte kalır: birleştirme sonrası sıra değişse de aynı renk kullanılır. */
  colorIndex?: number
  faceCount: number
  /** data:image/jpeg URL'leri, en temsil edici yüz önce. */
  thumbs: string[]
  sources: string[]
  /** Video: kişinin göründüğü zaman aralıkları (saniye). */
  appearances: [number, number][]
}

export interface MapPoint {
  x: number
  y: number
  /** Kişinin sırası (people dizisindeki indeks); -1 eşleşmeyen yüz. */
  p: number
}

export interface Session extends SessionMeta {
  photoCount: number
  faceCount: number
  droppedCount: number
  personCount: number
  unmatchedCount: number
  unmatchedThumbs: string[]
  durationSec: number | null
  people: Person[]
  map: MapPoint[]
  elapsedSec: number
}

export type SessionSummary = Omit<Session, 'people' | 'map' | 'unmatchedThumbs'> & { cover: string[] }

export type StageId = 'preprocess' | 'detect' | 'align' | 'quality' | 'embed' | 'cluster'

export interface Stage {
  id: StageId
  title: string
  detail: string
}

export type Condition = 'normal' | 'lowlight' | 'pose' | 'lowres'

export interface LabRow {
  detector: Detector
  recognizer: Recognizer
  reducer: Reducer
  secondsPer100: number
  /** Koşul başına [saflık, ARI, NMI]; yeterli yüz yoksa koşul eksik olabilir. */
  scores: Partial<Record<Condition, [number, number, number]>>
  found: Partial<Record<Condition, number>>
}

export interface LabResult {
  createdAt: string
  dataset: { root: string; people: number; images: number }
  conditions: Condition[]
  rows: LabRow[]
}

export interface JobProgress {
  jobId: string
  stage: string
  done: number
  total: number
  faces?: number
  dropped?: number
  detector?: string
  embedder?: string
  condition?: string
}
