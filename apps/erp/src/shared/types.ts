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

export interface ErpAttachmentMeta {
  path: string
  name: string
  ext: string
  sizeBytes: number
}

export interface ErpAttachmentAddResult {
  accepted: ErpAttachmentMeta[]
  rejected: string[]
}

export interface VuaErpApi {
  getStatus(): Promise<ErpAccountStatus>
  openInBrowser(): Promise<void>
  reload(): Promise<void>
  syncOffline(): Promise<{ success: boolean; syncedCount: number }>
  getAiSettings?: () => Promise<any>
  setAiSettings?: (settings: unknown) => Promise<void>
  onAiSettingsChanged?: (handler: () => void) => () => void
  gskStatus?: () => Promise<{ loggedIn?: boolean } | null>
  aiStream?: (request: unknown) => Promise<void>
  aiStreamCancel?: (requestId: string) => Promise<void>
  onAiStream?: (handler: (chunk: unknown) => void) => () => void
  openAiModelSettings?: () => Promise<void>
  getAiPanelPrefs?: () => Promise<any>
  setAiPanelPrefs?: (prefs: unknown) => Promise<any>
  onAiPanelPrefsChanged?: (handler: (prefs: unknown) => void) => () => void
  skillsList?: () => Promise<Array<{ name: string; description: string }>>
  skillText?: (name: string) => Promise<string | null>
  openSkillsSettings?: () => Promise<void>
  pickAttachments?: () => Promise<ErpAttachmentAddResult | null>
  addAttachmentPaths?: (paths: string[]) => Promise<ErpAttachmentAddResult | null>
  readAttachmentImage?: (
    path: string,
  ) => Promise<{ ok: boolean; base64?: string; mime?: string } | null>
  getLanguage?: () => Promise<string>
  getTheme?: () => Promise<string>
  onLanguageChanged?: (handler: (lang: string) => void) => () => void
  onThemeChanged?: (handler: (theme: string) => void) => () => void
}
