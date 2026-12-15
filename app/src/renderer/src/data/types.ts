export type Purpose = 'archive' | 'count' | 'video'

export type Detector = 'yunet' | 'retinaface' | 'mtcnn'
export type Recognizer = 'arcface' | 'facenet' | 'auraface'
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

export interface Session {
  id: string
  name: string
  purpose: Purpose
  source: string
  createdAt: string
  settings: PipelineSettings
  photoCount: number
  faceCount: number
  personCount: number
  unmatchedCount: number
  /** Video oturumları için süre (saniye). */
  durationSec?: number
}

export interface Person {
  id: string
  name: string | null
  color: string
  faceCount: number
  /** Yüz çiziminde kişiye özgü özellikler için tohum. */
  identity: number
  /** Yüz glifi üretmek için tohum değerleri. */
  faceSeeds: number[]
  /** Embedding haritasındaki merkez (0-1). */
  center: [number, number]
  /** Video: kişinin göründüğü zaman aralıkları (saniye). */
  appearances: [number, number][]
}

export type StageId = 'preprocess' | 'detect' | 'align' | 'quality' | 'embed' | 'cluster'

export interface Stage {
  id: StageId
  title: string
  detail: string
}
