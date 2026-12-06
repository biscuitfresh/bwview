import type { BwApi } from './index'

declare global {
  interface Window {
    bw: BwApi
  }
}

export {}
