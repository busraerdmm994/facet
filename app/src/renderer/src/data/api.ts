import { useEffect } from 'react'
import { OTHER_COLOR, PERSON_COLORS } from './catalog'
import type { FacetApi } from '../../../preload'
import type { Person } from './types'

/** Masaüstü API'si. Tarayıcıda açılırsa anlaşılır bir hata verir. */
export function api(): FacetApi {
  if (!window.facet) throw new Error('Facet masaüstü uygulaması içinde çalışmıyor. "npm run dev" ile başlatın.')
  return window.facet
}

export const hasApi = () => Boolean(window.facet)

export const colorAt = (index: number) => PERSON_COLORS[index] ?? OTHER_COLOR
export const personColor = (p: Person, index: number) => colorAt(p.colorIndex ?? index)
export const personLabel = (p: Person, index: number) => p.name || `Kişi ${index + 1}`

type JobHandlers = {
  progress?: (payload: Record<string, unknown>) => void
  done?: (payload: Record<string, unknown>) => void
  failed?: (message: string) => void
}

/** Belirli bir işin olaylarını dinler. */
export function useJob(jobId: string | null, handlers: JobHandlers): void {
  useEffect(() => {
    if (!jobId || !window.facet) return
    return window.facet.onJob((channel, raw) => {
      const payload = raw as Record<string, unknown>
      if (payload['jobId'] !== jobId) return
      if (channel === 'job:progress') handlers.progress?.(payload)
      else if (channel === 'job:done') handlers.done?.(payload)
      else handlers.failed?.(String(payload['message'] ?? 'Bilinmeyen hata'))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
