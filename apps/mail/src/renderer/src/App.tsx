import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aiPanelInitiallyOpen, rememberAiPanelOpen, useAiSidebarEnabled } from '@genoffice/ui'
import { AppRail, AppRailTab } from './components/sidebar/AppRail'
import { FolderTree } from './components/sidebar/FolderTree'
import { MailRibbon } from './components/ribbon/MailRibbon'
import { GensparkMark } from './components/ribbon/GensparkMark'
import { MailList } from './components/list/MailList'
import { ReadingPane } from './components/detail/ReadingPane'
import { PopoutEmailWindow } from './components/detail/PopoutEmailWindow'
import { ComposeModal } from './components/compose/ComposeModal'
import { PeopleView } from './components/people/PeopleView'
import { CalendarView } from './components/calendar/CalendarView'
import { TodoView } from './components/todo/TodoView'
import { NotesView } from './components/notes/NotesView'
import { BrainView } from './components/brain/BrainView'
import { ProfileView, type ProfileTab } from './components/profile/ProfileView'
import { ImportExportModal } from './components/wizard/ImportExportModal'
import { RulesModal } from './components/rules/RulesModal'
import { AiPanel } from './components/ai/AiPanel'
import { SettingsModal, type SettingsSection } from './components/settings/SettingsModal'
import {
  SyncStatusModal,
  type SyncAccountTask,
  type SyncLogEntry,
} from './components/sync/SyncStatusModal'
import type { MailFilterRule } from '@genoffice/mail-engine'
import type {
  CalendarEvent,
  ContactInfo,
  EmailAccount,
  EmailAttachment,
  EmailBody,
  EmailFlagStatus,
  EmailMessage,
  EmailMetaPatch,
  EmailPriority,
  MailAppSettings,
  MailFolder,
  MailNote,
  MailSignature,
  MeetingInviteSummary,
  MeetingRsvpAction,
  QuickStep,
  ReadingPanePosition,
  SmartSearchFolder,
  SyncProgressEvent,
  SyncStatus,
  ThreadEmailItem,
  TodoItem,
} from '../../shared/types'
import { STANDARD_FOLDER_LABELS } from '../../shared/types'
import {
  buildReplyOrForwardDraft,
  extractFreeSearchTerms,
  searchAnything,
  sortEmailsPinnedFirst,
} from './utils/mail-search-thread'
import type { SmartSearchScope } from './components/ribbon/SmartSearchBar'
import { getDueCalendarReminders } from '../../shared/mail-batch23-utils'
import {
  filterAccountsByFocusProfile,
  matchesSmartFolderCriteria,
} from '../../shared/mail-batch24-utils'
import './styles/mail-theme.css'

const DEFAULT_APP_SETTINGS: MailAppSettings = {
  focusedInboxEnabled: true,
  notificationsEnabled: true,
  notificationSound: true,
  autoMarkReadSeconds: 3,
  undoSendSeconds: 10,
  aiAutoSummarize: true,
  aiSmartReplyEnabled: true,
  attachReminderEnabled: true,
  blockExternalImages: true,
  trustedExternalImageSenders: [],
  signatureDefaults: {},
  spamFilterLevel: 'standard',
  defaultComposeFont: 'Segoe UI',
  defaultFontSize: '14px',
  readingPanePosition: 'right',
}

interface PendingUndoDraft {
  draft: {
    draftId?: string
    accountId?: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
    scheduledSendAtIso?: string
    mentions?: string[]
    sourceEmailId?: string
    sourceAction?: 'reply' | 'forward'
  }
  remainingSec: number
}

