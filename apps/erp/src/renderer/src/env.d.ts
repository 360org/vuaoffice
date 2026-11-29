/// <reference types="vite/client" />
import type { VuaErpApi } from '../../shared/types'

declare global {
  interface Window {
    vuaErpApi?: VuaErpApi
  }
}
