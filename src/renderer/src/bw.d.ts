import type { BwApi } from './webApi'

declare global {
  interface Window {
    bw: BwApi
  }
}

export {}