export const App: React.FC = () => {
  const [activeRailTab, setActiveRailTab] = useState<AppRailTab>('mail')
  const [accounts, setAccounts] = useState<EmailAccount[]>([])
  const [activeAccountId, setActiveAccountId] = useState<string>('acc_primary')
  const [folders, setFolders] = useState<MailFolder[]>([])
  const [activeFolderId, setActiveFolderId] = useState<string>('f_inbox')
  const [categoryTab, setCategoryTab] = useState<string>('all')
  const [emails, setEmails] = useState<EmailMessage[]>([])
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null)
  const [popoutEmailId, setPopoutEmailId] = useState<string | null>(null)
  const [activeBody, setActiveBody] = useState<EmailBody | null>(null)
  const [isLoadingBody, setIsLoadingBody] = useState(false)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [isComposeOpen, setIsComposeOpen] = useState(false)
  const [isImportExportOpen, setIsImportExportOpen] = useState(false)
  const [importExportTab, setImportExportTab] = useState<'exchange' | 'eml' | 'pst'>('exchange')
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)
  const [profileInitialTab, setProfileInitialTab] = useState<ProfileTab>('accounts')
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false)
  const [isRulesOpen, setIsRulesOpen] = useState(false)
  const [aiCollapsed, setAiCollapsed] = useState(() => !aiPanelInitiallyOpen('mail-ai-panel-open'))
  const [foldersCollapsed, setFoldersCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('vua_mail_folders_collapsed') === '1'
    } catch {
      return false
    }
  })
  const toggleFoldersCollapsed = useCallback(() => {
    setFoldersCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('vua_mail_folders_collapsed', next ? '1' : '0')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])
  const setAiOpen = useCallback((open: boolean) => {
    setAiCollapsed(!open)
    rememberAiPanelOpen('mail-ai-panel-open', open)
  }, [])
  const aiSidebarEnabled = useAiSidebarEnabled(setAiOpen)
  const [aiPreset, setAiPreset] = useState<{ text: string; nonce: number } | null>(null)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSection>('grid')
  const [mailSettings, setMailSettings] = useState<MailAppSettings>(DEFAULT_APP_SETTINGS)
  const [signatures, setSignatures] = useState<MailSignature[]>([])
  const [quickSteps, setQuickSteps] = useState<QuickStep[]>([])
  const [conversationPool, setConversationPool] = useState<EmailMessage[]>([])
  const [threadMessages, setThreadMessages] = useState<ThreadEmailItem[]>([])
  const [todoRefreshTick, setTodoRefreshTick] = useState(0)
  const [calendarRefreshTick, setCalendarRefreshTick] = useState(0)
  const [notesRefreshTick, setNotesRefreshTick] = useState(0)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([])
  const [smartFolders, setSmartFolders] = useState<SmartSearchFolder[]>([])
  const [activeSmartFolderId, setActiveSmartFolderId] = useState<string | null>(null)
  const [batchProgress, setBatchProgress] = useState<{
    label: string
    done: number
    total: number
  } | null>(null)
  const [batchMoveIds, setBatchMoveIds] = useState<string[] | null>(null)
  const [pendingUndoSend, setPendingUndoSend] = useState<PendingUndoDraft | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const [rules, setRules] = useState<MailFilterRule[]>([
    {
      id: 'r_vip',
      name: 'Thư quan trọng từ Sếp & Ban Giám Đốc',
      enabled: true,
      matchAllConditions: false,
      conditions: [
        { field: 'from', operator: 'contains', value: '360.org.vn' },
        { field: 'subject', operator: 'contains', value: 'Khẩn' },
      ],
      actions: [{ type: 'markAsStarred' }],
    },
  ])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchScope, setSearchScope] = useState<SmartSearchScope>('all')
  const [ftsMatchedIds, setFtsMatchedIds] = useState<Set<string> | null>(null)
  const [ftsMatchedEmails, setFtsMatchedEmails] = useState<EmailMessage[]>([])
  const [isSearchingFts, setIsSearchingFts] = useState(false)
  const [searchContacts, setSearchContacts] = useState<ContactInfo[]>([])
  const [searchTodos, setSearchTodos] = useState<TodoItem[]>([])
  const [searchNotes, setSearchNotes] = useState<MailNote[]>([])
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [hasMoreOlderByFolder, setHasMoreOlderByFolder] = useState<Record<string, boolean>>({})
  const [composeInitial, setComposeInitial] = useState<{
    draftId?: string
    accountId?: string
    to?: string
    cc?: string
    bcc?: string
    subject?: string
    body?: string
    bodyHtml?: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
    sourceEmailId?: string
    sourceAction?: 'reply' | 'forward'
  }>({})
  const [isSyncing, setIsSyncing] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [workOffline, setWorkOffline] = useState(false)
  const [syncStatusState, setSyncStatusState] = useState<SyncStatus | null>(null)
  const [dueReminders, setDueReminders] = useState<CalendarEvent[]>([])
  const [osFileToast, setOsFileToast] = useState<string | null>(null)
  const [syncProgress, setSyncProgress] = useState<SyncProgressEvent | null>(null)
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([])
  const [accountTaskStates, setAccountTaskStates] = useState<
    Record<string, { state: SyncAccountTask['state']; detail: string; updatedAtIso?: string }>
  >({})
  const [autoCloseSyncModal, setAutoCloseSyncModal] = useState(() => {
    try {
      return window.localStorage.getItem('vua_mail_sync_modal_autoclose') === '1'
    } catch {
      return false
    }
  })
  const autoCloseSyncRef = useRef(autoCloseSyncModal)
  autoCloseSyncRef.current = autoCloseSyncModal
  const [lastSyncTimeIso, setLastSyncTimeIso] = useState<string | null>(null)
  const [lastSentAtIso, setLastSentAtIso] = useState<string | null>(null)
  const [pendingOpsCount, setPendingOpsCount] = useState(0)
  const [syncErrorText, setSyncErrorText] = useState<string | null>(null)
  const [syncNotice, setSyncNotice] = useState<{ type: 'error' | 'info'; message: string } | null>(
    null,
  )
  const viewStateRef = useRef({ activeFolderId, categoryTab })
  viewStateRef.current = { activeFolderId, categoryTab }

  // Load initial accounts & all folders
  useEffect(() => {
    async function loadInitial() {
      if (!window.vuaMail) return
      const api = window.vuaMail
      const accList = await api.getAccounts()
      setAccounts(accList)
      if (accList.length > 0) {
        const primary = accList[0]
        setActiveAccountId('all_accounts')

        // Fetch folders for all individual accounts and the unified all_accounts
        const allFolderPromises = [
          api.getFolders('all_accounts'),
          ...accList.map((acc) => api.getFolders(acc.id)),
        ]
        const folderResults = await Promise.all(allFolderPromises)
        const combinedFolders = folderResults.flat()
        setFolders(combinedFolders)

        const defaultFolder =
          combinedFolders.find((f) => f.accountId === 'all_accounts' && f.kind === 'inbox') ||
          combinedFolders.find((f) => f.accountId === primary.id && f.kind === 'inbox') ||
          combinedFolders[0]
        if (defaultFolder) {
          setActiveFolderId(defaultFolder.id)
        }
      }

      // Nạp cài đặt ứng dụng, chữ ký và Quick Steps từ local store
      try {
        const [loadedSettings, loadedSigs, loadedSteps] = await Promise.all([
          api.getMailSettings?.() ?? Promise.resolve(DEFAULT_APP_SETTINGS),
          api.getSignatures?.() ?? Promise.resolve([]),
          api.getQuickSteps?.() ?? Promise.resolve([]),
        ])
        if (loadedSettings) {
          setMailSettings({ ...DEFAULT_APP_SETTINGS, ...loadedSettings })
          if (typeof loadedSettings.workOffline === 'boolean') {
            setWorkOffline(loadedSettings.workOffline)
          }
        }
        if (Array.isArray(loadedSigs)) setSignatures(loadedSigs)
        if (Array.isArray(loadedSteps)) setQuickSteps(loadedSteps)
        const loadedEvents = await api.getCalendarEvents?.('all_accounts').catch(() => [])
        if (Array.isArray(loadedEvents)) setCalendarEvents(loadedEvents)
      } catch {
        // Bỏ qua lỗi khởi tạo phụ
      }
    }
    loadInitial()
  }, [])

  useEffect(() => {
    if (!window.vuaMail?.getCalendarEvents) return
    window.vuaMail
      .getCalendarEvents('all_accounts')
      .then((evts) => {
        if (Array.isArray(evts)) setCalendarEvents(evts)
      })
      .catch(() => {})
  }, [calendarRefreshTick])

  const appendSyncLog = useCallback((entry: Omit<SyncLogEntry, 'id' | 'timeIso'>) => {
    const nowIso = new Date().toISOString()
    setSyncLogs((prev) => [
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timeIso: nowIso,
        ...entry,
      },
      ...prev.slice(0, 79),
    ])
  }, [])

  // Khởi tạo trạng thái đồng bộ & lắng nghe tiến trình Gửi/Nhận trực tiếp (Outlook-style statusbar + popup)
  useEffect(() => {
    const api = window.vuaMail
    if (!api) return
    api
      .getSyncStatus?.()
      .then((status) => {
        if (!status) return
        setSyncStatusState(status)
        setIsSyncing(Boolean(status.isSyncing))
        setLastSyncTimeIso(status.lastSyncTimeIso || null)
        setPendingOpsCount(Number(status.pendingOpsCount || 0))
        setSyncErrorText(status.error || null)
        if (typeof status.workOffline === 'boolean') {
          setWorkOffline(status.workOffline)
        }
      })
      .catch(() => {})

    const offProgress = api.onSyncProgress?.((progress) => {
      const nowIso = new Date().toISOString()
      setSyncProgress(progress)
      if (typeof progress.pendingOpsCount === 'number') {
        setPendingOpsCount(progress.pendingOpsCount)
      }
      appendSyncLog({
        phase: progress.phase,
        accountEmail: progress.accountEmail,
        message: progress.message,
      })
      if (progress.accountEmail) {
        const mappedState: SyncAccountTask['state'] =
          progress.accountState ||
          (progress.phase === 'error'
            ? 'error'
            : progress.phase === 'completed'
              ? 'completed'
              : progress.phase === 'sending' || progress.phase === 'receiving'
                ? 'running'
                : 'idle')
        setAccountTaskStates((prev) => ({
          ...prev,
          [progress.accountEmail!]: {
            state: mappedState,
            detail: progress.message,
            updatedAtIso: nowIso,
          },
        }))
      }
      if (progress.phase === 'sending') {
        setIsSending(true)
        setSyncErrorText(null)
      } else if (progress.phase === 'receiving') {
        setIsSyncing(true)
        setSyncErrorText(null)
      } else if (progress.phase === 'completed') {
        setIsSending(false)
        setIsSyncing(false)
        setSyncErrorText(null)
      } else if (progress.phase === 'error') {
        setIsSending(false)
        setIsSyncing(false)
        setSyncErrorText(progress.message)
      }
    })

    const offCompleted = api.onSyncCompleted?.(async (status) => {
      setSyncStatusState(status)
      setIsSyncing(false)
      setIsSending(false)
      setLastSyncTimeIso(status?.lastSyncTimeIso || new Date().toISOString())
      setPendingOpsCount(Number(status?.pendingOpsCount || 0))
      setSyncErrorText(status?.error || null)
      if (typeof status?.workOffline === 'boolean') {
        setWorkOffline(status.workOffline)
      }
      appendSyncLog({
        phase: status?.error ? 'error' : 'completed',
        message: status?.error
          ? `Đồng bộ hoàn tất có lỗi: ${status.error}`
          : status?.syncedCount > 0
            ? `Hoàn tất đồng bộ • Đã tải ${status.syncedCount} thư mới`
            : 'Tất cả thư mục đã cập nhật',
      })
      if (!status?.error && autoCloseSyncRef.current) {
        setIsSyncModalOpen(false)
      }
      const accList = await api.getAccounts()
      setAccounts(accList)
      const folderResults = await Promise.all([
        api.getFolders('all_accounts'),
        ...accList.map((acc) => api.getFolders(acc.id)),
      ])
      setFolders(folderResults.flat())
      const { activeFolderId: folderId, categoryTab: cat } = viewStateRef.current
      if (folderId) {
        const categoryFilter = cat === 'primary' ? 'focused' : cat === 'all' ? undefined : 'other'
        const list = await api.getEmails(folderId, categoryFilter)
        setEmails(list)
      }
      if (status?.error) {
        setSyncNotice({ type: 'error', message: `Đồng bộ thất bại: ${status.error}` })
      } else if (status?.syncedCount > 0) {
        setSyncNotice(null)
      }
    })

    return () => {
      offProgress?.()
      offCompleted?.()
    }
  }, [appendSyncLog])

  // Switch account handler
  const handleSelectAccount = (accountId: string) => {
    setActiveAccountId(accountId)
    const accFolder =
      folders.find((f) => f.accountId === accountId && f.kind === 'inbox') ||
      folders.find((f) => f.accountId === accountId)
    if (accFolder) {
      setActiveFolderId(accFolder.id)
    }
  }

  // Switch folder handler
  const handleSelectFolder = (folderId: string, accountId: string) => {
    setActiveSmartFolderId(null)
    setActiveAccountId(accountId)
    setActiveFolderId(folderId)
  }

  // Load emails when folder or category changes (+ tải thêm thư Sent để gom luồng hội thoại xuyên thư mục)
  useEffect(() => {
    let cancelled = false
    async function loadEmails() {
      if (!window.vuaMail || !activeFolderId) return
      const list = await window.vuaMail.getEmails(
        activeFolderId,
        categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other',
      )
      if (cancelled) return
      setEmails(list)
      if (list.length > 0) {
        setSelectedEmailId((prev) => (prev && list.some((e) => e.id === prev) ? prev : list[0].id))
      } else {
        setSelectedEmailId(null)
        setActiveBody(null)
      }

      // Nạp thêm thư Đã gửi (Sent) cùng ngữ cảnh tài khoản để MailList gom luồng hội thoại Inbox + Sent
      const curFolder = folders.find((f) => f.id === activeFolderId)
      const sentFolder = curFolder
        ? folders.find((f) => f.accountId === curFolder.accountId && f.kind === 'sent')
        : folders.find((f) => f.accountId === 'all_accounts' && f.kind === 'sent')
      if (sentFolder && sentFolder.id !== activeFolderId) {
        try {
          const sentList = await window.vuaMail.getEmails(sentFolder.id)
          if (!cancelled) setConversationPool(sentList)
        } catch {
          if (!cancelled) setConversationPool([])
        }
      } else {
        setConversationPool([])
      }
    }
    void loadEmails()
    return () => {
      cancelled = true
    }
  }, [activeFolderId, categoryTab, folders])

  // Load email body + toàn bộ chuỗi hội thoại xuyên thư mục (Inbox + Sent) khi chọn email
  useEffect(() => {
    let cancelled = false
    async function loadBodyAndThread() {
      if (!window.vuaMail || !selectedEmailId) {
        setActiveBody(null)
        setThreadMessages([])
        setAiSummary(null)
        return
      }
      setIsLoadingBody(true)
      setAiSummary(null)
      const [body, thread] = await Promise.all([
        window.vuaMail.getEmailBody(selectedEmailId),
        window.vuaMail.getThreadEmails?.(selectedEmailId).catch(() => []) ?? Promise.resolve([]),
      ])
      if (cancelled) return
      setActiveBody(body)
      setThreadMessages(Array.isArray(thread) ? thread : [])
      setIsLoadingBody(false)
    }
    void loadBodyAndThread()
    return () => {
      cancelled = true
    }
  }, [selectedEmailId])

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ||
    accounts.find((a) => a.isDefault) ||
    accounts.find((a) => Boolean(a.imapHost || a.smtpHost)) ||
    accounts[0] ||
    null
  const selectedEmail =
    emails.find((e) => e.id === selectedEmailId) ||
    conversationPool.find((e) => e.id === selectedEmailId) ||
    ftsMatchedEmails.find((e) => e.id === selectedEmailId) ||
    null
  const folderKindById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const f of folders) map[f.id] = f.kind
    return map
  }, [folders])
  const folderNameById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const f of folders) {
      map[f.id] = STANDARD_FOLDER_LABELS[f.kind] ?? f.name
    }
    return map
  }, [folders])
  const targetAccountForSelected = selectedEmail
    ? accounts.find((a) => a.id === selectedEmail.accountId)
    : null
  const activeFolder = folders.find((f) => f.id === activeFolderId)
  const isTrashFolder = activeFolder?.kind === 'trash'

  // Global Outlook Keyboard Shortcuts (F9: Sync, Delete: Delete, Ctrl+N: New, Ctrl+R: Reply, Ctrl+P: Print)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip if focus is inside an input, textarea or contenteditable element
      const target = e.target as HTMLElement
      const isInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
      if (isInput && e.key !== 'F9') return

      const isMac = navigator.platform.toUpperCase().includes('MAC')
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey

      if (e.key === 'F9') {
        e.preventDefault()
        handleSyncNow()
      } else if (cmdOrCtrl && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault()
        handleOpenComposeNew()
      } else if (cmdOrCtrl && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault()
        if (selectedEmailId) handleReplySelected()
      } else if (cmdOrCtrl && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault()
        if (selectedEmailId) handlePrintEmail(selectedEmailId)
      } else if (e.key === 'Delete' || (isMac && cmdOrCtrl && e.key === 'Backspace')) {
        if (selectedEmailId && !isTrashFolder) {
          e.preventDefault()
          handleDelete()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedEmailId, isTrashFolder, accounts, activeAccountId, activeFolderId, emails])

  // Lazy-load thực thể (Danh bạ, Công việc, Ghi chú, Lịch) cho Smart Search — Search Anything
  const refreshSmartSearchEntities = useCallback(() => {
    const scopeAccount = activeAccountId !== 'all_accounts' ? activeAccountId : undefined
    window.vuaMail
      ?.getContacts?.(scopeAccount)
      .then((list) => {
        if (Array.isArray(list)) setSearchContacts(list)
      })
      .catch(() => {})
    window.vuaMail
      ?.getTodos?.(scopeAccount)
      .then((list) => {
        if (Array.isArray(list)) setSearchTodos(list)
      })
      .catch(() => {})
    window.vuaMail
      ?.getNotes?.(scopeAccount)
      .then((list) => {
        if (Array.isArray(list)) setSearchNotes(list)
      })
      .catch(() => {})
    window.vuaMail
      ?.getCalendarEvents?.(scopeAccount)
      .then((list) => {
        if (Array.isArray(list)) setCalendarEvents(list)
      })
      .catch(() => {})
  }, [activeAccountId])

  // SQLite FTS5 toàn văn xuyên suốt mọi thư mục (kết hợp được cả khi có toán tử from:/is:/has:...)
  useEffect(() => {
    const freeQuery = extractFreeSearchTerms(searchQuery).join(' ').trim()
    if (freeQuery.length < 2) {
      setFtsMatchedIds(null)
      setFtsMatchedEmails([])
      setIsSearchingFts(false)
      return
    }
    let cancelled = false
    setIsSearchingFts(true)
    const timer = window.setTimeout(async () => {
      if (!window.vuaMail?.searchFullText) {
        if (!cancelled) setIsSearchingFts(false)
        return
      }
      try {
        const hits = await window.vuaMail.searchFullText(
          freeQuery,
          activeAccountId !== 'all_accounts' ? activeAccountId : undefined,
        )
        if (!cancelled && Array.isArray(hits)) {
          setFtsMatchedEmails(hits)
          setFtsMatchedIds(new Set(hits.map((m) => m.id)))
        }
      } catch {
        if (!cancelled) {
          setFtsMatchedIds(null)
          setFtsMatchedEmails([])
        }
      } finally {
        if (!cancelled) setIsSearchingFts(false)
      }
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [searchQuery, activeAccountId])

  // Tự nạp thực thể đa module khi người dùng bắt đầu gõ vào Smart Search
  useEffect(() => {
    if (searchQuery.trim().length === 1) {
      refreshSmartSearchEntities()
    }
  }, [searchQuery, refreshSmartSearchEntities])

  // Tải Smart Folders (D3) khi khởi động
  useEffect(() => {
    window.vuaMail?.getSmartFolders?.().then((list) => {
      if (Array.isArray(list)) setSmartFolders(list)
    }).catch(() => {})
  }, [])

  const activeFocusProfile = useMemo(
    () =>
      (mailSettings.focusProfiles || []).find(
        (fp) => fp.id === mailSettings.activeFocusProfileId,
      ) || null,
    [mailSettings.focusProfiles, mailSettings.activeFocusProfileId],
  )

  const focusFiltered = useMemo(
    () => filterAccountsByFocusProfile(accounts, folders, activeFocusProfile),
    [accounts, folders, activeFocusProfile],
  )
  const visibleAccounts = focusFiltered.accounts
  const visibleFolders = focusFiltered.folders

  const activeSmartFolder = useMemo(
    () => smartFolders.find((sf) => sf.id === activeSmartFolderId) || null,
    [smartFolders, activeSmartFolderId],
  )

  // Tập thư tìm kiếm theo phạm vi: Toàn bộ thư mục (mặc định khi search) hoặc riêng thư mục đang mở
  const searchableEmailPool = useMemo(() => {
    if (searchScope === 'folder') return emails
    const byId = new Map<string, EmailMessage>()
    for (const e of emails) byId.set(e.id, e)
    for (const e of conversationPool) {
      if (!byId.has(e.id)) byId.set(e.id, e)
    }
    for (const e of ftsMatchedEmails) {
      if (!byId.has(e.id)) byId.set(e.id, e)
    }
    return Array.from(byId.values())
  }, [searchScope, emails, conversationPool, ftsMatchedEmails])

  const smartSearchResults = useMemo(
    () =>
      searchAnything({
        query: searchQuery,
        emails: searchableEmailPool,
        ftsMatchedIds,
        folderNameById,
        contacts: searchContacts,
        events: calendarEvents,
        todos: searchTodos,
        notes: searchNotes,
        folders: visibleFolders,
      }),
    [
      searchQuery,
      searchableEmailPool,
      ftsMatchedIds,
      folderNameById,
      searchContacts,
      calendarEvents,
      searchTodos,
      searchNotes,
      visibleFolders,
    ],
  )

  const recentSearchSenders = useMemo(() => {
    const seen = new Set<string>()
    const list: Array<{ name: string; email: string }> = []
    for (const e of emails) {
      const addr = (e.senderEmail || '').trim().toLowerCase()
      if (!addr || seen.has(addr)) continue
      seen.add(addr)
      list.push({ name: e.senderName || addr, email: addr })
      if (list.length >= 6) break
    }
    return list
  }, [emails])

  const filteredEmails = useMemo(() => {
    if (!searchQuery.trim()) {
      return sortEmailsPinnedFirst(
        emails.filter((e) => {
          if (activeSmartFolder && !matchesSmartFolderCriteria(e, activeSmartFolder)) {
            return false
          }
          return true
        }),
      )
    }
    return smartSearchResults.emails.filter((e) => {
      if (activeSmartFolder && !matchesSmartFolderCriteria(e, activeSmartFolder)) {
        return false
      }
      return true
    })
  }, [searchQuery, emails, activeSmartFolder, smartSearchResults.emails])

  const handleSmartSelectEmail = (email: EmailMessage) => {
    setActiveRailTab('mail')
    handleSelectEmail(email.id)
  }

  const handleSmartSelectContact = (
    contact: ContactInfo,
    action: 'view' | 'filter' | 'compose',
  ) => {
    if (action === 'compose') {
      setActiveRailTab('mail')
      setComposeInitial({
        accountId: activeAccount?.id,
        to: contact.email,
      })
      setIsComposeOpen(true)
      return
    }
    if (action === 'filter') {
      setActiveRailTab('mail')
      setSearchQuery(`from:${contact.email}`)
      return
    }
    setActiveRailTab('people')
  }

  const handleSmartRunAction = (actionId: string) => {
    switch (actionId) {
      case 'compose':
        handleOpenComposeNew()
        break
      case 'sync':
        void handleSyncNow()
        break
      case 'new_meeting':
        void handleCreateCalendarFromEmail()
        break
      case 'open_people':
        setActiveRailTab('people')
        break
      case 'open_calendar':
        setActiveRailTab('calendar')
        break
      case 'open_todo':
        setActiveRailTab('todo')
        break
      case 'open_notes':
        setActiveRailTab('notes')
        break
      case 'open_ai':
        toggleAiCollapsed()
        break
      case 'open_settings':
        handleOpenSettingsSection('general')
        break
      case 'toggle_offline':
        void handleToggleWorkOffline()
        break
      default:
        break
    }
  }

  // D3: CRUD Smart Folders
  const handleSelectSmartFolder = (sf: SmartSearchFolder) => {
    setActiveSmartFolderId(sf.id)
    setSearchQuery(sf.queryText || '')
  }
  const handleUpsertSmartFolder = async (sf: SmartSearchFolder) => {
    if (window.vuaMail?.upsertSmartFolder) {
      const next = await window.vuaMail.upsertSmartFolder(sf)
      if (Array.isArray(next)) setSmartFolders(next)
    } else {
      setSmartFolders((prev) => [...prev.filter((x) => x.id !== sf.id), sf])
    }
  }
  const handleDeleteSmartFolder = async (id: string) => {
    if (window.vuaMail?.deleteSmartFolder) {
      const next = await window.vuaMail.deleteSmartFolder(id)
      if (Array.isArray(next)) setSmartFolders(next)
    } else {
      setSmartFolders((prev) => prev.filter((x) => x.id !== id))
    }
    if (activeSmartFolderId === id) setActiveSmartFolderId(null)
  }

  // D4: Mute Conversation / Clean Up Conversation / Sweep Sender
  const handleMuteThread = async (threadId: string, muted: boolean) => {
    if (!window.vuaMail?.muteThread) return
    const res = await window.vuaMail.muteThread(threadId, muted)
    if (res.ok) {
      setEmails((prev) =>
        prev.map((e) => (e.threadId === threadId ? { ...e, isMuted: muted } : e)),
      )
      setSyncNotice({
        type: 'info',
        message: muted ? 'Đã tắt tiếng hội thoại này.' : 'Đã bật lại thông báo cho hội thoại.',
      })
    }
  }

  const handleCleanUpThread = async (threadId: string) => {
    if (!window.vuaMail?.cleanUpThread) return
    const res = await window.vuaMail.cleanUpThread(threadId)
    if (res.ok) {
      setSyncNotice({
        type: 'info',
        message:
          res.removedCount > 0
            ? `Đã dọn ${res.removedCount} thư trùng nội dung vào Thùng rác.`
            : 'Hội thoại này không có thư trùng nội dung cần dọn.',
      })
      if (res.removedCount > 0) {
        const list = await window.vuaMail.getEmails(activeFolderId)
        setEmails(list)
        await refreshFolderCounts()
      }
    }
  }

  const handleSweepSender = async (
    senderEmail: string,
    mode: 'move_all' | 'keep_latest' | 'delete_older_10d',
  ) => {
    if (!window.vuaMail?.sweepSender) return
    const ipcAction: 'move_all' | 'keep_latest' | 'delete_all' =
      mode === 'delete_older_10d' ? 'delete_all' : mode
    const res = await window.vuaMail.sweepSender(senderEmail, ipcAction)
    if (res.ok) {
      setSyncNotice({
        type: 'info',
        message: `Đã quét dọn ${res.affectedCount} thư từ ${senderEmail}.`,
      })
      if (res.affectedCount > 0) {
        const list = await window.vuaMail.getEmails(activeFolderId)
        setEmails(list)
        await refreshFolderCounts()
      }
    }
  }

  // C3: Redirect email (mở ComposeModal với nội dung nguyên bản để chuyển hướng)
  const handleRedirectEmail = (targetEmail?: EmailMessage, targetBody?: EmailBody | null) => {
    const msg = targetEmail || selectedEmail
    if (!msg) return
    const b = targetBody ?? activeBody
    const rawHtml = b?.html || (b?.plainText ? `<pre>${b.plainText}</pre>` : msg.snippet)
    setComposeInitial({
      accountId: msg.accountId || activeAccount?.id,
      to: '',
      subject: msg.subject,
      bodyHtml: rawHtml,
      sourceEmailId: msg.id,
      sourceAction: 'forward',
    })
    setIsComposeOpen(true)
  }

  // G2: Tạo ghi chú Sticky Note từ email
  const handleCreateNoteFromEmail = async (emailId?: string) => {
    const target =
      (emailId && (emails.find((e) => e.id === emailId) || conversationPool.find((e) => e.id === emailId))) ||
      selectedEmail
    if (window.vuaMail?.upsertNote) {
      const now = new Date().toISOString()
      await window.vuaMail.upsertNote({
        id: `note_${Date.now()}`,
        accountId: target?.accountId || activeAccount?.id || 'all_accounts',
        title: target ? target.subject : 'Ghi chú mới',
        content: target ? `Từ: ${target.senderName} <${target.senderEmail}>\n\n${target.snippet}` : '',
        color: 'yellow',
        isPinned: false,
        sourceEmailId: target?.id,
        updatedAtIso: now,
      })
      setNotesRefreshTick((t) => t + 1)
    }
    setActiveRailTab('notes')
  }

  const handleDelete = async () => {
    if (!window.vuaMail || !selectedEmailId) return
    await window.vuaMail.deleteEmail(selectedEmailId)
    setEmails((prev) => prev.filter((e) => e.id !== selectedEmailId))
    setSelectedEmailId(null)
    // Refresh folders for updated unread/total counts
    refreshFolderCounts()
  }

  const handleRestore = async () => {
    if (!window.vuaMail || !selectedEmailId) return
    const res = await window.vuaMail.restoreEmail(selectedEmailId)
    if (res.success) {
      setEmails((prev) => prev.filter((e) => e.id !== selectedEmailId))
      setSelectedEmailId(null)
      // Refresh folders to update count in restored folder
      refreshFolderCounts()
    }
  }

  const handleMoveEmail = async (
    emailId: string,
    targetFolderId: string,
    targetAccountId?: string,
  ) => {
    if (!window.vuaMail) return
    const success = await window.vuaMail.moveEmail(emailId, targetFolderId, targetAccountId)
    if (success) {
      // Remove moved email from current folder view if not in target folder
      setEmails((prev) => prev.filter((e) => e.id !== emailId))
      if (selectedEmailId === emailId) {
        setSelectedEmailId(null)
      }
      refreshFolderCounts()
    }
  }

  const refreshFolderCounts = async () => {
    if (!window.vuaMail) return
    const api = window.vuaMail
    const accList = accounts.length > 0 ? accounts : await api.getAccounts()
    const allFolderPromises = [
      api.getFolders('all_accounts'),
      ...accList.map((acc) => api.getFolders(acc.id)),
    ]
    const folderResults = await Promise.all(allFolderPromises)
    setFolders(folderResults.flat())
    void api.updateUnreadBadge?.()
  }

  // H2: OS mailto: & external file (.ics / .vcf / .emltpl) deep-link listeners
  useEffect(() => {
    const api = window.vuaMail
    if (!api) return
    const unsubMailto = api.onMailtoReceived?.((payload) => {
      const ccList = payload.cc || []
      const bccList = payload.bcc || []
      setComposeInitial({
        to: (payload.to || []).join(', '),
        cc: ccList.length > 0 ? ccList.join(', ') : undefined,
        bcc: bccList.length > 0 ? bccList.join(', ') : undefined,
        subject: payload.subject || '',
        body: payload.body || '',
      })
      setIsComposeOpen(true)
    })
    const unsubExternal = api.onExternalFileOpened?.((payload) => {
      const msg = payload.summary || `Đã mở tệp .${payload.kind}`
      setOsFileToast(msg)
      if (payload.kind === 'ics') {
        setCalendarRefreshTick((t) => t + 1)
        setActiveRailTab('calendar')
      } else if (payload.kind === 'vcf') {
        setActiveRailTab('people')
      }
      setTimeout(() => setOsFileToast((prev) => (prev === msg ? null : prev)), 6000)
    })
    return () => {
      unsubMailto?.()
      unsubExternal?.()
    }
  }, [])

  // E2: Global Calendar Reminder Polling (mỗi 30 giây kiểm tra sự kiện sắp diễn ra)
  useEffect(() => {
    const getEvents = window.vuaMail?.getCalendarEvents
    if (!getEvents) return
    let cancelled = false
    const poll = async () => {
      try {
        const events = await getEvents('all_accounts')
        if (cancelled) return
        setDueReminders(getDueCalendarReminders(events, Date.now()))
      } catch {
        // Bỏ qua lỗi đọc lịch tạm thời
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [calendarRefreshTick])

  const handleReminderAction = async (eventId: string, action: 'snooze' | 'dismiss', snoozeMinutes?: number) => {
    if (!window.vuaMail?.snoozeOrDismissReminder) return
    await window.vuaMail.snoozeOrDismissReminder({ eventId, action, snoozeMinutes })
    setDueReminders((prev) => prev.filter((e) => e.id !== eventId))
    setCalendarRefreshTick((t) => t + 1)
  }

  const handlePrintEmail = async (emailId: string) => {
    if (!window.vuaMail?.printEmail) return
    await window.vuaMail.printEmail(emailId)
  }

  const handleSaveEml = async (emailId: string) => {
    if (!window.vuaMail?.saveEmailEml) return
    await window.vuaMail.saveEmailEml(emailId)
  }

  const setEmailReadState = async (emailId: string, isRead: boolean) => {
    setEmails((prev) =>
      prev.map((item) => (item.id === emailId ? { ...item, isRead } : item)),
    )
    if (window.vuaMail) {
      await window.vuaMail.markRead(emailId, isRead)
      await refreshFolderCounts()
    }
  }

  const handleSelectEmail = (emailId: string) => {
    setSelectedEmailId(emailId)
    const target = emails.find((item) => item.id === emailId)
    if (target && !target.isRead) {
      void setEmailReadState(emailId, true)
    }
  }

  const handleOpenInNewWindow = async (emailId: string) => {
    setPopoutEmailId(emailId)
  }

  const handleArchive = async () => {
    if (!window.vuaMail || !selectedEmailId) return
    await window.vuaMail.archiveEmail(selectedEmailId)
    setEmails((prev) => prev.filter((e) => e.id !== selectedEmailId))
    setSelectedEmailId(null)
    refreshFolderCounts()
  }

  const handleMoveToJunk = async (emailId?: string) => {
    const targetId = emailId || selectedEmailId
    if (!window.vuaMail || !targetId) return
    const targetEmail = emails.find((e) => e.id === targetId)
    if (!targetEmail) return

    let junkFolder = folders.find((f) => f.accountId === targetEmail.accountId && f.kind === 'junk')
    if (!junkFolder) {
      const accountFolders = await window.vuaMail.getFolders(targetEmail.accountId)
      junkFolder = accountFolders.find((f) => f.kind === 'junk')
    }
    if (!junkFolder) return

    if (targetEmail.folderId === junkFolder.id) {
      await window.vuaMail.deleteEmail(targetId)
      setEmails((prev) => prev.filter((e) => e.id !== targetId))
      if (selectedEmailId === targetId) setSelectedEmailId(null)
      refreshFolderCounts()
      return
    }

    await handleMoveEmail(targetId, junkFolder.id, targetEmail.accountId)
    setSyncNotice({ type: 'info', message: 'Đã chuyển thư vào Thư rác.' })
  }

  const toggleAiCollapsed = () => {
    setAiCollapsed((prev) => {
      rememberAiPanelOpen('mail-ai-panel-open', prev)
      return !prev
    })
  }

  const triggerAiPrompt = (text: string) => {
    setAiCollapsed(false)
    rememberAiPanelOpen('mail-ai-panel-open', true)
    setAiPreset({ text, nonce: Date.now() })
  }

  const handleTriggerAiSummary = () => {
    if (!selectedEmail) return
    triggerAiPrompt(
      `Tóm tắt ngắn gọn các ý chính và hành động cần làm từ email "${selectedEmail.subject}".`,
    )
  }

  const openReplyOrForward = async (
    targetEmail: EmailMessage,
    mode: 'reply' | 'replyAll' | 'forward',
    prefixText?: string,
  ) => {
    let fullBody: EmailBody | null =
      targetEmail.id === selectedEmailId && (activeBody?.html || activeBody?.plainText)
        ? activeBody
        : null
    if (!fullBody && window.vuaMail?.getEmailBody) {
      try {
        fullBody = await window.vuaMail.getEmailBody(targetEmail.id)
      } catch {
        fullBody = null
      }
    }
    const ownAcc = accounts.find((a) => a.id === targetEmail.accountId)
    let knownContacts: ContactInfo[] = []
    if (window.vuaMail?.getContacts) {
      try {
        knownContacts = await window.vuaMail.getContacts(targetEmail.accountId)
      } catch {
        knownContacts = []
      }
    }
    const draft = buildReplyOrForwardDraft(
      targetEmail,
      fullBody,
      mode,
      ownAcc?.email || activeAccount?.email,
      prefixText,
      knownContacts,
    )
    if (draft.unresolvedExchange && draft.unresolvedExchange.length > 0) {
      const names = draft.unresolvedExchange.slice(0, 3).join(', ')
      setSyncNotice({
        type: 'info',
        message: `Đã bỏ qua ${draft.unresolvedExchange.length} địa chỉ nội bộ Exchange cũ chưa có email SMTP (${names}). Bạn có thể nhập email thực hoặc chạy Wizard Chuyển Exchange → IMAP.`,
      })
    }
    setComposeInitial({
      ...draft,
      sourceEmailId: targetEmail.id,
      sourceAction: mode === 'forward' ? 'forward' : 'reply',
    })
    setIsComposeOpen(true)
  }

  const handleSmartReply = (replyText: string) => {
    if (!selectedEmail) return
    void openReplyOrForward(selectedEmail, 'reply', replyText)
  }

  const handleOpenComposeNew = () => {
    setComposeInitial({})
    setIsComposeOpen(true)
  }

  const handleReplySelected = () => {
    if (!selectedEmail) return
    void openReplyOrForward(selectedEmail, 'reply')
  }

  const handleReplyAllSelected = () => {
    if (!selectedEmail) return
    void openReplyOrForward(selectedEmail, 'replyAll')
  }

  const handleForwardSelected = () => {
    if (!selectedEmail) return
    void openReplyOrForward(selectedEmail, 'forward')
  }

  const handleUpdateEmailMeta = async (emailId: string, patch: EmailMetaPatch) => {
    setEmails((prev) =>
      prev.map((item) => {
        if (item.id !== emailId) return item
        const nextFlag = patch.flagStatus ?? item.flagStatus
        const nextStarred =
          patch.flagStatus !== undefined ? patch.flagStatus === 'flagged' : item.isStarred
        return {
          ...item,
          isPinned: patch.isPinned !== undefined ? patch.isPinned : item.isPinned,
          flagStatus: nextFlag,
          isStarred: nextStarred,
          categories: patch.categories !== undefined ? patch.categories : item.categories,
          priority: patch.priority !== undefined ? patch.priority : item.priority,
          isImportant:
            patch.priority !== undefined ? patch.priority === 'high' : item.isImportant,
        }
      }),
    )
    if (window.vuaMail?.updateEmailMeta) {
      const updated = await window.vuaMail.updateEmailMeta(emailId, patch)
      if (updated) {
        setEmails((prev) => prev.map((item) => (item.id === emailId ? updated : item)))
      }
    } else if (patch.flagStatus !== undefined && window.vuaMail?.toggleStarred) {
      await window.vuaMail.toggleStarred(emailId)
    }
  }

  const handleCycleFlagEmail = async (emailId: string) => {
    const target = emails.find((item) => item.id === emailId)
    if (!target) return
    const cur: EmailFlagStatus =
      target.flagStatus || (target.isStarred ? 'flagged' : 'none')
    const next: EmailFlagStatus =
      cur === 'none' ? 'flagged' : cur === 'flagged' ? 'completed' : 'none'
    await handleUpdateEmailMeta(emailId, { flagStatus: next })
  }

  const handleTogglePinEmail = async (emailId: string) => {
    const target = emails.find((item) => item.id === emailId)
    if (!target) return
    await handleUpdateEmailMeta(emailId, { isPinned: !target.isPinned })
  }

  const handleToggleCategoryEmail = async (emailId: string, categoryId: string) => {
    const target = emails.find((item) => item.id === emailId)
    if (!target) return
    const current = target.categories || []
    const next = current.includes(categoryId)
      ? current.filter((c) => c !== categoryId)
      : [...current, categoryId]
    await handleUpdateEmailMeta(emailId, { categories: next })
  }

  const handleRetrySendEmail = async (emailId: string) => {
    if (!window.vuaMail?.retrySendEmail) return
    setIsSending(true)
    setSyncErrorText(null)
    try {
      const res = await window.vuaMail.retrySendEmail(emailId)
      await refreshFolderCounts()
      const categoryFilter =
        categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other'
      const list = await window.vuaMail.getEmails(activeFolderId, categoryFilter)
      setEmails(list)
      if (res.sent) {
        setLastSentAtIso(new Date().toISOString())
        setSyncNotice({ type: 'info', message: 'Đã gửi lại thư thành công qua SMTP.' })
      } else {
        const errMsg = res.error
          ? `Gửi lại thất bại: ${res.error}`
          : 'Không thể gửi lại thư — vui lòng kiểm tra cấu hình SMTP.'
        setSyncErrorText(errMsg)
        setSyncNotice({ type: 'error', message: errMsg })
      }
    } finally {
      setIsSending(false)
    }
  }

  const handlePreviewAttachment = async (att: EmailAttachment) => {
    if (!window.vuaMail) return
    const ok = await window.vuaMail.openAttachment(att, selectedEmail?.id)
    if (!ok) {
      setSyncNotice({
        type: 'error',
        message: `Không thể mở tệp "${att.filename}". Hãy bấm "Gửi / Nhận tất cả" để tải lại dữ liệu tệp đính kèm.`,
      })
    }
  }

  const handleSaveAttachment = async (att: EmailAttachment) => {
    if (!window.vuaMail?.saveAttachment) return
    const res = await window.vuaMail.saveAttachment(att, selectedEmail?.id)
    if (res?.canceled) return
    if (res?.saved) {
      setSyncNotice({
        type: 'info',
        message: `Đã lưu tệp "${att.filename}"${res.filePath ? ` tại ${res.filePath}` : ''}.`,
      })
    } else {
      setSyncNotice({
        type: 'error',
        message: res?.error || `Không thể lưu tệp "${att.filename}".`,
      })
    }
  }

  const handleSyncNow = async () => {
    if (!window.vuaMail || isSyncing) return
    if (workOffline) {
      setSyncNotice({
        type: 'info',
        message: 'Đang ở chế độ Làm việc ngoại tuyến — hãy bật lại kết nối để gửi/nhận thư.',
      })
      return
    }
    setIsSyncing(true)
    setSyncErrorText(null)
    setSyncProgress({ phase: 'receiving', message: 'Đang gửi / nhận tất cả thư mục...' })
    try {
      const status = await window.vuaMail.syncNow()
      if (status) setSyncStatusState(status)
      setLastSyncTimeIso(status?.lastSyncTimeIso || new Date().toISOString())
      setPendingOpsCount(Number(status?.pendingOpsCount || 0))
      setSyncErrorText(status?.error || null)
      await refreshFolderCounts()
      const categoryFilter =
        categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other'
      const list = await window.vuaMail.getEmails(activeFolderId, categoryFilter)
      setEmails(list)
      if (status?.error) {
        setSyncNotice({ type: 'error', message: `Đồng bộ thất bại: ${status.error}` })
      } else {
        setSyncNotice(null)
      }
    } catch (err: any) {
      const msg = err?.message || 'Lỗi đồng bộ hộp thư'
      setSyncErrorText(msg)
      setSyncNotice({ type: 'error', message: msg })
    } finally {
      setIsSyncing(false)
    }
  }

  const handleToggleWorkOffline = async () => {
    if (!window.vuaMail?.setWorkOffline) return
    const next = !workOffline
    const status = await window.vuaMail.setWorkOffline(next)
    setWorkOffline(next)
    if (status) setSyncStatusState(status)
    setMailSettings((prev) => ({ ...prev, workOffline: next }))
    appendSyncLog({
      phase: 'completed',
      message: next
        ? 'Đã chuyển sang chế độ Làm việc ngoại tuyến (Work Offline)'
        : 'Đã kết nối trực tuyến trở lại — sẵn sàng gửi / nhận',
    })
    setSyncNotice({
      type: 'info',
      message: next
        ? 'Đã bật chế độ Ngoại tuyến — thư gửi mới sẽ lưu vào Hộp thư đi (Outbox) cho đến khi trực tuyến lại.'
        : 'Đã kết nối lại trực tuyến và kích hoạt đồng bộ hộp thư.',
    })
  }

  const handleLoadOlderMessages = async () => {
    if (!window.vuaMail?.loadOlderMessages || !activeFolderId || isLoadingOlder) return
    if (workOffline) {
      setSyncNotice({ type: 'info', message: 'Cần kết nối trực tuyến để tải thêm thư cũ từ máy chủ.' })
      return
    }
    setIsLoadingOlder(true)
    try {
      const res = await window.vuaMail.loadOlderMessages(activeFolderId, 30)
      setHasMoreOlderByFolder((prev) => ({ ...prev, [activeFolderId]: Boolean(res?.hasMore) }))
      if (res?.error) {
        setSyncNotice({ type: 'error', message: `Không thể tải thêm thư cũ: ${res.error}` })
      } else {
        await reloadCurrentFolderEmails()
        await refreshFolderCounts()
        setSyncNotice({
          type: 'info',
          message:
            res.loadedCount > 0
              ? `Đã tải thêm ${res.loadedCount} thư cũ từ máy chủ.`
              : 'Đã tải toàn bộ thư cũ có trên máy chủ cho thư mục này.',
        })
      }
    } finally {
      setIsLoadingOlder(false)
    }
  }

  const handleOpenDraftForEdit = async (email: EmailMessage) => {
    let bodyHtml = ''
    if (window.vuaMail?.getEmailBody) {
      try {
        const loaded = await window.vuaMail.getEmailBody(email.id)
        bodyHtml = loaded?.html || loaded?.plainText || ''
      } catch {
        bodyHtml = ''
      }
    }
    setComposeInitial({
      draftId: email.id,
      accountId: email.accountId,
      to: (email.recipientEmails || []).join(', '),
      cc: (email.ccEmails || []).join(', '),
      bcc: (email.bccEmails || []).join(', '),
      subject: email.subject === '(Không có tiêu đề)' ? '' : email.subject,
      bodyHtml,
      attachments: email.attachments || [],
      priority: email.priority,
      requestReadReceipt: email.requestReadReceipt,
    })
    setIsComposeOpen(true)
  }

  const handleDraftSaved = async (_draftId: string, silent?: boolean) => {
    await refreshFolderCounts()
    if (activeFolder?.kind === 'drafts') {
      await reloadCurrentFolderEmails()
    }
    if (!silent) {
      setSyncNotice({ type: 'info', message: 'Đã tự động lưu thư vào Thư nháp (Drafts).' })
    }
  }

  const handleDraftDiscarded = async (draftId?: string) => {
    await refreshFolderCounts()
    if (activeFolder?.kind === 'drafts') {
      await reloadCurrentFolderEmails()
    }
    if (draftId && selectedEmailId === draftId) {
      setSelectedEmailId(null)
    }
  }

  const handleToggleAutoCloseSyncModal = (next: boolean) => {
    setAutoCloseSyncModal(next)
    try {
      window.localStorage.setItem('vua_mail_sync_modal_autoclose', next ? '1' : '0')
    } catch {}
  }

  const reloadCurrentFolderEmails = async () => {
    if (!window.vuaMail || !activeFolderId) return
    const categoryFilter =
      categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other'
    const list = await window.vuaMail.getEmails(activeFolderId, categoryFilter)
    setEmails(list)
  }

  const executeActualSendDraft = async (draft: PendingUndoDraft['draft']) => {
    const targetAccountId = draft.accountId || activeAccount?.id
    if (!window.vuaMail || !targetAccountId) return
    setIsSending(true)
    setSyncErrorText(null)
    setSyncProgress({
      phase: 'sending',
      message: draft.scheduledSendAtIso
        ? `Đang lên lịch gửi thư tới ${draft.to.join(', ')}...`
        : `Đang gửi thư tới ${draft.to.join(', ')}...`,
    })
    try {
      const res = await window.vuaMail.sendEmail({
        draftId: draft.draftId,
        accountId: targetAccountId,
        to: draft.to,
        cc: draft.cc,
        bcc: draft.bcc,
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
        attachments: draft.attachments,
        priority: draft.priority,
        requestReadReceipt: draft.requestReadReceipt,
        scheduledAtIso: draft.scheduledSendAtIso,
        mentions: draft.mentions,
        sourceEmailId: draft.sourceEmailId,
        sourceAction: draft.sourceAction,
      })
      if (draft.sourceEmailId && res.emailId && res.success) {
        const nowStamp = new Date().toISOString()
        setEmails((prev) =>
          prev.map((item) =>
            item.id === draft.sourceEmailId
              ? draft.sourceAction === 'forward'
                ? { ...item, forwardedAtIso: nowStamp, forwardedEmailId: res.emailId }
                : { ...item, repliedAtIso: nowStamp, repliedEmailId: res.emailId }
              : item,
          ),
        )
      }
      await refreshFolderCounts()
      if (draft.scheduledSendAtIso && res.success) {
        setSyncProgress({ phase: 'completed', message: 'Đã lên lịch gửi thư' })
        setSyncNotice({
          type: 'info',
          message: `Đã lên lịch gửi thư lúc ${new Date(draft.scheduledSendAtIso).toLocaleString('vi-VN')}.`,
        })
      } else if (!res.success || res.smtpSent === false) {
        const errMsg = res.error
          ? `Gửi thư thất bại: ${res.error} — thư đã lưu tại Hộp thư đi (Outbox) để gửi lại.`
          : 'Không thể gửi thư qua SMTP — thư đã được lưu vào Hộp thư đi (Outbox).'
        setSyncErrorText(errMsg)
        setSyncProgress({ phase: 'error', message: errMsg })
        setSyncNotice({ type: 'error', message: errMsg })
      } else {
        const sentNow = new Date().toISOString()
        setLastSentAtIso(sentNow)
        setSyncProgress({ phase: 'completed', message: 'Đã gửi thư thành công' })
        setSyncNotice({ type: 'info', message: 'Đã gửi thư thành công qua SMTP.' })
      }
      const status = await window.vuaMail.getSyncStatus?.()
      if (status) {
        setPendingOpsCount(Number(status.pendingOpsCount || 0))
      }
      if (
        activeFolder?.kind === 'sent' ||
        activeFolder?.kind === 'outbox' ||
        activeFolder?.kind === 'drafts'
      ) {
        await reloadCurrentFolderEmails()
      } else if (selectedEmailId && window.vuaMail.getThreadEmails) {
        // Cập nhật ngay chuỗi hội thoại khi vừa trả lời thư
        const refreshedThread = await window.vuaMail.getThreadEmails(selectedEmailId).catch(() => [])
        if (Array.isArray(refreshedThread)) setThreadMessages(refreshedThread)
      }
    } finally {
      setIsSending(false)
    }
  }

  const handleSendDraft = async (draft: PendingUndoDraft['draft']) => {
    const undoSec = mailSettings.undoSendSeconds ?? 0
    if (undoSec > 0 && !draft.scheduledSendAtIso) {
      if (undoTimerRef.current) {
        window.clearInterval(undoTimerRef.current)
        undoTimerRef.current = null
      }
      setPendingUndoSend({ draft, remainingSec: undoSec })
      let left = undoSec
      undoTimerRef.current = window.setInterval(() => {
        left -= 1
        if (left <= 0) {
          if (undoTimerRef.current) {
            window.clearInterval(undoTimerRef.current)
            undoTimerRef.current = null
          }
          setPendingUndoSend(null)
          void executeActualSendDraft(draft)
        } else {
          setPendingUndoSend((prev) => (prev ? { ...prev, remainingSec: left } : null))
        }
      }, 1000)
      return
    }
    await executeActualSendDraft(draft)
  }

  const handleCancelUndoSend = () => {
    if (undoTimerRef.current) {
      window.clearInterval(undoTimerRef.current)
      undoTimerRef.current = null
    }
    if (pendingUndoSend) {
      const { draft } = pendingUndoSend
      setPendingUndoSend(null)
      setComposeInitial({
        draftId: draft.draftId,
        accountId: draft.accountId,
        to: draft.to.join(', '),
        cc: draft.cc?.join(', '),
        bcc: draft.bcc?.join(', '),
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
        attachments: draft.attachments,
        priority: draft.priority,
        requestReadReceipt: draft.requestReadReceipt,
      })
      setIsComposeOpen(true)
      setSyncNotice({ type: 'info', message: 'Đã hoàn tác gửi thư — bạn có thể tiếp tục chỉnh sửa.' })
    }
  }

  const handleSendNowBypassUndo = () => {
    if (undoTimerRef.current) {
      window.clearInterval(undoTimerRef.current)
      undoTimerRef.current = null
    }
    if (pendingUndoSend) {
      const { draft } = pendingUndoSend
      setPendingUndoSend(null)
      void executeActualSendDraft(draft)
    }
  }

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearInterval(undoTimerRef.current)
    }
  }, [])

  const handleOpenSettingsSection = (section: SettingsSection) => {
    setSettingsInitialSection(section)
    setIsSettingsOpen(true)
  }

  const handleTrustExternalImageSender = async (senderEmail: string) => {
    const clean = (senderEmail || '').trim().toLowerCase()
    if (!clean) return
    const nextList = Array.from(new Set([...(mailSettings.trustedExternalImageSenders || []), clean]))
    const updated =
      (await window.vuaMail?.updateMailSettings?.({ trustedExternalImageSenders: nextList })) || {
        ...mailSettings,
        trustedExternalImageSenders: nextList,
      }
    setMailSettings(updated)
    setSyncNotice({ type: 'info', message: `Đã tin cậy hiển thị hình ảnh từ ${clean}.` })
  }

  const handleSnoozeEmail = async (emailId: string, snoozeUntilIso: string | null) => {
    if (!window.vuaMail?.snoozeEmail) return
    await window.vuaMail.snoozeEmail(emailId, snoozeUntilIso)
    await reloadCurrentFolderEmails()
    await refreshFolderCounts()
    setSyncNotice({
      type: 'info',
      message: snoozeUntilIso
        ? `Đã tạm ẩn thư đến ${new Date(snoozeUntilIso).toLocaleString('vi-VN')}.`
        : 'Đã gỡ tạm ẩn thư.',
    })
  }

  const handleBlockSender = async (senderEmail: string) => {
    const clean = (senderEmail || '').trim().toLowerCase()
    if (!clean || !window.vuaMail?.addBlockedSender) return
    await window.vuaMail.addBlockedSender(clean)
    if (selectedEmail && selectedEmail.senderEmail.toLowerCase() === clean) {
      await handleMoveToJunk(selectedEmail.id)
    }
    setSyncNotice({ type: 'info', message: `Đã chặn người gửi ${clean} và chuyển vào Thư rác.` })
  }

  const handleUnsubscribeEmail = async (emailId: string) => {
    if (!window.vuaMail?.unsubscribeEmail) return { ok: false, error: 'Chưa hỗ trợ' }
    const res = await window.vuaMail.unsubscribeEmail(emailId)
    setSyncNotice({
      type: res.ok ? 'info' : 'error',
      message: res.ok
        ? 'Đã thực hiện hủy đăng ký nhận bản tin.'
        : res.error || 'Không tìm thấy đường dẫn hủy đăng ký.',
    })
    return res
  }

  const handleViewSource = async (emailId: string): Promise<string | null> => {
    if (!window.vuaMail?.getEmailSource) return null
    const src = await window.vuaMail.getEmailSource(emailId)
    if (!src) return null
    return src.rawEml || [src.headers, src.bodyPreview].filter(Boolean).join('\n\n')
  }

  const handleCancelScheduledSend = async (emailId: string) => {
    if (!window.vuaMail?.cancelScheduledSend) return
    const ok = await window.vuaMail.cancelScheduledSend(emailId)
    if (ok) {
      await reloadCurrentFolderEmails()
      await refreshFolderCounts()
      setSyncNotice({ type: 'info', message: 'Đã hủy lịch hẹn gửi thư.' })
    }
  }

  const handleRunQuickStep = async (stepId: string, emailId?: string) => {
    const targetId = emailId || selectedEmailId
    if (!targetId || !window.vuaMail?.runQuickStep) return
    const ok = await window.vuaMail.runQuickStep(stepId, targetId)
    if (ok) {
      await reloadCurrentFolderEmails()
      await refreshFolderCounts()
      setSyncNotice({ type: 'info', message: 'Đã chạy Bước nhanh (Quick Step).' })
    }
  }

  const handleCreateFolder = async (accountId: string, name: string) => {
    if (!window.vuaMail?.createFolder) return
    await window.vuaMail.createFolder(accountId, name)
    await refreshFolderCounts()
  }

  const handleRenameFolder = async (folderId: string, name: string) => {
    if (!window.vuaMail?.renameFolder) return
    await window.vuaMail.renameFolder(folderId, name)
    await refreshFolderCounts()
  }

  const handleDeleteFolder = async (folderId: string) => {
    if (!window.vuaMail?.deleteFolder) return
    await window.vuaMail.deleteFolder(folderId)
    await refreshFolderCounts()
  }

  const handleMarkAllRead = async (folderId: string) => {
    if (!window.vuaMail?.markAllRead) return
    await window.vuaMail.markAllRead(folderId)
    await refreshFolderCounts()
    if (folderId === activeFolderId) await reloadCurrentFolderEmails()
  }

  const handleEmptyFolder = async (folderId: string) => {
    if (!window.vuaMail?.emptyFolder) return
    await window.vuaMail.emptyFolder(folderId)
    await refreshFolderCounts()
    if (folderId === activeFolderId) await reloadCurrentFolderEmails()
  }

  // ── Batch 2.2: D1 (Batch Actions), D3 (Reading Pane / Favorite / Multi-Drop), B1 (ICS RSVP), B2 (ZIP/Drag/Remove), B3 (Inline Reply), B4 (MDN/Jump) ──

  const handleChangeReadingPanePosition = async (pos: ReadingPanePosition) => {
    setMailSettings((prev) => ({ ...prev, readingPanePosition: pos }))
    if (window.vuaMail?.updateMailSettings) {
      const updated = await window.vuaMail.updateMailSettings({ readingPanePosition: pos })
      if (updated) setMailSettings((prev) => ({ ...prev, ...updated }))
    }
  }

  const handleToggleFavoriteFolder = async (folderId: string, isFavorite: boolean) => {
    if (!window.vuaMail?.toggleFolderFavorite) return
    await window.vuaMail.toggleFolderFavorite(folderId, isFavorite)
    await refreshFolderCounts()
    setSyncNotice({
      type: 'info',
      message: isFavorite ? 'Đã ghim thư mục vào Mục Yêu thích.' : 'Đã bỏ thư mục khỏi Mục Yêu thích.',
    })
  }

  const runBatchEmailOp = async (
    ids: string[],
    label: string,
    op: (id: string) => Promise<void>,
    removeFromCurrentList = false,
  ) => {
    if (ids.length === 0) return
    setBatchProgress({ label, done: 0, total: ids.length })
    let done = 0
    for (const id of ids) {
      try {
        await op(id)
      } catch {
        // Tiếp tục xử lý các thư còn lại để batch không gãy giữa chừng
      }
      done += 1
      setBatchProgress({ label, done, total: ids.length })
    }
    if (removeFromCurrentList) {
      const idSet = new Set(ids)
      setEmails((prev) => prev.filter((item) => !idSet.has(item.id)))
      if (selectedEmailId && idSet.has(selectedEmailId)) setSelectedEmailId(null)
    }
    await refreshFolderCounts()
    setBatchProgress(null)
  }

  const handleDropEmailsToFolder = async (
    emailIds: string[],
    targetFolderId: string,
    targetAccountId?: string,
  ) => {
    await runBatchEmailOp(
      emailIds,
      `Đang di chuyển ${emailIds.length} thư`,
      async (id) => {
        await handleMoveEmail(id, targetFolderId, targetAccountId)
      },
      false,
    )
    setSyncNotice({ type: 'info', message: `Đã di chuyển ${emailIds.length} thư.` })
  }

  const handleBatchMarkRead = async (ids: string[], isRead: boolean) => {
    const idSet = new Set(ids)
    setEmails((prev) =>
      prev.map((item) => (idSet.has(item.id) ? { ...item, isRead } : item)),
    )
    await runBatchEmailOp(ids, isRead ? 'Đang đánh dấu đã đọc' : 'Đang đánh dấu chưa đọc', async (id) => {
      if (window.vuaMail?.markRead) await window.vuaMail.markRead(id, isRead)
    })
  }

  const handleBatchDelete = async (ids: string[]) => {
    await runBatchEmailOp(
      ids,
      'Đang xoá thư',
      async (id) => {
        if (window.vuaMail?.deleteEmail) await window.vuaMail.deleteEmail(id)
      },
      true,
    )
  }

  const handleBatchArchive = async (ids: string[]) => {
    await runBatchEmailOp(
      ids,
      'Đang lưu trữ thư',
      async (id) => {
        if (window.vuaMail?.archiveEmail) await window.vuaMail.archiveEmail(id)
      },
      true,
    )
  }

  const handleBatchJunk = async (ids: string[]) => {
    await runBatchEmailOp(
      ids,
      'Đang chuyển vào Thư rác',
      async (id) => {
        await handleMoveToJunk(id)
      },
      true,
    )
  }

  const handleBatchFlag = async (ids: string[], status: EmailFlagStatus) => {
    await runBatchEmailOp(ids, 'Đang gắn cờ thư', async (id) => {
      await handleUpdateEmailMeta(id, { flagStatus: status })
    })
  }

  const handleSaveAllAttachmentsZip = async () => {
    if (!selectedEmail || !window.vuaMail?.saveAllAttachmentsZip) return
    const res = await window.vuaMail.saveAllAttachmentsZip(selectedEmail.id)
    if (res?.canceled) return
    if (res?.saved) {
      setSyncNotice({
        type: 'info',
        message: `Đã nén ${res.count || 0} tệp vào "${res.filePath || 'attachments.zip'}".`,
      })
    } else {
      setSyncNotice({
        type: 'error',
        message: res?.error || 'Không thể nén tệp đính kèm thành ZIP.',
      })
    }
  }

  const handleStartAttachmentDrag = (att: EmailAttachment) => {
    if (!selectedEmail || !window.vuaMail?.startAttachmentDrag) return
    window.vuaMail.startAttachmentDrag(att, selectedEmail.id)
  }

  const handleRemoveAttachment = async (attachmentId: string) => {
    if (!selectedEmail || !window.vuaMail?.removeAttachment) return
    const updated = await window.vuaMail.removeAttachment(selectedEmail.id, attachmentId)
    if (updated) {
      setEmails((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      setSyncNotice({ type: 'info', message: 'Đã xoá tệp đính kèm khỏi bản lưu thư.' })
    }
  }

  const handleSendInlineReply = async (payload: {
    mode: 'reply' | 'replyAll' | 'forward'
    to: string
    cc: string
    bodyHtml: string
    plainText: string
  }) => {
    if (!selectedEmail) return
    const toList = payload.to
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (toList.length === 0) return
    const ccList = payload.cc
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const subj = selectedEmail.subject || '(Không có tiêu đề)'
    const prefix = payload.mode === 'forward' ? 'Fwd: ' : 'Re: '
    const subject = subj.toLowerCase().startsWith(prefix.trim().toLowerCase())
      ? subj
      : `${prefix}${subj}`
    const quotedHtml = activeBody?.html || (activeBody?.plainText ? `<pre>${activeBody.plainText}</pre>` : '')
    const fullHtml = quotedHtml
      ? `${payload.bodyHtml}<br/><blockquote style="border-left:3px solid #cbd5e1;margin:12px 0;padding-left:12px;color:#475569">${quotedHtml}</blockquote>`
      : payload.bodyHtml
    await handleSendDraft({
      accountId: selectedEmail.accountId || activeAccount?.id,
      to: toList,
      cc: ccList.length > 0 ? ccList : undefined,
      subject,
      bodyHtml: fullHtml,
      sourceEmailId: selectedEmail.id,
      sourceAction: payload.mode === 'forward' ? 'forward' : 'reply',
    })
  }

  const handleExpandInlineReply = (payload: {
    mode: 'reply' | 'replyAll' | 'forward'
    to: string
    cc: string
    bodyHtml: string
  }) => {
    if (!selectedEmail) return
    const subj = selectedEmail.subject || '(Không có tiêu đề)'
    const prefix = payload.mode === 'forward' ? 'Fwd: ' : 'Re: '
    const subject = subj.toLowerCase().startsWith(prefix.trim().toLowerCase())
      ? subj
      : `${prefix}${subj}`
    setComposeInitial({
      accountId: selectedEmail.accountId || activeAccount?.id,
      to: payload.to,
      cc: payload.cc,
      subject,
      bodyHtml: payload.bodyHtml,
      sourceEmailId: selectedEmail.id,
      sourceAction: payload.mode === 'forward' ? 'forward' : 'reply',
    })
    setIsComposeOpen(true)
  }

  const handleRespondMeetingInvite = async (params: {
    invite: MeetingInviteSummary
    action: MeetingRsvpAction
    note?: string
    proposedStartIso?: string
    proposedEndIso?: string
  }) => {
    if (!selectedEmail || !window.vuaMail?.respondMeetingInvite) {
      return { ok: false, error: 'Chưa hỗ trợ phản hồi lịch họp.' }
    }
    const res = await window.vuaMail.respondMeetingInvite({
      emailId: selectedEmail.id,
      accountId: selectedEmail.accountId || activeAccount?.id || '',
      invite: params.invite,
      action: params.action,
      note: params.note,
      proposedStartIso: params.proposedStartIso,
      proposedEndIso: params.proposedEndIso,
    })
    if (res.ok) {
      setEmails((prev) =>
        prev.map((item) =>
          item.id === selectedEmail.id
            ? { ...item, meetingRsvpStatus: params.action }
            : item,
        ),
      )
      setCalendarRefreshTick((t) => t + 1)
      setSyncNotice({
        type: 'info',
        message: res.replySent
          ? 'Đã gửi phản hồi lời mời họp qua SMTP và đồng bộ Lịch.'
          : 'Đã cập nhật trạng thái lời mời họp vào Lịch cục bộ.',
      })
    }
    return { ok: res.ok, error: res.error }
  }

  const handleSendReadReceipt = async (emailId: string) => {
    if (!window.vuaMail?.sendReadReceipt) return { ok: false, error: 'Chưa hỗ trợ' }
    const res = await window.vuaMail.sendReadReceipt(emailId)
    if (res.ok) {
      const sentAt = new Date().toISOString()
      setEmails((prev) =>
        prev.map((item) =>
          item.id === emailId ? { ...item, readReceiptSentAtIso: sentAt } : item,
        ),
      )
      setSyncNotice({ type: 'info', message: 'Đã gửi xác nhận đã đọc (MDN) tới người gửi.' })
    } else {
      setSyncNotice({
        type: 'error',
        message: res.error || 'Không thể gửi xác nhận đã đọc.',
      })
    }
    return res
  }

  const handleJumpToEmail = async (emailId: string) => {
    const existing = emails.find((e) => e.id === emailId)
    if (existing) {
      handleSelectEmail(emailId)
      return
    }
    // Tìm trong thư mục Đã gửi của tài khoản hiện tại
    const sentFolder = folders.find(
      (f) => f.kind === 'sent' && (activeAccountId === 'all_accounts' || f.accountId === activeAccountId),
    )
    if (sentFolder && window.vuaMail?.getEmails) {
      setActiveFolderId(sentFolder.id)
      const list = await window.vuaMail.getEmails(sentFolder.id)
      setEmails(list)
      setSelectedEmailId(emailId)
    } else {
      setSelectedEmailId(emailId)
    }
  }

  const defaultReplySignatureHtml = useMemo(() => {
    const accId = selectedEmail?.accountId || activeAccount?.id
    if (!accId) return undefined
    const sigId = mailSettings.signatureDefaults?.[accId]?.replyForwardSignatureId
    if (!sigId) return undefined
    return signatures.find((s) => s.id === sigId)?.html
  }, [selectedEmail?.accountId, activeAccount?.id, mailSettings.signatureDefaults, signatures])

  const readingPanePosition: ReadingPanePosition = mailSettings.readingPanePosition || 'right'

  const handleCreateTaskFromEmail = async (title?: string) => {
    const taskTitle =
      (title || '').trim() ||
      (selectedEmail ? `Xử lý: ${selectedEmail.subject}` : 'Công việc mới từ Email')
    if (window.vuaMail?.upsertTodo) {
      await window.vuaMail.upsertTodo({
        id: `todo_${Date.now()}`,
        accountId: selectedEmail?.accountId || activeAccount?.id || 'all_accounts',
        title: taskTitle,
        notes: selectedEmail
          ? `Tạo từ email của ${selectedEmail.senderName} (${selectedEmail.senderEmail})`
          : undefined,
        isCompleted: false,
        category: 'email',
        priority: 'normal',
        sourceEmailId: selectedEmail?.id,
        createdAtIso: new Date().toISOString(),
      })
      setTodoRefreshTick((t) => t + 1)
    }
    setActiveRailTab('todo')
  }

  const handleCreateCalendarFromEmail = async (
    input?: string | { title: string; dateIso?: string; time?: string; location?: string },
  ) => {
    const titleStr = typeof input === 'string' ? input : input?.title
    const locationStr = typeof input === 'object' && input ? input.location : undefined
    let start = new Date(Date.now() + 3600_000)
    start.setMinutes(0, 0, 0)
    if (typeof input === 'object' && input?.dateIso) {
      const candidate = new Date(
        input.time ? `${input.dateIso}T${input.time}:00` : `${input.dateIso}T09:00:00`,
      )
      if (!Number.isNaN(candidate.getTime())) start = candidate
    }
    const end = new Date(start.getTime() + 3600_000)
    if (window.vuaMail?.upsertCalendarEvent) {
      await window.vuaMail.upsertCalendarEvent({
        id: `evt_${Date.now()}`,
        accountId: selectedEmail?.accountId || activeAccount?.id || 'all_accounts',
        title:
          (titleStr || '').trim() ||
          (selectedEmail ? `Họp: ${selectedEmail.subject}` : 'Cuộc họp mới'),
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        location: locationStr,
        organizer: activeAccount?.email,
        attendees: selectedEmail ? [selectedEmail.senderEmail] : [],
        sourceEmailId: selectedEmail?.id,
      })
      setCalendarRefreshTick((t) => t + 1)
    }
    setActiveRailTab('calendar')
  }

  const handleOpenEmailById = (emailId: string) => {
    setActiveRailTab('mail')
    setSelectedEmailId(emailId)
  }

  const formatTimeHHMM = (iso: string | null) => {
    if (!iso) return ''
    try {
      return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    } catch {
      return ''
    }
  }

  const idleActive = Boolean(
    !workOffline && syncStatusState?.idleActiveAccounts && syncStatusState.idleActiveAccounts.length > 0,
  )

  const outlookStatusText = workOffline
    ? 'Đang làm việc ngoại tuyến (Work Offline)'
    : isSending
      ? syncProgress?.message || 'Đang gửi thư qua SMTP...'
      : isSyncing
        ? syncProgress?.message || 'Đang gửi / nhận hộp thư...'
        : syncErrorText
          ? syncErrorText
          : lastSentAtIso && (!lastSyncTimeIso || lastSentAtIso >= lastSyncTimeIso)
            ? `Đã gửi thư lúc ${formatTimeHHMM(lastSentAtIso)}`
            : lastSyncTimeIso
              ? `Tất cả thư mục đã cập nhật • ${formatTimeHHMM(lastSyncTimeIso)}`
              : 'Đã kết nối • Sẵn sàng gửi / nhận'

  const handleSendEmailToContact = (email: string, _name: string, accountId?: string) => {
    setComposeInitial({
      accountId,
      to: email,
      subject: '',
      body: '',
    })
    setIsComposeOpen(true)
  }

  const handleAccountsUpdated = async () => {
    if (!window.vuaMail) return
    const api = window.vuaMail
    const accList = await api.getAccounts()
    setAccounts(accList)
    const allFolderPromises = [
      api.getFolders('all_accounts'),
      ...accList.map((acc) => api.getFolders(acc.id)),
    ]
    const folderResults = await Promise.all(allFolderPromises)
    const combinedFolders = folderResults.flat()
    setFolders(combinedFolders)
    if (
      accList.length > 0 &&
      activeAccountId !== 'all_accounts' &&
      !accList.some((a) => a.id === activeAccountId)
    ) {
      setActiveAccountId(accList[0].id)
      const defaultFolder =
        combinedFolders.find((f) => f.accountId === accList[0].id && f.kind === 'inbox') ||
        combinedFolders[0]
      if (defaultFolder) {
        setActiveFolderId(defaultFolder.id)
      }
    }
    const categoryFilter =
      categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other'
    const list = await api.getEmails(activeFolderId, categoryFilter)
    setEmails(list)
  }

  return (
    <div className="mail-app">
      {/* VuaOffice Standard Ribbon Header (Replaces legacy ad-hoc top bar) */}
      <MailRibbon
        onNewMail={handleOpenComposeNew}
        onNewMeeting={() => setActiveRailTab('calendar')}
        onDelete={handleDelete}
        onRestore={handleRestore}
        onArchive={handleArchive}
        isTrashFolder={activeFolder?.kind === 'trash'}
        onJunk={() => {
          void handleMoveToJunk()
        }}
        onReply={handleReplySelected}
        onReplyAll={handleReplyAllSelected}
        onForward={handleForwardSelected}
        onMarkReadUnread={async () => {
          if (!selectedEmail) return
          await setEmailReadState(selectedEmail.id, !selectedEmail.isRead)
        }}
        onToggleFlag={async () => {
          if (!selectedEmail) return
          await handleCycleFlagEmail(selectedEmail.id)
        }}
        selectedCategories={selectedEmail?.categories || []}
        onToggleCategory={(catId) => {
          if (!selectedEmail) return
          void handleToggleCategoryEmail(selectedEmail.id, catId)
        }}
        onCategorize={() => {
          // Switch or highlight category tab
          setCategoryTab(categoryTab === 'all' ? 'primary' : 'all')
        }}
        onMoveToFolder={() => {
          setIsRulesOpen(true)
        }}
        onOpenAddressBook={() => setActiveRailTab('people')}
        onFilterEmails={() => {
          setCategoryTab(categoryTab === 'other' ? 'all' : 'other')
        }}
        onAiAssist={handleTriggerAiSummary}
        onAiDraft={() => {
          if (!selectedEmail) return
          triggerAiPrompt(
            `Soạn thư phản hồi chuyên nghiệp cho email "${selectedEmail.subject}" và đưa nội dung vào khung soạn thảo.`,
          )
        }}
        onSyncNow={handleSyncNow}
        onManageRules={() => handleOpenSettingsSection('rules')}
        onOpenImportExport={() => setIsImportExportOpen(true)}
        onOpenProfile={() => {
          setProfileInitialTab('accounts')
          setIsProfileModalOpen(true)
        }}
        onOpenStorageSettings={() => {
          setProfileInitialTab('storage')
          setIsProfileModalOpen(true)
        }}
        workOffline={workOffline}
        onToggleWorkOffline={() => void handleToggleWorkOffline()}
        idleActive={idleActive}
        quickSteps={quickSteps}
        onRunQuickStep={(stepId) => void handleRunQuickStep(stepId)}
        onBlockSender={
          selectedEmail ? () => void handleBlockSender(selectedEmail.senderEmail) : undefined
        }
        isSyncing={isSyncing}
        isSending={isSending}
        syncStatusText={outlookStatusText}
        hasSelectedEmail={Boolean(selectedEmail)}
        isSelectedRead={selectedEmail ? selectedEmail.isRead : true}
        isSelectedFlagged={selectedEmail ? Boolean(selectedEmail.isStarred) : false}
        aiOpen={aiSidebarEnabled && !aiCollapsed}
        onToggleAi={toggleAiCollapsed}
        foldersOpen={!foldersCollapsed}
        onToggleFolders={toggleFoldersCollapsed}
        readingPanePosition={readingPanePosition}
        onChangeReadingPanePosition={(pos) => void handleChangeReadingPanePosition(pos)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchScope={searchScope}
        onSearchScopeChange={setSearchScope}
        isSearchingFts={isSearchingFts}
        smartSearchResults={smartSearchResults}
        ftsMatchedIds={ftsMatchedIds}
        folderNameById={folderNameById}
        recentSenders={recentSearchSenders}
        onSearchFocusOpen={refreshSmartSearchEntities}
        onSmartSelectEmail={handleSmartSelectEmail}
        onSmartSelectContact={handleSmartSelectContact}
        onSmartSelectEvent={() => setActiveRailTab('calendar')}
        onSmartSelectTodo={() => setActiveRailTab('todo')}
        onSmartSelectNote={() => setActiveRailTab('notes')}
        onSmartRunAction={handleSmartRunAction}
        activeAccountEmail={activeAccount?.email}
      />

      {pendingUndoSend && (
        <div role="status" className="mail-undo-send-toast">
          <span>
            Đang gửi thư tới <strong>{pendingUndoSend.draft.to.join(', ')}</strong> sau{' '}
            <strong>{pendingUndoSend.remainingSec}s</strong>...
          </span>
          <div className="mail-undo-send-actions">
            <button
              type="button"
              className="mail-undo-send-btn primary"
              onClick={handleCancelUndoSend}
            >
              Hoàn tác (Undo)
            </button>
            <button
              type="button"
              className="mail-undo-send-btn"
              onClick={handleSendNowBypassUndo}
            >
              Gửi ngay
            </button>
          </div>
        </div>
      )}

      {syncNotice && (
        <div
          role="status"
          className={`mail-sync-notice ${syncNotice.type === 'error' ? 'is-error' : 'is-info'}`}
        >
          <span>{syncNotice.message}</span>
          <button
            type="button"
            className="mail-sync-notice-close"
            onClick={() => setSyncNotice(null)}
          >
            Đóng
          </button>
        </div>
      )}

      {/* Main Workspace Frame: AppRail + Canonical VuaAI Pro Dock + Dynamic Workspace */}
      <div className="mail-shell-layout">
        {/* Left Navigation Rail (56px) */}
        <AppRail
          activeTab={activeRailTab}
          onTabChange={setActiveRailTab}
          onDropEmailToCalendar={(emailId) => {
            const msg = emails.find((e) => e.id === emailId) || conversationPool.find((e) => e.id === emailId)
            void handleCreateCalendarFromEmail(msg ? `Họp: ${msg.subject}` : undefined)
          }}
          onDropEmailToTodo={(emailId) => {
            const msg = emails.find((e) => e.id === emailId) || conversationPool.find((e) => e.id === emailId)
            void handleCreateTaskFromEmail(msg ? `Xử lý: ${msg.subject}` : undefined)
          }}
          onDropEmailToNotes={(emailId) => void handleCreateNoteFromEmail(emailId)}
        />

        {/* Canonical VuaOffice AI Dock (trái mặc định, chuyển phải qua AiPanelSideButton / Settings) */}
        <div
          className={`ai-dock${aiCollapsed ? ' collapsed' : ''}${
            !aiSidebarEnabled && aiCollapsed ? ' ai-dock-off' : ''
          }`}
        >
          {aiCollapsed && aiSidebarEnabled && (
            <button
              type="button"
              className="ai-rail"
              onClick={toggleAiCollapsed}
              data-tip="Genspark AI"
              aria-label="Mở bảng điều khiển Genspark AI"
            >
              <GensparkMark size={22} />
            </button>
          )}
          <AiPanel
            onCollapse={toggleAiCollapsed}
            selectedEmail={selectedEmail}
            preset={aiPreset}
            onApplyReply={handleSmartReply}
            onCreateTask={(title) => void handleCreateTaskFromEmail(title)}
            onCreateCalendar={(title) => void handleCreateCalendarFromEmail(title)}
          />
        </div>

        {/* Dynamic Workspace Body */}
        <div className="mail-workspace">
          {activeRailTab === 'brain' && (
            <BrainView activeAccountId={activeAccountId} accounts={accounts} />
          )}

          {activeRailTab === 'mail' && (
            <div className={`mail-mail-columns pane-pos-${readingPanePosition}`}>
              {!foldersCollapsed && (
                <FolderTree
                  accounts={visibleAccounts}
                  activeAccountId={activeAccountId}
                  onSelectAccount={handleSelectAccount}
                  folders={visibleFolders}
                  activeFolderId={activeFolderId}
                  onSelectFolder={handleSelectFolder}
                  onDropEmailToFolder={handleMoveEmail}
                  onDropEmailsToFolder={(ids, targetFolderId, targetAccId) =>
                    void handleDropEmailsToFolder(ids, targetFolderId, targetAccId)
                  }
                  onToggleFavoriteFolder={handleToggleFavoriteFolder}
                  onCreateFolder={handleCreateFolder}
                  onRenameFolder={handleRenameFolder}
                  onDeleteFolder={handleDeleteFolder}
                  onMarkAllRead={handleMarkAllRead}
                  onEmptyFolder={handleEmptyFolder}
                  onCollapse={toggleFoldersCollapsed}
                  smartFolders={smartFolders}
                  activeSmartFolderId={activeSmartFolderId}
                  onSelectSmartFolder={handleSelectSmartFolder}
                  onUpsertSmartFolder={handleUpsertSmartFolder}
                  onDeleteSmartFolder={handleDeleteSmartFolder}
                />
              )}

              <MailList
                emails={filteredEmails}
                conversationPool={searchQuery.trim() ? [] : conversationPool}
                folderKindById={folderKindById}
                folderNameById={folderNameById}
                searchQuery={searchQuery}
                searchScope={searchScope}
                onSearchScopeChange={setSearchScope}
                onClearSearch={() => setSearchQuery('')}
                ftsMatchedIds={ftsMatchedIds}
                selectedEmailId={selectedEmailId}
                onSelectEmail={handleSelectEmail}
                onBatchAction={async (action, ids) => {
                  if (action === 'markRead') await handleBatchMarkRead(ids, true)
                  else if (action === 'markUnread') await handleBatchMarkRead(ids, false)
                  else if (action === 'flag') await handleBatchFlag(ids, 'flagged')
                  else if (action === 'archive') await handleBatchArchive(ids)
                  else if (action === 'junk') await handleBatchJunk(ids)
                  else if (action === 'delete') await handleBatchDelete(ids)
                  else if (action === 'move') setBatchMoveIds(ids)
                }}
                batchProgress={batchProgress}
                categoryTab={categoryTab}
                onCategoryChange={setCategoryTab}
                foldersCollapsed={foldersCollapsed}
                onToggleFolders={toggleFoldersCollapsed}
                folderName={
                  activeFolder
                    ? (STANDARD_FOLDER_LABELS[activeFolder.kind] ?? activeFolder.name)
                    : 'Hộp thư đến'
                }
                activeAccountId={activeAccountId}
                accounts={accounts}
                quickSteps={quickSteps}
                onRunQuickStep={(stepId, emailId) => void handleRunQuickStep(stepId, emailId)}
                onSnoozeEmail={(emailId, untilIso) => void handleSnoozeEmail(emailId, untilIso)}
                onBlockSender={(senderEmail) => void handleBlockSender(senderEmail)}
                onNewMail={handleOpenComposeNew}
                onRefresh={handleSyncNow}
                onOpenInNewWindow={handleOpenInNewWindow}
                onPrintEmail={handlePrintEmail}
                onSaveEml={handleSaveEml}
                onReplyEmail={(emailId) => {
                  const target =
                    emails.find((e) => e.id === emailId) ||
                    conversationPool.find((e) => e.id === emailId)
                  if (!target) return
                  handleSelectEmail(emailId)
                  void openReplyOrForward(target, 'reply')
                }}
                onReplyAllEmail={(emailId) => {
                  const target =
                    emails.find((e) => e.id === emailId) ||
                    conversationPool.find((e) => e.id === emailId)
                  if (!target) return
                  handleSelectEmail(emailId)
                  void openReplyOrForward(target, 'replyAll')
                }}
                onForwardEmail={(emailId) => {
                  const target =
                    emails.find((e) => e.id === emailId) ||
                    conversationPool.find((e) => e.id === emailId)
                  if (!target) return
                  handleSelectEmail(emailId)
                  void openReplyOrForward(target, 'forward')
                }}
                onDeleteEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  if (window.vuaMail) await window.vuaMail.deleteEmail(emailId)
                  setEmails((prev) => prev.filter((item) => item.id !== emailId))
                  if (selectedEmailId === emailId) setSelectedEmailId(null)
                  refreshFolderCounts()
                }}
                onArchiveEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  if (window.vuaMail) await window.vuaMail.archiveEmail(emailId)
                  setEmails((prev) => prev.filter((item) => item.id !== emailId))
                  if (selectedEmailId === emailId) setSelectedEmailId(null)
                  refreshFolderCounts()
                }}
                onJunkEmail={(emailId, e) => {
                  if (e) e.stopPropagation()
                  void handleMoveToJunk(emailId)
                }}
                onToggleReadEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  const target = emails.find((item) => item.id === emailId)
                  if (!target) return
                  await setEmailReadState(emailId, !target.isRead)
                }}
                onToggleFlagEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  await handleCycleFlagEmail(emailId)
                }}
                onSetFlagStatus={async (emailId, status) => {
                  await handleUpdateEmailMeta(emailId, { flagStatus: status })
                }}
                onTogglePinEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  await handleTogglePinEmail(emailId)
                }}
                onToggleCategoryEmail={async (emailId, categoryId) => {
                  await handleToggleCategoryEmail(emailId, categoryId)
                }}
                onRetrySendEmail={async (emailId, e) => {
                  if (e) e.stopPropagation()
                  await handleRetrySendEmail(emailId)
                }}
                onEditDraft={(email) => void handleOpenDraftForEdit(email)}
                onLoadOlder={() => void handleLoadOlderMessages()}
                isLoadingOlder={isLoadingOlder}
                hasMoreOlder={Boolean(
                  activeFolder &&
                    activeFolder.accountId !== 'all_accounts' &&
                    (hasMoreOlderByFolder[activeFolderId] ?? true),
                )}
              />

              {readingPanePosition !== 'off' && (
                <ReadingPane
                  email={selectedEmail}
                  body={activeBody}
                  threadMessages={threadMessages}
                  aiSummary={aiSummary}
                  isLoadingBody={isLoadingBody}
                  activeAccountEmail={activeAccount?.email}
                  targetAccountEmail={targetAccountForSelected?.email}
                  isTrashFolder={activeFolder?.kind === 'trash'}
                  isDraftFolder={activeFolder?.kind === 'drafts'}
                  onEditDraft={(email) => void handleOpenDraftForEdit(email)}
                  blockExternalImages={mailSettings.blockExternalImages}
                  trustedExternalImageSenders={mailSettings.trustedExternalImageSenders}
                  onTrustExternalImageSender={(senderEmail) =>
                    void handleTrustExternalImageSender(senderEmail)
                  }
                  onOpenPrivacySettings={() => handleOpenSettingsSection('privacy')}
                  onTriggerAiSummary={handleTriggerAiSummary}
                  onSmartReply={handleSmartReply}
                  onPreviewAttachment={handlePreviewAttachment}
                  onSaveAttachment={handleSaveAttachment}
                  onSaveAllAttachmentsZip={() => void handleSaveAllAttachmentsZip()}
                  onStartAttachmentDrag={handleStartAttachmentDrag}
                  onRemoveAttachment={(attId) => void handleRemoveAttachment(attId)}
                  onReply={(targetEmail) => {
                    const msg = targetEmail || selectedEmail
                    if (msg) void openReplyOrForward(msg, 'reply')
                  }}
                  onReplyAll={(targetEmail) => {
                    const msg = targetEmail || selectedEmail
                    if (msg) void openReplyOrForward(msg, 'replyAll')
                  }}
                  onForward={(targetEmail) => {
                    const msg = targetEmail || selectedEmail
                    if (msg) void openReplyOrForward(msg, 'forward')
                  }}
                  onExpandReply={(text) => {
                    if (!selectedEmail) return
                    void openReplyOrForward(selectedEmail, 'reply', text)
                  }}
                  onSendInlineReply={handleSendInlineReply}
                  onExpandInlineReply={handleExpandInlineReply}
                  defaultReplySignatureHtml={defaultReplySignatureHtml}
                  calendarEvents={calendarEvents}
                  onRespondMeetingInvite={handleRespondMeetingInvite}
                  onJumpToEmail={(id) => void handleJumpToEmail(id)}
                  onSendReadReceipt={handleSendReadReceipt}
                  onDelete={handleDelete}
                  onRestore={handleRestore}
                  onArchive={handleArchive}
                  onRetrySend={
                    selectedEmail?.sendStatus === 'failed'
                      ? () => void handleRetrySendEmail(selectedEmail.id)
                      : undefined
                  }
                  onCancelScheduledSend={
                    selectedEmail?.sendStatus === 'scheduled'
                      ? () => void handleCancelScheduledSend(selectedEmail.id)
                      : undefined
                  }
                  onSnooze={
                    selectedEmail
                      ? (untilIso) => void handleSnoozeEmail(selectedEmail.id, untilIso)
                      : undefined
                  }
                  onUnsubscribe={
                    selectedEmail ? () => handleUnsubscribeEmail(selectedEmail.id) : undefined
                  }
                  onBlockSender={(senderEmail) => void handleBlockSender(senderEmail)}
                  onViewSource={
                    selectedEmail ? () => handleViewSource(selectedEmail.id) : undefined
                  }
                  onCycleFlag={
                    selectedEmail ? () => void handleCycleFlagEmail(selectedEmail.id) : undefined
                  }
                  onTogglePin={
                    selectedEmail ? () => void handleTogglePinEmail(selectedEmail.id) : undefined
                  }
                  onToggleCategory={
                    selectedEmail
                      ? (catId) => void handleToggleCategoryEmail(selectedEmail.id, catId)
                      : undefined
                  }
                  onOpenInNewWindow={
                    selectedEmailId
                      ? (targetId?: string) => handleOpenInNewWindow(targetId || selectedEmailId)
                      : undefined
                  }
                  onPrint={selectedEmailId ? () => handlePrintEmail(selectedEmailId) : undefined}
                  onSaveEml={selectedEmailId ? () => handleSaveEml(selectedEmailId) : undefined}
                  onCreateTask={(title) => void handleCreateTaskFromEmail(title)}
                  onCreateCalendar={(title) => void handleCreateCalendarFromEmail(title)}
                  customCategories={mailSettings.customCategories}
                  onRedirect={(msg, b) => handleRedirectEmail(msg, b)}
                  onMuteThread={
                    selectedEmail?.threadId
                      ? (muted) => void handleMuteThread(selectedEmail.threadId!, muted)
                      : undefined
                  }
                  onCleanUpThread={
                    selectedEmail?.threadId
                      ? () => void handleCleanUpThread(selectedEmail.threadId!)
                      : undefined
                  }
                  onSweepSender={
                    selectedEmail
                      ? (mode) => void handleSweepSender(selectedEmail.senderEmail, mode)
                      : undefined
                  }
                  onUpdateFollowUp={
                    selectedEmail
                      ? (patch) => void handleUpdateEmailMeta(selectedEmail.id, patch)
                      : undefined
                  }
                  onSaveToNote={
                    selectedEmail ? () => void handleCreateNoteFromEmail(selectedEmail.id) : undefined
                  }
                />
              )}
            </div>
          )}

          {activeRailTab === 'people' && (
            <PeopleView
              accounts={accounts}
              activeAccountId={activeAccountId}
              lastSyncTimeIso={lastSyncTimeIso}
              onSendEmailTo={handleSendEmailToContact}
              onOpenEmail={handleOpenEmailById}
            />
          )}

          {activeRailTab === 'calendar' && (
            <CalendarView
              activeAccountId={activeAccountId}
              accounts={visibleAccounts}
              onOpenEmail={handleOpenEmailById}
              onSendInviteEmail={(draft) => void executeActualSendDraft(draft)}
              refreshTick={calendarRefreshTick}
              secondaryTimeZone={mailSettings.secondaryTimeZone}
            />
          )}

          {activeRailTab === 'todo' && (
            <TodoView
              activeAccountId={activeAccountId}
              onOpenEmail={handleOpenEmailById}
              refreshTick={todoRefreshTick}
            />
          )}

          {activeRailTab === 'notes' && (
            <NotesView
              key={notesRefreshTick}
              onOpenEmailById={handleOpenEmailById}
            />
          )}
        </div>
      </div>

      {/* Outlook-style Live Send / Receive Status Bar */}
      <footer className="mail-statusbar" role="status" aria-live="polite">
        <div className="mail-statusbar-left">
          <span className="mail-statusbar-count">
            {filteredEmails.length} thư
            {activeFolder ? ` • ${STANDARD_FOLDER_LABELS[activeFolder.kind] ?? activeFolder.name}` : ''}
          </span>
          {pendingOpsCount > 0 && (
            <span className="mail-statusbar-queue">
              Đang chờ gửi: {pendingOpsCount}
            </span>
          )}
        </div>
        <div className="mail-statusbar-right">
          {(isSending || isSyncing) && (
            <span className="mail-statusbar-progress" aria-hidden="true">
              <span className="mail-statusbar-progress-bar" />
            </span>
          )}
          <button
            type="button"
            className={`mail-statusbar-state mail-statusbar-state-btn${
              workOffline
                ? ' is-offline'
                : syncErrorText
                  ? ' is-error'
                  : isSending || isSyncing
                    ? ' is-busy'
                    : ' is-ready'
            }`}
            onClick={() => setIsSyncModalOpen(true)}
            title="Nhấn để xem chi tiết Tiến trình Gửi / Nhận (Outlook Send/Receive Progress)"
          >
            <span className="mail-statusbar-dot" aria-hidden="true" />
            <span>{outlookStatusText}</span>
            {idleActive && !isSyncing && !isSending && (
              <span className="mail-statusbar-idle-pill">IDLE</span>
            )}
          </button>
          <button
            type="button"
            className="mail-statusbar-sync-btn"
            disabled={isSyncing || isSending || workOffline}
            onClick={() => void handleSyncNow()}
            title="Gửi / Nhận tất cả (F9)"
          >
            {isSending ? 'Đang gửi...' : isSyncing ? 'Đang đồng bộ...' : 'Gửi / Nhận'}
          </button>
        </div>
      </footer>

      {/* H2: OS File Import Toast (.ics / .vcf / .emltpl) */}
      {osFileToast && (
        <div role="status" className="mail-os-file-toast">
          <span>{osFileToast}</span>
          <button type="button" onClick={() => setOsFileToast(null)}>
            ✕
          </button>
        </div>
      )}

      {/* E2: Global Calendar Reminder Popup (Snooze / Dismiss) */}
      {dueReminders.length > 0 && (
        <aside className="mail-reminder-dock" role="alert" aria-label="Nhắc lịch họp sắp diễn ra">
          <div className="mail-reminder-header">
            <strong>🔔 Nhắc lịch ({dueReminders.length})</strong>
            <button
              type="button"
              onClick={() => setActiveRailTab('calendar')}
              className="mail-reminder-link"
            >
              Mở Lịch
            </button>
          </div>
          {dueReminders.slice(0, 3).map((ev) => (
            <div key={ev.id} className="mail-reminder-card">
              <div className="mail-reminder-title">{ev.title}</div>
              <div className="mail-reminder-time">
                {new Date(ev.startIso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                {ev.location ? ` • ${ev.location}` : ''}
              </div>
              <div className="mail-reminder-actions">
                <button type="button" onClick={() => void handleReminderAction(ev.id, 'snooze', 5)}>
                  Báo lại 5p
                </button>
                <button type="button" onClick={() => void handleReminderAction(ev.id, 'snooze', 15)}>
                  15p
                </button>
                <button type="button" onClick={() => void handleReminderAction(ev.id, 'snooze', 60)}>
                  1 giờ
                </button>
                <button
                  type="button"
                  className="is-dismiss"
                  onClick={() => void handleReminderAction(ev.id, 'dismiss')}
                >
                  Bỏ qua
                </button>
              </div>
            </div>
          ))}
        </aside>
      )}

      {/* Compose Email Modal */}
      <ComposeModal
        isOpen={isComposeOpen}
        accounts={accounts}
        initialDraftId={composeInitial.draftId}
        initialAccountId={composeInitial.accountId || activeAccount?.id}
        initialTo={composeInitial.to}
        initialCc={composeInitial.cc}
        initialBcc={composeInitial.bcc}
        initialSubject={composeInitial.subject}
        initialBody={composeInitial.body}
        initialBodyHtml={composeInitial.bodyHtml}
        initialAttachments={composeInitial.attachments}
        initialPriority={composeInitial.priority}
        initialRequestReadReceipt={composeInitial.requestReadReceipt}
        signatures={signatures}
        signatureDefaults={mailSettings.signatureDefaults}
        sendAsAliases={mailSettings.sendAsAliases}
        autoCorrectRules={mailSettings.autoCorrectRules}
        onOpenSignatureManager={() => handleOpenSettingsSection('signatures')}
        onDraftSaved={(draftId, silent) => void handleDraftSaved(draftId, silent)}
        onDraftDiscarded={(draftId) => void handleDraftDiscarded(draftId)}
        onClose={() => setIsComposeOpen(false)}
        onSend={(draft) =>
          handleSendDraft({
            ...draft,
            sourceEmailId: composeInitial.sourceEmailId,
            sourceAction: composeInitial.sourceAction,
          })
        }
      />

      {/* D1: Modal chọn thư mục đích cho thao tác Di chuyển hàng loạt */}
      {batchMoveIds && batchMoveIds.length > 0 && (
        <div
          className="mail-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Di chuyển nhiều thư vào thư mục"
          onClick={() => setBatchMoveIds(null)}
        >
          <div className="mail-batch-move-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="mail-batch-move-header">
              <strong>Di chuyển {batchMoveIds.length} thư tới thư mục</strong>
              <button
                type="button"
                className="mail-batch-move-close"
                onClick={() => setBatchMoveIds(null)}
              >
                ✕
              </button>
            </div>
            <div className="mail-batch-move-list">
              {folders
                .filter((f) => f.accountId !== 'all_accounts' && f.id !== activeFolderId)
                .map((f) => {
                  const acc = accounts.find((a) => a.id === f.accountId)
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className="mail-batch-move-item"
                      onClick={() => {
                        const ids = batchMoveIds
                        setBatchMoveIds(null)
                        void handleDropEmailsToFolder(ids, f.id, f.accountId)
                      }}
                    >
                      <span>{STANDARD_FOLDER_LABELS[f.kind] ?? f.name}</span>
                      {acc && <small>{acc.email}</small>}
                    </button>
                  )
                })}
            </div>
          </div>
        </div>
      )}

      {/* Outlook Send / Receive Progress Detail Modal */}
      <SyncStatusModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        accounts={accounts}
        syncStatus={syncStatusState}
        syncProgress={syncProgress}
        syncLogs={syncLogs}
        accountTaskStates={accountTaskStates}
        workOffline={workOffline}
        autoCloseOnComplete={autoCloseSyncModal}
        onToggleAutoClose={handleToggleAutoCloseSyncModal}
        onSyncNow={() => void handleSyncNow()}
        onToggleWorkOffline={() => void handleToggleWorkOffline()}
        onClearLogs={() => setSyncLogs([])}
      />

      {/* Import & Export / Exchange → IMAP Migration Wizard Modal */}
      <ImportExportModal
        isOpen={isImportExportOpen}
        initialTab={importExportTab}
        accounts={accounts}
        activeAccountId={activeAccount?.id}
        onClose={() => setIsImportExportOpen(false)}
        onMigrationCompleted={async () => {
          await handleAccountsUpdated()
          await refreshFolderCounts()
          if (window.vuaMail && activeFolderId) {
            const categoryFilter =
              categoryTab === 'primary' ? 'focused' : categoryTab === 'all' ? undefined : 'other'
            const list = await window.vuaMail.getEmails(activeFolderId, categoryFilter)
            setEmails(list)
          }
        }}
        onImportEml={async (parsed) => {
          if (!window.vuaMail || !activeAccount) return
          await window.vuaMail.sendEmail({
            accountId: activeAccount.id,
            to: [parsed.from?.address || 'imported@local'],
            subject: `[Imported] ${parsed.subject || '(No subject)'}`,
            bodyHtml: parsed.htmlBody || `<pre>${parsed.textBody || ''}</pre>`,
          })
          const list = await window.vuaMail.getEmails(
            activeFolderId,
            categoryTab === 'primary' ? 'focused' : 'other',
          )
          setEmails(list)
        }}
      />

      {/* Outlook Rules & Filters Manager Modal */}
      <RulesModal
        isOpen={isRulesOpen}
        rules={rules}
        onClose={() => setIsRulesOpen(false)}
        onSaveRules={(newRules) => {
          setRules(newRules)
        }}
        onRunRulesNow={(rulesToRun) => {
          // Execute rules immediately on currently loaded emails (Outlook Parity)
          setEmails((prev) =>
            prev.map((email) => {
              const updated = { ...email }
              for (const rule of rulesToRun) {
                if (!rule.enabled) continue
                const condMatches = rule.conditions.map((cond) => {
                  let fieldVal = ''
                  if (cond.field === 'from') fieldVal = `${email.senderName} ${email.senderEmail}`
                  else if (cond.field === 'to') fieldVal = email.senderEmail
                  else if (cond.field === 'subject') fieldVal = email.subject
                  else if (cond.field === 'body') fieldVal = email.snippet
                  else if (cond.field === 'hasAttachments')
                    return email.hasAttachments === Boolean(cond.value)

                  const sVal = String(cond.value).toLowerCase()
                  const fVal = fieldVal.toLowerCase()
                  if (cond.operator === 'contains') return fVal.includes(sVal)
                  if (cond.operator === 'equals') return fVal === sVal
                  if (cond.operator === 'startsWith') return fVal.startsWith(sVal)
                  if (cond.operator === 'endsWith') return fVal.endsWith(sVal)
                  return false
                })

                const isMatch = rule.matchAllConditions
                  ? condMatches.every(Boolean)
                  : condMatches.some(Boolean)

                if (isMatch) {
                  for (const act of rule.actions) {
                    if (act.type === 'markAsStarred') updated.isStarred = true
                    if (act.type === 'markAsRead') updated.isRead = true
                    if (act.type === 'applyLabel') updated.category = 'focused'
                  }
                }
              }
              return updated
            }),
          )
        }}
      />

      {/* Profile & Account Settings Modal (Opened from Top-Right Account Trigger) */}
      {isProfileModalOpen && (
        <div className="modal-overlay" onClick={() => setIsProfileModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <ProfileView
              accounts={accounts}
              activeAccountId={activeAccountId}
              initialTab={profileInitialTab}
              onAccountsUpdated={handleAccountsUpdated}
              onSelectAccount={handleSelectAccount}
              onOpenImportExport={() => {
                setIsProfileModalOpen(false)
                setIsImportExportOpen(true)
              }}
              onClose={() => setIsProfileModalOpen(false)}
            />
          </div>
        </div>
      )}

      {/* In-App Email Reading Popup (nằm gọn trong cửa sổ VuaOffice, không out full màn hình ra ngoài) */}
      {popoutEmailId && (
        <PopoutEmailWindow
          emailId={popoutEmailId}
          onClose={() => setPopoutEmailId(null)}
          onEmailMutated={() => {
            void reloadCurrentFolderEmails()
            void refreshFolderCounts()
          }}
        />
      )}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        accounts={accounts}
        activeAccountId={activeAccountId}
        onAccountsUpdated={handleAccountsUpdated}
        initialSection={settingsInitialSection}
        folders={folders}
        onSettingsUpdated={(next) => setMailSettings(next)}
        onSignaturesUpdated={(next) => setSignatures(next)}
        onOpenExchangeMigration={() => {
          setIsSettingsOpen(false)
          setImportExportTab('exchange')
          setIsImportExportOpen(true)
        }}
      />
    </div>
  )
}
