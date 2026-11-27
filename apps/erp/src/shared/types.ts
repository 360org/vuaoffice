export interface ErpAccountStatus {
  hasInstance: boolean
  instanceUrl?: string
  backendUrl?: string
  plan?: string
  email?: string
  name?: string
  isOnline: boolean
  offlineCount: number
}

export interface VuaErpApi {
  getStatus(): Promise<ErpAccountStatus>
  openInBrowser(): Promise<void>
  reload(): Promise<void>
  syncOffline(): Promise<{ success: boolean; syncedCount: number }>
}
