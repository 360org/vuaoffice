import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { VUA_MAIL_IPC } from '../shared/ipc-events'
import type {
  EmailAccount,
  EmailBody,
  EmailMessage,
  MailFolder,
  TestAccountConnectionInput,
  TestAccountConnectionResult,
  UpdateAccountInput,
  VuaMailApi,
} from '../shared/types'

const api: VuaMailApi = {
  getAccounts: (): Promise<EmailAccount[]> => ipcRenderer.invoke(VUA_MAIL_IPC.GET_ACCOUNTS),
  addAccount: (account): Promise<EmailAccount> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.ADD_ACCOUNT, account),
  updateAccount: (accountId: string, patch: UpdateAccountInput): Promise<EmailAccount | null> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPDATE_ACCOUNT, accountId, patch),
  testAccountConnection: (
    input: TestAccountConnectionInput,
  ): Promise<TestAccountConnectionResult> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.TEST_ACCOUNT_CONNECTION, input),
  removeAccount: (accountId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.REMOVE_ACCOUNT, accountId),
  setPrimaryAccount: (accountId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SET_PRIMARY_ACCOUNT, accountId),
  getFolders: (accountId: string): Promise<MailFolder[]> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_FOLDERS, accountId),
  getEmails: (folderId: string, category?: 'focused' | 'other'): Promise<EmailMessage[]> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_EMAILS, folderId, category),
  getEmailById: (emailId: string): Promise<EmailMessage | null> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_EMAIL_BY_ID, emailId),
  getEmailBody: (emailId: string): Promise<EmailBody | null> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_EMAIL_BODY, emailId),
  getThreadEmails: (emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_THREAD_EMAILS, emailId),
  markRead: (emailId: string, isRead: boolean): Promise<void> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MARK_READ, emailId, isRead),
  toggleStarred: (emailId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.TOGGLE_STARRED, emailId),
  deleteEmail: (emailId: string): Promise<void> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_EMAIL, emailId),
  archiveEmail: (emailId: string): Promise<void> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.ARCHIVE_EMAIL, emailId),
  moveEmail: (
    emailId: string,
    targetFolderId: string,
    targetAccountId?: string,
  ): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MOVE_EMAIL, emailId, targetFolderId, targetAccountId),
  restoreEmail: (emailId: string): Promise<{ success: boolean; restoredFolderId?: string }> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RESTORE_EMAIL, emailId),
  sendEmail: (
    draft,
  ): Promise<{ success: boolean; emailId?: string; smtpSent?: boolean; scheduled?: boolean; error?: string }> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SEND_EMAIL, draft),
  saveDraft: (draft) => ipcRenderer.invoke(VUA_MAIL_IPC.SAVE_DRAFT, draft),
  deleteDraft: (draftId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_DRAFT, draftId),
  cancelScheduledSend: (emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.CANCEL_SCHEDULED_SEND, emailId),
  snoozeEmail: (emailId: string, snoozeUntilIso: string | null) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SNOOZE_EMAIL, emailId, snoozeUntilIso),
  unsubscribeEmail: (emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UNSUBSCRIBE_EMAIL, emailId),
  getEmailSource: (emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_EMAIL_SOURCE, emailId),
  createFolder: (accountId: string, name: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.CREATE_FOLDER, accountId, name),
  renameFolder: (folderId: string, name: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RENAME_FOLDER, folderId, name),
  deleteFolder: (folderId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_FOLDER, folderId),
  markAllRead: (folderId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MARK_ALL_READ, folderId),
  emptyFolder: (folderId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.EMPTY_FOLDER, folderId),
  getMailSettings: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_MAIL_SETTINGS),
  updateMailSettings: (patch) => ipcRenderer.invoke(VUA_MAIL_IPC.UPDATE_MAIL_SETTINGS, patch),
  getSignatures: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_SIGNATURES),
  upsertSignature: (sig) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_SIGNATURE, sig),
  deleteSignature: (signatureId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_SIGNATURE, signatureId),
  getBlockedSenders: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_BLOCKED_SENDERS),
  addBlockedSender: (pattern: string) => ipcRenderer.invoke(VUA_MAIL_IPC.ADD_BLOCKED_SENDER, pattern),
  removeBlockedSender: (pattern: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.REMOVE_BLOCKED_SENDER, pattern),
  getMailRules: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_MAIL_RULES),
  upsertMailRule: (rule) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_MAIL_RULE, rule),
  deleteMailRule: (ruleId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_MAIL_RULE, ruleId),
  runMailRules: (accountId?: string) => ipcRenderer.invoke(VUA_MAIL_IPC.RUN_MAIL_RULES, accountId),
  getQuickSteps: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_QUICK_STEPS),
  upsertQuickStep: (step) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_QUICK_STEP, step),
  deleteQuickStep: (stepId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_QUICK_STEP, stepId),
  runQuickStep: (stepId: string, emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RUN_QUICK_STEP, stepId, emailId),
  getBrainProfile: (accountId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.GET_BRAIN_PROFILE, accountId),
  analyzeBrain: (accountId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.ANALYZE_BRAIN, accountId),
  upsertBrainFact: (accountId: string, fact) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_BRAIN_FACT, accountId, fact),
  deleteBrainFact: (accountId: string, factId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_BRAIN_FACT, accountId, factId),
  updateBrainIdentity: (accountId: string, patch) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPDATE_BRAIN_IDENTITY, accountId, patch),
  getCalendarEvents: (accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_CALENDAR_EVENTS, accountId),
  upsertCalendarEvent: (event) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_CALENDAR_EVENT, event),
  deleteCalendarEvent: (eventId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_CALENDAR_EVENT, eventId),
  getCalendarFeeds: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_CALENDAR_FEEDS),
  addCalendarFeed: (feed) => ipcRenderer.invoke(VUA_MAIL_IPC.ADD_CALENDAR_FEED, feed),
  removeCalendarFeed: (feedId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.REMOVE_CALENDAR_FEED, feedId),
  syncCalendarFeeds: () => ipcRenderer.invoke(VUA_MAIL_IPC.SYNC_CALENDAR_FEEDS),
  importIcsText: (icsText: string, meta) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.IMPORT_ICS_TEXT, icsText, meta),
  getTodos: (accountId?: string) => ipcRenderer.invoke(VUA_MAIL_IPC.GET_TODOS, accountId),
  upsertTodo: (todo) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_TODO, todo),
  deleteTodo: (todoId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_TODO, todoId),
  // Batch 2.1: Offline mode, IMAP Pagination, SQLite FTS5, Quota & DB Maintenance
  setWorkOffline: (offline: boolean) => ipcRenderer.invoke(VUA_MAIL_IPC.SET_WORK_OFFLINE, offline),
  loadOlderMessages: (folderId: string, limit?: number) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.LOAD_OLDER_MESSAGES, folderId, limit),
  searchFullText: (query: string, accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SEARCH_FULL_TEXT, query, accountId),
  getStorageStats: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_STORAGE_STATS),
  getAccountQuota: (accountId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_ACCOUNT_QUOTA, accountId),
  repairAndCompactDb: () => ipcRenderer.invoke(VUA_MAIL_IPC.REPAIR_COMPACT_DB),
  emptyLocalCache: (accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.EMPTY_LOCAL_CACHE, accountId),
  subscribeFolder: (folderId: string, subscribed: boolean) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SUBSCRIBE_FOLDER, folderId, subscribed),
  // Data File Location Mapping (Outlook-style Data Files)
  getDataLocation: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_DATA_LOCATION),
  pickDataLocation: () => ipcRenderer.invoke(VUA_MAIL_IPC.PICK_DATA_LOCATION),
  changeDataLocation: (targetDir: string, mode: 'migrate' | 'attach' = 'migrate') =>
    ipcRenderer.invoke(VUA_MAIL_IPC.CHANGE_DATA_LOCATION, targetDir, mode),
  resetDataLocation: (mode: 'migrate' | 'attach' = 'migrate') =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RESET_DATA_LOCATION, mode),
  openDataFolder: () => ipcRenderer.invoke(VUA_MAIL_IPC.OPEN_DATA_FOLDER),
  // Exchange → IMAP Native Migration & Zero-Touch Sanitizer
  sanitizeMailboxExchange: (accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SANITIZE_MAILBOX_EXCHANGE, accountId),
  migrateExchangeTestConn: (cfg) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MIGRATE_EXCHANGE_TEST_CONN, cfg),
  migrateExchangeListFolders: (input) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MIGRATE_EXCHANGE_LIST_FOLDERS, input),
  migrateExchangePickFiles: () =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MIGRATE_EXCHANGE_PICK_FILES),
  migrateExchangeStart: (config) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MIGRATE_EXCHANGE_START, config),
  migrateExchangeCancel: (jobId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MIGRATE_EXCHANGE_CANCEL, jobId),
  onMigrateExchangeProgress: (handler) => {
    const listener = (_event: any, progress: any) => handler(progress)
    ipcRenderer.on(VUA_MAIL_IPC.MIGRATE_EXCHANGE_PROGRESS, listener)
    return () => ipcRenderer.removeListener(VUA_MAIL_IPC.MIGRATE_EXCHANGE_PROGRESS, listener)
  },
  retrySendEmail: (emailId: string): Promise<{ sent: boolean; error?: string }> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RETRY_SEND, emailId),
  updateEmailMeta: (emailId: string, patch) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPDATE_EMAIL_META, emailId, patch),
  pickMailAttachments: () => ipcRenderer.invoke(VUA_MAIL_IPC.PICK_MAIL_ATTACHMENTS),
  openAttachment: (attachment, emailId?: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.OPEN_ATTACHMENT, attachment, emailId),
  saveAttachment: (attachment, emailId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SAVE_ATTACHMENT, attachment, emailId),
  saveAllAttachmentsZip: (emailId: string, attachments?) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SAVE_ALL_ATTACHMENTS_ZIP, emailId, attachments),
  startAttachmentDrag: (attachment, emailId?: string): void => {
    ipcRenderer.send(VUA_MAIL_IPC.START_ATTACHMENT_DRAG, attachment, emailId)
  },
  removeAttachment: (emailId: string, attachmentId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.REMOVE_ATTACHMENT, emailId, attachmentId),
  toggleFolderFavorite: (folderId: string, isFavorite: boolean) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.TOGGLE_FOLDER_FAVORITE, folderId, isFavorite),
  respondMeetingInvite: (req) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.RESPOND_MEETING_INVITE, req),
  sendReadReceipt: (emailId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SEND_READ_RECEIPT, emailId),
  // Batch 2.3
  sendMeetingAction: (req: any) => ipcRenderer.invoke(VUA_MAIL_IPC.SEND_MEETING_ACTION, req),
  snoozeOrDismissReminder: (req: any) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SNOOZE_DISMISS_REMINDER, req),
  getContactGroups: (accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_CONTACT_GROUPS, accountId),
  upsertContactGroup: (group: any) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_CONTACT_GROUP, group),
  deleteContactGroup: (groupId: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_CONTACT_GROUP, groupId),
  importContactsFile: (format?: 'vcf' | 'csv', content?: string, accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.IMPORT_CONTACTS_FILE, format, content, accountId),
  exportContactsFile: (format: 'vcf' | 'csv', accountId?: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.EXPORT_CONTACTS_FILE, format, accountId),
  mergeDuplicateContacts: (keepId: string, mergeIds: string[]) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MERGE_DUPLICATE_CONTACTS, keepId, mergeIds),
  getContactHistory: (email: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.GET_CONTACT_HISTORY, email),
  importMailboxArchive: (req: any) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.IMPORT_MAILBOX_ARCHIVE, req),
  exportFolderMbox: (folderIdOrAccountId: string, scope?: 'inbox' | 'sent' | 'all') =>
    ipcRenderer.invoke(VUA_MAIL_IPC.EXPORT_FOLDER_MBOX, folderIdOrAccountId, scope),
  updateUnreadBadge: (unreadCount?: number) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.UPDATE_UNREAD_BADGE, unreadCount),
  onMailtoReceived: (handler: (payload: any) => void) => {
    const listener = (_event: any, payload: any) => handler(payload)
    ipcRenderer.on(VUA_MAIL_IPC.MAILTO_RECEIVED, listener)
    return () => ipcRenderer.removeListener(VUA_MAIL_IPC.MAILTO_RECEIVED, listener)
  },
  onExternalFileOpened: (handler: (payload: any) => void) => {
    const listener = (_event: any, payload: any) => handler(payload)
    ipcRenderer.on(VUA_MAIL_IPC.EXTERNAL_FILE_OPENED, listener)
    return () => ipcRenderer.removeListener(VUA_MAIL_IPC.EXTERNAL_FILE_OPENED, listener)
  },
  syncNow: (): Promise<any> => ipcRenderer.invoke(VUA_MAIL_IPC.SYNC_NOW),
  getSyncStatus: (): Promise<any> => ipcRenderer.invoke(VUA_MAIL_IPC.GET_SYNC_STATUS),
  onSyncProgress: (handler) => {
    const listener = (_event: any, progress: any) => handler(progress)
    ipcRenderer.on(VUA_MAIL_IPC.SYNC_PROGRESS, listener)
    return () => ipcRenderer.removeListener(VUA_MAIL_IPC.SYNC_PROGRESS, listener)
  },
  onSyncCompleted: (handler) => {
    const listener = (_event: any, status: any) => handler(status)
    ipcRenderer.on(VUA_MAIL_IPC.SYNC_COMPLETED, listener)
    return () => ipcRenderer.removeListener(VUA_MAIL_IPC.SYNC_COMPLETED, listener)
  },
  startOAuthFlow: (provider, emailHint): Promise<any> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.START_OAUTH_FLOW, provider, emailHint),
  reopenOAuthBrowser: (): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.REOPEN_OAUTH_BROWSER),
  cancelOAuthFlow: (): Promise<boolean> => ipcRenderer.invoke(VUA_MAIL_IPC.CANCEL_OAUTH_FLOW),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke(VUA_MAIL_IPC.GET_APP_VERSION),
  openEmailPopup: (emailId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.OPEN_EMAIL_POPUP, emailId),
  printEmail: (emailId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.PRINT_EMAIL, emailId),
  saveEmailEml: (emailId: string): Promise<boolean> =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SAVE_EMAIL_EML, emailId),
  getContacts: (accountId?: string) => ipcRenderer.invoke(VUA_MAIL_IPC.GET_CONTACTS, accountId),
  syncContacts: (accountId?: string) => ipcRenderer.invoke(VUA_MAIL_IPC.SYNC_CONTACTS, accountId),
  upsertContact: (contact) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_CONTACT, contact),
  deleteContact: (contactId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_CONTACT, contactId),
  // Batch 2.4
  verifySmime: (emailId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.VERIFY_SMIME, emailId),
  getSmartFolders: () => ipcRenderer.invoke(VUA_MAIL_IPC.GET_SMART_FOLDERS),
  upsertSmartFolder: (folder) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_SMART_FOLDER, folder),
  deleteSmartFolder: (id: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_SMART_FOLDER, id),
  muteThread: (emailId: string, muted: boolean) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.MUTE_THREAD, emailId, muted),
  cleanUpThread: (emailId: string) => ipcRenderer.invoke(VUA_MAIL_IPC.CLEAN_UP_THREAD, emailId),
  sweepSender: (senderEmail, mode, targetFolderId) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SWEEP_SENDER, senderEmail, mode, targetFolderId),
  getNotes: (accountId?: string) => ipcRenderer.invoke(VUA_MAIL_IPC.GET_NOTES, accountId),
  upsertNote: (note) => ipcRenderer.invoke(VUA_MAIL_IPC.UPSERT_NOTE, note),
  deleteNote: (id: string) => ipcRenderer.invoke(VUA_MAIL_IPC.DELETE_NOTE, id),
  syncCalDav: (config) => ipcRenderer.invoke(VUA_MAIL_IPC.SYNC_CALDAV, config),
  syncCardDav: (config) => ipcRenderer.invoke(VUA_MAIL_IPC.SYNC_CARDDAV, config),
  searchOrgDirectory: (query: string, config?: any) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.SEARCH_ORG_DIRECTORY, query, config),
  autodiscoverAccount: (email: string) =>
    ipcRenderer.invoke(VUA_MAIL_IPC.AUTODISCOVER_ACCOUNT, email),
  getAiSettings: () => ipcRenderer.invoke('ai:get-settings'),
  setAiSettings: (settings) => ipcRenderer.invoke('ai:set-settings', settings),
  onAiSettingsChanged: (handler) => {
    const listener = () => handler()
    ipcRenderer.on('ai:settings-changed', listener)
    return () => ipcRenderer.removeListener('ai:settings-changed', listener)
  },
  openAiModelSettings: () => ipcRenderer.invoke('ai:open-model-settings'),
  openSkillsSettings: () => ipcRenderer.invoke('ai:open-skills-settings'),
  skillsList: () => ipcRenderer.invoke('ai:skills-list'),
  skillText: (name: string) => ipcRenderer.invoke('ai:skill-text', name),
  gskStatus: () => ipcRenderer.invoke('ai:gsk-status'),
  aiChat: (request) => ipcRenderer.invoke('ai:chat', request),
  aiStream: (request: any): Promise<void> => ipcRenderer.invoke('ai:stream', request),
  aiStreamCancel: (requestId: string): Promise<void> =>
    ipcRenderer.invoke('ai:stream-cancel', requestId),
  openSourcePath: (path: string) => ipcRenderer.invoke('home:open-path', path),
  pickAttachments: () => ipcRenderer.invoke('files:pick'),
  addAttachmentPaths: (paths: string[]) => ipcRenderer.invoke('files:add', paths),
  addPastedImage: (data: ArrayBuffer, ext: string) =>
    ipcRenderer.invoke('files:add-pasted-image', data, ext),
  readAttachment: (path: string, offset: number, maxChars: number) =>
    ipcRenderer.invoke('files:read', path, offset, maxChars),
  readAttachmentImage: (path: string) => ipcRenderer.invoke('files:read-image', path),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  onAiStream: (handler: (chunk: any) => void) => {
    const listener = (_event: any, chunk: any) => handler(chunk)
    ipcRenderer.on('ai:stream-chunk', listener)
    return () => ipcRenderer.removeListener('ai:stream-chunk', listener)
  },
  getLanguage: () => ipcRenderer.invoke('app:get-language'),
  onLanguageChanged: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, lang: any) => handler(lang)
    ipcRenderer.on('app:language-changed', listener)
    return () => ipcRenderer.removeListener('app:language-changed', listener)
  },
  getAiPanelPrefs: () => ipcRenderer.invoke('app:get-ai-panel-prefs'),
  setAiPanelPrefs: (patch) => ipcRenderer.invoke('app:set-ai-panel-prefs', patch),
  onAiPanelPrefsChanged: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, prefs: any) => handler(prefs)
    ipcRenderer.on('app:ai-panel-prefs-changed', listener)
    return () => ipcRenderer.removeListener('app:ai-panel-prefs-changed', listener)
  },
  getTheme: () => ipcRenderer.invoke('app:get-theme'),
  onThemeChanged: (handler) => {
    const listener = (_event: unknown, theme: unknown) => {
      if (theme === 'light' || theme === 'dark' || theme === 'system') {
        handler(theme)
      }
    }
    ipcRenderer.on('app:theme-changed', listener)
    return () => ipcRenderer.removeListener('app:theme-changed', listener)
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('vuaMail', api)
  } catch (error) {
    console.error('Failed to expose vuaMail via contextBridge', error)
  }
} else {
  window.vuaMail = api
}
