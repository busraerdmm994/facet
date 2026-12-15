import type { FacetApi } from '../../preload'

declare global {
  interface Window {
    /** Preload üzerinden açılan masaüstü API'si. Tarayıcıda önizlerken tanımsızdır. */
    facet?: FacetApi
  }
}

export {}
