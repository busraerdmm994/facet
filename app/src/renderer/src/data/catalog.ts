import type { Detector, PipelineSettings, Purpose, Recognizer, Reducer, Stage } from './types'

export interface PurposeInfo {
  id: Purpose
  title: string
  summary: string
  sourceKind: 'folder' | 'video'
  sourceLabel: string
  outcome: string
  defaults: PipelineSettings
}

export const PURPOSES: PurposeInfo[] = [
  {
    id: 'archive',
    title: 'Arşivimi düzenle',
    summary: 'Bir fotoğraf klasöründeki herkesi bulur, her kişiyi kendi grubuna toplar.',
    sourceKind: 'folder',
    sourceLabel: 'Fotoğraf klasörü',
    outcome: 'Kişi başına klasörler halinde dışa aktarılır.',
    defaults: {
      detector: 'yunet',
      recognizer: 'arcface',
      reducer: 'pca',
      minClusterSize: 3,
      minSamples: 2,
      qualityThreshold: 0.45,
      lightCorrection: true,
      thresholdStep: true,
      framesPerSecond: 2
    }
  },
  {
    id: 'count',
    title: 'Kişi say',
    summary: 'Etkinlik ya da sınıf fotoğraflarında kaç farklı kişi olduğunu çıkarır.',
    sourceKind: 'folder',
    sourceLabel: 'Fotoğraf klasörü',
    outcome: 'Tekil kişi sayısı ve her kişinin örnek yüzleri.',
    defaults: {
      detector: 'yunet',
      recognizer: 'arcface',
      reducer: 'pca',
      minClusterSize: 2,
      minSamples: 1,
      qualityThreshold: 0.35,
      lightCorrection: true,
      thresholdStep: true,
      framesPerSecond: 2
    }
  },
  {
    id: 'video',
    title: 'Kamera kaydını incele',
    summary: 'Videoda kimlerin, hangi saniyelerde göründüğünü bir zaman çizelgesine döker.',
    sourceKind: 'video',
    sourceLabel: 'Video dosyası',
    outcome: 'Kişi başına görünme aralıkları ve ekran süresi.',
    defaults: {
      detector: 'yunet',
      recognizer: 'sface',
      reducer: 'pca',
      minClusterSize: 8,
      minSamples: 4,
      qualityThreshold: 0.55,
      lightCorrection: true,
      thresholdStep: true,
      framesPerSecond: 3
    }
  }
]

export const purposeInfo = (id: Purpose): PurposeInfo => PURPOSES.find((p) => p.id === id)!

export const DETECTORS: { id: Detector; name: string; note: string }[] = [
  { id: 'yunet', name: 'YuNet', note: 'Derin ağ, 5 yüz noktası verir. Yan dönük ve küçük yüzlerde iyi.' },
  { id: 'haar', name: 'Haar (Viola-Jones)', note: 'Klasik yöntem. Hızlı ama yalnızca karşıdan yüzlerde güvenilir.' }
]

export const RECOGNIZERS: { id: Recognizer; name: string; note: string }[] = [
  { id: 'arcface', name: 'ArcFace', note: '512 boyutlu vektör (AuraFace ağırlıkları). En ayırt edici, en yavaş.' },
  { id: 'sface', name: 'SFace', note: '128 boyutlu vektör. ArcFace\'e yakın başarı, çok daha hızlı.' },
  { id: 'eigenfaces', name: 'Eigenfaces', note: 'Klasik PCA yöntemi, ağ kullanmaz. Karşılaştırma için.' }
]

export const REDUCERS: { id: Reducer; name: string; note: string }[] = [
  { id: 'none', name: 'Yok', note: 'Vektörler olduğu gibi kümelenir.' },
  { id: 'pca', name: 'PCA', note: '32 boyuta doğrusal indirgeme. Gürültüyü azaltır.' }
]

export const detectorName = (id: string) => DETECTORS.find((d) => d.id === id)?.name ?? id
export const recognizerName = (id: string) => RECOGNIZERS.find((d) => d.id === id)?.name ?? id
export const reducerName = (id: string) => REDUCERS.find((d) => d.id === id)?.name ?? id

export const STAGES: Stage[] = [
  { id: 'preprocess', title: 'Ön işleme', detail: 'Boyutlandırma, CLAHE ile aydınlatma düzeltme' },
  { id: 'detect', title: 'Yüz tespiti', detail: 'Her karede yüz kutuları ve 5 nokta' },
  { id: 'align', title: 'Hizalama', detail: 'Gözler aynı hizaya, 112×112 kırpma' },
  { id: 'quality', title: 'Kalite filtresi', detail: 'Bulanık, karanlık ve küçük yüzler elenir' },
  { id: 'embed', title: 'Öznitelik çıkarımı', detail: 'Her yüz için bir vektör' },
  { id: 'cluster', title: 'Kümeleme', detail: 'HDBSCAN ile kişilere ayırma' }
]

/**
 * Kişilere atanan renkler, sabit sırayla. Arayüzde renk yalnızca kişiyi temsil eder.
 * Renk körlüğü ve kontrast kontrolünden geçmiş 8 renk; 9. kişiden sonrası nötr gride düşer.
 */
export const PERSON_COLORS = [
  '#D1495B',
  '#0089A8',
  '#B97A06',
  '#5B4BB0',
  '#3E8E5A',
  '#C25F9E',
  '#2F6FD0',
  '#A8601F'
]

export const OTHER_COLOR = '#8C95A4'

/** Kontrol sorularının kararsız bölgesi (motor: review.REVIEW_ZONES, LFW'de ölçüldü). */
export const REVIEW_ZONES: Partial<Record<Recognizer, [number, number]>> = {
  arcface: [0.25, 0.4],
  sface: [0.35, 0.5]
}
