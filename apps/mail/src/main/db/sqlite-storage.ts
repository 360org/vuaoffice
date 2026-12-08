import * as electron from 'electron'
const app = (electron as any)?.app || (electron as any)?.default?.app
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  buildSmtpResolver,
  resolveInlineCidImages,
  sanitizeAddressList,
  sanitizeSingleAddress,
  stripHtmlToText,
} from '@genoffice/mail-engine'
import type {
  BrainFactCategory,
  BrainIdentity,
  BrainProfile,
  CalendarEvent,
  CalendarFeed,
  ChangeDataLocationResult,
  ContactGroup,
  ContactInfo,
  ContactInteractionHistory,
  EmailAccount,
  EmailAttachment,
  EmailBody,
  EmailMessage,
  EmailMetaPatch,
  EmailPriority,
  EmailSendStatus,
  EmailSensitivity,
  FolderKind,
  ListUnsubscribeInfo,
  MailAppSettings,
  MailDataLocationInfo,
  MailboxSanitizeReport,
  MailFolder,
  MailFolderSizeStat,
  MailNote,
  MailRule,
  MailSecurityMode,
  MailSignature,
  MailStorageStats,
  QuickStep,
  RepairDbResult,
  SmartSearchFolder,
  TodoItem,
  UpdateAccountInput,
} from '../../shared/types'
import {
  computeNextTodoRecurrence,
  findRedundantEmailsInThread,
} from '../../shared/mail-batch24-utils'
import type { RemoteImapFolder } from '../network/mail-protocol-client'
import { NativeMailSqliteEngine } from './sqlite-engine'
import {
  analyzeAccountBrain,
  evaluateMailRule,
  isSenderBlocked,
  parseIcsEvents,
} from '../utils/mail-intelligence'

interface OpQueueItem {
  id: string
  opType: string
  emailId: string
  payloadJson: string
  status: 'pending' | 'completed' | 'failed'
  createdAt: number
  retryCount?: number
  lastError?: string
}

interface MailStoreData {
  accounts: EmailAccount[]
  folders: MailFolder[]
  emails: EmailMessage[]
  bodies: Record<string, EmailBody>
  opQueue: OpQueueItem[]
  contacts: ContactInfo[]
  contactGroups?: ContactGroup[]
  deletedContactKeys?: string[]
  mailSettings?: MailAppSettings
  signatures?: MailSignature[]
  blockedSenders?: string[]
  mailRules?: MailRule[]
  quickSteps?: QuickStep[]
  brainProfiles?: Record<string, BrainProfile>
  calendarEvents?: CalendarEvent[]
  calendarFeeds?: CalendarFeed[]
  todos?: TodoItem[]
  dismissedFlaggedTodoEmailIds?: string[]
  /** Batch 2.4: Smart Folders, Muted Thread Keys & Notes */
  smartFolders?: SmartSearchFolder[]
  mutedThreadKeys?: string[]
  notes?: MailNote[]
}

const DEFAULT_MAIL_SETTINGS: MailAppSettings = {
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
  spamFilterLevel: 'standard',
  defaultComposeFont: 'Segoe UI',
  defaultFontSize: '14px',
  workOffline: false,
}

const DEFAULT_QUICK_STEPS: QuickStep[] = [
  {
    id: 'qs_archive_read',
    name: 'Lưu trữ & Đánh dấu đã đọc',
    shortcut: 'Ctrl+Shift+1',
    actions: [{ type: 'mark_read' }, { type: 'archive' }],
  },
  {
    id: 'qs_flag_important',
    name: 'Gắn cờ & Nhãn Quan trọng',
    shortcut: 'Ctrl+Shift+2',
    actions: [{ type: 'flag' }, { type: 'category', categoryId: 'important' }],
  },
  {
    id: 'qs_junk_read',
    name: 'Đánh dấu đã đọc & Chuyển Thư rác',
    shortcut: 'Ctrl+Shift+3',
    actions: [{ type: 'mark_read' }, { type: 'junk' }],
  },
]

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.vn',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
])

function parseAddressEntry(raw: string): { email: string; name?: string } | null {
  const sanitized = sanitizeSingleAddress(String(raw || '').trim())
  if (sanitized.status === 'valid' && sanitized.address) {
    const email = sanitized.address.address.toLowerCase()
    if (!isValidEmailAddress(email)) return null
    const name =
      sanitized.address.name && sanitized.address.name.toLowerCase() !== email
        ? sanitized.address.name
        : undefined
    return { email, name }
  }
  return null
}

function isSystemDaemonEmail(email: string): boolean {
  const local = email.split('@')[0]?.toLowerCase() || ''
  return local === 'mailer-daemon' || local === 'postmaster'
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && !email.endsWith('@domain')
}

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] || email
  return local
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim()
}

function inferCompanyFromEmail(email: string): string | undefined {
  const domain = email.split('@')[1]?.toLowerCase()
  if (!domain || CONSUMER_EMAIL_DOMAINS.has(domain)) return undefined
  const label = domain.split('.')[0]
  if (!label || label.length < 2) return undefined
  return label.toUpperCase() === '360' ? '360 CORP' : domain
}

interface StandardFolderSpec {
  kind: Exclude<FolderKind, 'custom'>
  name: string
  iconName: string
  isFavorite: boolean
}

const STANDARD_FOLDERS: ReadonlyArray<StandardFolderSpec> = [
  { kind: 'inbox', name: 'Inbox', iconName: 'Inbox', isFavorite: true },
  { kind: 'outbox', name: 'Outbox', iconName: 'Outbox', isFavorite: true },
  { kind: 'drafts', name: 'Drafts', iconName: 'Drafts', isFavorite: true },
  { kind: 'sent', name: 'Sent Items', iconName: 'Send', isFavorite: true },
  { kind: 'junk', name: 'Junk Email', iconName: 'Junk', isFavorite: false },
  { kind: 'archive', name: 'Archive', iconName: 'Archive', isFavorite: false },
  { kind: 'trash', name: 'Deleted Items', iconName: 'Delete', isFavorite: false },
]

const STANDARD_FOLDER_ORDER: Record<FolderKind, number> = {
  inbox: 0,
  outbox: 1,
  drafts: 2,
  sent: 3,
  junk: 4,
  archive: 5,
  trash: 6,
  custom: 7,
}

const DATA_LOCATION_CONFIG_FILENAME = 'vua-mail-data-location.json'

function readConfiguredDataDir(configFilePath: string): string | null {
  try {
    if (!fs.existsSync(configFilePath)) return null
    const parsed = JSON.parse(fs.readFileSync(configFilePath, 'utf8'))
    const raw = typeof parsed?.dataDir === 'string' ? parsed.dataDir.trim() : ''
    if (!raw || !path.isAbsolute(raw)) return null
    return path.resolve(raw)
  } catch {
    return null
  }
}

function writeConfiguredDataDir(configFilePath: string, dataDir: string | null): void {
  const dir = path.dirname(configFilePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  if (!dataDir) {
    if (fs.existsSync(configFilePath)) {
      fs.unlinkSync(configFilePath)
    }
    return
  }
  fs.writeFileSync(
    configFilePath,
    JSON.stringify({ dataDir: path.resolve(dataDir), updatedAtIso: new Date().toISOString() }, null, 2),
    'utf8',
  )
}

// ponytail: dùng node:sqlite WAL + FTS5 tích hợp sẵn trong Electron 43 / Node 22+, fallback JSON nếu runtime cũ
export class SQLiteMailStorage {
  private readonly defaultDir: string
  private readonly locationConfigPath: string
  private readonly isExplicitCustomConstructorPath: boolean
  private currentDir: string
  private filePath: string
  private sqliteEngine: NativeMailSqliteEngine
  private data: MailStoreData
  private ephemeralEmails = new Map<string, EmailMessage>()
  private ephemeralBodies = new Map<string, EmailBody>()

  constructor(customPath?: string) {
    this.defaultDir = path.resolve(
      customPath ??
        (typeof app !== 'undefined' && app && typeof app.getPath === 'function'
          ? app.getPath('userData')
          : '/tmp'),
    )
    this.isExplicitCustomConstructorPath = Boolean(customPath)
    this.locationConfigPath = path.join(this.defaultDir, DATA_LOCATION_CONFIG_FILENAME)
    const configuredDir = readConfiguredDataDir(this.locationConfigPath)
    let activeDir = this.defaultDir
    if (configuredDir) {
      try {
        if (fs.existsSync(configuredDir) && fs.statSync(configuredDir).isDirectory()) {
          fs.accessSync(configuredDir, fs.constants.R_OK | fs.constants.W_OK)
          activeDir = configuredDir
        }
      } catch {
        // Nếu ổ đĩa ngoài tạm thời ngắt kết nối hoặc không ghi được → fallback an toàn về thư mục mặc định
        activeDir = this.defaultDir
      }
    }
    if (!fs.existsSync(activeDir)) {
      fs.mkdirSync(activeDir, { recursive: true })
    }
    this.currentDir = activeDir
    this.filePath = path.join(activeDir, 'mail-local-store.json')
    this.sqliteEngine = new NativeMailSqliteEngine(activeDir)
    const { data, migratedFromJson } = this.loadData()
    this.data = data
    // Only seed initial default account/folders if storage is completely pristine and empty
    if (this.data.accounts.length === 0 && this.data.folders.length === 0) {
      this.seedDemoData()
    }
    this.ensureStandardFolders()
    this.sanitizeCachedSnippets()
    this.syncContactsFromEmails()
    if (
      migratedFromJson ||
      (this.sqliteEngine.engine === 'sqlite_wal_fts5' &&
        this.data.emails.length > 0 &&
        this.sqliteEngine.getFtsIndexedCount() === 0)
    ) {
      // Tách tệp đính kèm lớn khi migrate lần đầu & xây dựng chỉ mục FTS5
      for (const email of this.data.emails) {
        if (email.attachments && email.attachments.length > 0) {
          email.attachments = this.sqliteEngine.offloadAttachments(email.attachments)
        }
      }
      this.sqliteEngine.rebuildFtsIndex(this.data.emails, this.data.bodies)
      this.persist()
    }
  }

  close(): void {
    this.sqliteEngine.close()
  }

  getDataLocationInfo(): MailDataLocationInfo {
    const isCustom = path.resolve(this.currentDir) !== path.resolve(this.defaultDir)
    return {
      currentDir: this.currentDir,
      defaultDir: this.defaultDir,
      isCustom,
      dbPath: this.sqliteEngine.dbPath,
      attachmentsDir: this.sqliteEngine.attachmentsDir,
      configFilePath: this.locationConfigPath,
    }
  }

  /**
   * Ánh xạ / Di chuyển thư mục lưu trữ Data File (chuẩn Outlook Data Files).
   * - `migrate`: flush WAL + sao chép an toàn toàn bộ DB + attachments sang thư mục mới và chuyển hướng sử dụng ngay.
   * - `attach`: kết nối trực tiếp vào thư mục Data File sẵn có (VD: trên ổ đĩa ngoài / phân vùng dữ liệu khác).
   */
  relocateDataDir(
    targetDirRaw: string,
    mode: 'migrate' | 'attach' = 'migrate',
  ): ChangeDataLocationResult {
    const trimmed = String(targetDirRaw || '').trim()
    if (!trimmed || !path.isAbsolute(trimmed)) {
      return { ok: false, error: 'Đường dẫn thư mục lưu trữ phải là đường dẫn tuyệt đối hợp lệ.' }
    }
    const targetDir = path.resolve(trimmed)
    const prevDir = path.resolve(this.currentDir)
    if (targetDir === prevDir) {
      return { ok: true, location: this.getDataLocationInfo(), migratedFiles: 0 }
    }

    try {
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true })
      }
      fs.accessSync(targetDir, fs.constants.R_OK | fs.constants.W_OK)
    } catch (err: any) {
      return {
        ok: false,
        error: `Không có quyền ghi vào thư mục đích (${targetDir}): ${err?.message || 'Permission denied'}`,
      }
    }

    let migratedFiles = 0
    try {
      if (mode === 'migrate') {
        // Flush toàn bộ thay đổi hiện hành và đóng WAL sạch sẽ trước khi copy
        this.persist()
        const oldDbPath = this.sqliteEngine.dbPath
        const oldJsonPath = this.filePath
        const oldAttachmentsDir = this.sqliteEngine.attachmentsDir
        this.sqliteEngine.close()

        const newDbPath = path.join(targetDir, 'vuamail-local.sqlite')
        const newJsonPath = path.join(targetDir, 'mail-local-store.json')
        const newAttachmentsDir = path.join(targetDir, 'mail-attachments')
        if (!fs.existsSync(newAttachmentsDir)) {
          fs.mkdirSync(newAttachmentsDir, { recursive: true })
        }

        if (fs.existsSync(oldDbPath)) {
          fs.copyFileSync(oldDbPath, newDbPath)
          migratedFiles++
        }
        if (fs.existsSync(oldJsonPath)) {
          fs.copyFileSync(oldJsonPath, newJsonPath)
          migratedFiles++
        }
        if (fs.existsSync(oldAttachmentsDir)) {
          for (const entry of fs.readdirSync(oldAttachmentsDir)) {
            const srcFile = path.join(oldAttachmentsDir, entry)
            const dstFile = path.join(newAttachmentsDir, entry)
            try {
              if (fs.statSync(srcFile).isFile()) {
                fs.copyFileSync(srcFile, dstFile)
                migratedFiles++
              }
            } catch {}
          }
        }

        // Cập nhật đường dẫn diskPath trong metadata đính kèm sang thư mục mới
        for (const email of this.data.emails) {
          for (const att of email.attachments || []) {
            if (att.diskPath && att.diskPath.startsWith(oldAttachmentsDir)) {
              att.diskPath = path.join(newAttachmentsDir, path.basename(att.diskPath))
            }
          }
        }

        this.currentDir = targetDir
        this.filePath = newJsonPath
        this.sqliteEngine = new NativeMailSqliteEngine(targetDir)
        this.persist()
        if (this.sqliteEngine.engine === 'sqlite_wal_fts5' && this.data.emails.length > 0) {
          this.sqliteEngine.rebuildFtsIndex(this.data.emails, this.data.bodies)
        }
      } else {
        // Chế độ attach: trỏ thẳng sang kho Data File có sẵn ở targetDir
        this.persist()
        this.sqliteEngine.close()
        this.currentDir = targetDir
        this.filePath = path.join(targetDir, 'mail-local-store.json')
        this.sqliteEngine = new NativeMailSqliteEngine(targetDir)
        const { data } = this.loadData()
        this.data = data
        this.ensureStandardFolders()
      }

      const isBackToDefault = path.resolve(targetDir) === path.resolve(this.defaultDir)
      writeConfiguredDataDir(this.locationConfigPath, isBackToDefault ? null : targetDir)

      return {
        ok: true,
        location: this.getDataLocationInfo(),
        migratedFiles,
      }
    } catch (err: any) {
      // Đảm bảo engine luôn mở lại an toàn nếu có lỗi
      try {
        this.sqliteEngine = new NativeMailSqliteEngine(this.currentDir)
      } catch {}
      return {
        ok: false,
        error: err?.message || 'Không thể chuyển đổi thư mục lưu trữ Data File.',
      }
    }
  }

  resetDataLocation(mode: 'migrate' | 'attach' = 'migrate'): ChangeDataLocationResult {
    return this.relocateDataDir(this.defaultDir, mode)
  }

  private parseStoreJson(raw: string): MailStoreData {
    const parsed = JSON.parse(raw)
    return {
      accounts: parsed.accounts || [],
      folders: parsed.folders || [],
      emails: parsed.emails || [],
      bodies: parsed.bodies || {},
      opQueue: parsed.opQueue || [],
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      deletedContactKeys: Array.isArray(parsed.deletedContactKeys)
        ? parsed.deletedContactKeys
        : [],
      mailSettings: { ...DEFAULT_MAIL_SETTINGS, ...(parsed.mailSettings || {}) },
      signatures: Array.isArray(parsed.signatures) ? parsed.signatures : [],
      blockedSenders: Array.isArray(parsed.blockedSenders) ? parsed.blockedSenders : [],
      mailRules: Array.isArray(parsed.mailRules) ? parsed.mailRules : [],
      quickSteps:
        Array.isArray(parsed.quickSteps) && parsed.quickSteps.length > 0
          ? parsed.quickSteps
          : [...DEFAULT_QUICK_STEPS],
      brainProfiles:
        parsed.brainProfiles && typeof parsed.brainProfiles === 'object'
          ? parsed.brainProfiles
          : {},
      calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : [],
      calendarFeeds: Array.isArray(parsed.calendarFeeds) ? parsed.calendarFeeds : [],
      todos: Array.isArray(parsed.todos) ? parsed.todos : [],
      dismissedFlaggedTodoEmailIds: Array.isArray(parsed.dismissedFlaggedTodoEmailIds)
        ? parsed.dismissedFlaggedTodoEmailIds
        : [],
    }
  }

  private loadData(): { data: MailStoreData; migratedFromJson: boolean } {
    // 1. Ưu tiên đọc từ SQLite WAL nếu đã có dữ liệu
    const sqliteRaw = this.sqliteEngine.readSnapshot()
    if (sqliteRaw) {
      try {
        return { data: this.parseStoreJson(sqliteRaw), migratedFromJson: false }
      } catch {
        // Thử đọc lại từ JSON cũ nếu snapshot hỏng
      }
    }
    // 2. Migrate 1 lần từ mail-local-store.json cũ (nếu có) sang SQLite WAL
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8')
        return {
          data: this.parseStoreJson(raw),
          migratedFromJson: this.sqliteEngine.engine === 'sqlite_wal_fts5',
        }
      } catch {
        // Fallback to empty on read error
      }
    }
    return {
      migratedFromJson: false,
      data: {
        accounts: [],
        folders: [],
        emails: [],
        bodies: {},
        opQueue: [],
        contacts: [],
        deletedContactKeys: [],
        mailSettings: { ...DEFAULT_MAIL_SETTINGS },
        signatures: [],
        blockedSenders: [],
        mailRules: [],
        quickSteps: [...DEFAULT_QUICK_STEPS],
        brainProfiles: {},
        calendarEvents: [],
        calendarFeeds: [],
        todos: [],
        dismissedFlaggedTodoEmailIds: [],
      },
    }
  }

  private persist(): void {
    try {
      const json = JSON.stringify(this.data)
      if (this.sqliteEngine.engine === 'sqlite_wal_fts5') {
        const ok = this.sqliteEngine.writeSnapshot(json)
        if (ok) return
      }
      const tempPath = `${this.filePath}.tmp.${Date.now()}`
      fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf8')
      fs.renameSync(tempPath, this.filePath)
    } catch {
      // Non-fatal write failure
    }
  }

  hydrateAttachment(att: EmailAttachment): EmailAttachment {
    return this.sqliteEngine.hydrateAttachment(att)
  }

  private isImapSyncAccount(accountId: string): boolean {
    const acc = this.data.accounts.find((a) => a.id === accountId)
    if (!acc || acc.incomingProtocol === 'pop3') return false
    return Boolean(acc.imapHost || acc.provider === 'google' || acc.provider === 'microsoft')
  }

  resolveRemoteMailbox(folderId: string): string {
    const folder = this.data.folders.find((f) => f.id === folderId)
    if (!folder) return 'INBOX'
    if (folder.remotePath) return folder.remotePath
    switch (folder.kind) {
      case 'inbox':
        return 'INBOX'
      case 'sent':
        return 'Sent'
      case 'drafts':
        return 'Drafts'
      case 'trash':
        return 'Trash'
      case 'junk':
        return 'Junk'
      case 'archive':
        return 'Archive'
      default:
        return folder.name || 'INBOX'
    }
  }

  private seedDemoData(): void {
    const accountId = 'acc_primary'
    const accountId2 = 'acc_secondary'
    const now = Date.now()

    this.data.accounts = [
      {
        id: accountId,
        email: 'chau.le@360.org.vn',
        name: 'Châu Lê (360 CORP)',
        provider: 'google',
        isDefault: true,
      },
      {
        id: accountId2,
        email: 'ceo@vuahethong.com',
        name: 'Châu Lê (Vua Hệ Thống)',
        provider: 'microsoft',
        isDefault: false,
      },
    ]

    this.data.folders = [
      {
        id: 'f_inbox',
        accountId,
        name: 'Inbox',
        kind: 'inbox',
        iconName: 'Inbox',
        unreadCount: 2,
        totalCount: 12,
        isFavorite: true,
      },
      {
        id: 'f_drafts',
        accountId,
        name: 'Drafts',
        kind: 'drafts',
        iconName: 'Drafts',
        unreadCount: 0,
        totalCount: 1,
        isFavorite: true,
      },
      {
        id: 'f_sent',
        accountId,
        name: 'Sent Items',
        kind: 'sent',
        iconName: 'Send',
        unreadCount: 0,
        totalCount: 2,
        isFavorite: true,
      },
      {
        id: 'f_archive',
        accountId,
        name: 'Archive',
        kind: 'archive',
        iconName: 'Archive',
        unreadCount: 0,
        totalCount: 1,
        isFavorite: false,
      },
      {
        id: 'f_trash',
        accountId,
        name: 'Deleted Items',
        kind: 'trash',
        iconName: 'Delete',
        unreadCount: 0,
        totalCount: 1,
        isFavorite: false,
      },

      {
        id: 'f2_inbox',
        accountId: accountId2,
        name: 'Inbox',
        kind: 'inbox',
        iconName: 'Inbox',
        unreadCount: 1,
        totalCount: 2,
        isFavorite: true,
      },
      {
        id: 'f2_sent',
        accountId: accountId2,
        name: 'Sent Items',
        kind: 'sent',
        iconName: 'Send',
        unreadCount: 0,
        totalCount: 1,
        isFavorite: false,
      },
      {
        id: 'f2_archive',
        accountId: accountId2,
        name: 'Archive',
        kind: 'archive',
        iconName: 'Archive',
        unreadCount: 0,
        totalCount: 1,
        isFavorite: false,
      },
    ]

    const demoEmails: EmailMessage[] = [
      // Account 1 - Inbox
      {
        id: 'msg_1',
        accountId,
        folderId: 'f_inbox',
        senderName: '360 CORP Engineering',
        senderEmail: 'support@360.org.vn',
        recipientEmails: ['chau.le@360.org.vn'],
        subject: 'Chào mừng Sếp đến với GenOffice Mail trong hệ sinh thái GenOffice Suite',
        snippet:
          'GenOffice Mail tích hợp AI Smart Summary, Smart Reply và Offline SQLite Sync hoàn toàn mới...',
        dateIso: new Date(now - 1000 * 60 * 15).toISOString(),
        isRead: false,
        isStarred: true,
        category: 'focused',
        hasAttachments: false,
      },
      {
        id: 'msg_2',
        accountId,
        folderId: 'f_inbox',
        senderName: 'Genspark AI Agent',
        senderEmail: 'ai@vuahethong.com',
        recipientEmails: ['chau.le@360.org.vn'],
        subject: 'Báo cáo tổng kết tuần & Lịch họp rà soát tính năng mới',
        snippet:
          'AI Agent đã chuẩn bị xong báo cáo tuần cho toàn bộ module Docs, Sheets, Slides và Mail...',
        dateIso: new Date(now - 1000 * 60 * 60 * 2).toISOString(),
        isRead: false,
        isStarred: false,
        category: 'focused',
        hasAttachments: true,
        attachments: [
          {
            id: 'att_1',
            filename: 'Bao_cao_tong_ket_VuaOffice_T8.docx',
            sizeBytes: 245760,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
          {
            id: 'att_2',
            filename: 'Ke_hoach_trien_khai_GenOffice Mail_v0.7.pdf',
            sizeBytes: 524288,
            mimeType: 'application/pdf',
          },
        ],
      },
      {
        id: 'msg_3',
        accountId,
        folderId: 'f_inbox',
        senderName: 'GitHub Notifications',
        senderEmail: 'notifications@github.com',
        recipientEmails: ['chau.le@360.org.vn'],
        subject: '[genspark-ai/genoffice] Release v0.6.6 published successfully',
        snippet:
          'Branch main release v0.6.6 with updated updater URL is now live on releases page...',
        dateIso: new Date(now - 1000 * 60 * 60 * 24).toISOString(),
        isRead: true,
        isStarred: false,
        category: 'other',
        hasAttachments: false,
      },

      // Account 1 - Drafts
      {
        id: 'msg_draft_1',
        accountId,
        folderId: 'f_drafts',
        senderName: 'Châu Lê',
        senderEmail: 'chau.le@360.org.vn',
        recipientEmails: ['partners@microsoft.com'],
        subject: '[Bản nháp] Đề xuất hợp tác tích hợp định dạng Outlook PST vào GenOffice',
        snippet: 'Kính gửi đại diện Microsoft, chúng tôi gửi đề xuất hợp tác...',
        dateIso: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
        isRead: true,
        isStarred: false,
        category: 'focused',
        hasAttachments: false,
      },

      // Account 1 - Sent
      {
        id: 'msg_sent_1',
        accountId,
        folderId: 'f_sent',
        senderName: 'Châu Lê',
        senderEmail: 'chau.le@360.org.vn',
        recipientEmails: ['team@360.org.vn'],
        subject: 'Chỉ đạo hoàn thiện hệ thống GenOffice Mail chuẩn Fluent UI Outlook 365',
        snippet: 'Yêu cầu toàn bộ các bộ phận kiểm tra kỹ lưỡng các module trước khi phát hành...',
        dateIso: new Date(now - 1000 * 60 * 60 * 12).toISOString(),
        isRead: true,
        isStarred: true,
        category: 'focused',
        hasAttachments: false,
      },

      // Account 1 - Archive
      {
        id: 'msg_arch_1',
        accountId,
        folderId: 'f_archive',
        senderName: 'Hệ Thống CloudPanel',
        senderEmail: 'admin@cloudpanel.io',
        recipientEmails: ['chau.le@360.org.vn'],
        subject: 'Sao lưu định kỳ cơ sở dữ liệu hoàn tất thành công',
        snippet: 'Hệ thống đã tự động sao lưu an toàn toàn bộ dữ liệu vào lưu trữ offsite...',
        dateIso: new Date(now - 1000 * 60 * 60 * 72).toISOString(),
        isRead: true,
        isStarred: false,
        category: 'other',
        hasAttachments: false,
      },

      // Account 1 - Trash
      {
        id: 'msg_trash_1',
        accountId,
        folderId: 'f_trash',
        senderName: 'Newsletter Marketing',
        senderEmail: 'promo@marketing-digest.net',
        recipientEmails: ['chau.le@360.org.vn'],
        subject: 'Bản tin khuyến mãi công nghệ tuần 33',
        snippet: 'Tổng hợp các ưu đãi máy chủ đám mây trong tuần...',
        dateIso: new Date(now - 1000 * 60 * 60 * 96).toISOString(),
        isRead: true,
        isStarred: false,
        category: 'other',
        hasAttachments: false,
      },

      // Account 2 (Vua Hệ Thống) - Inbox
      {
        id: 'msg_f2_1',
        accountId: accountId2,
        folderId: 'f2_inbox',
        senderName: 'Vua Hệ Thống SaaS Server',
        senderEmail: 'saas-alert@vuahethong.com',
        recipientEmails: ['ceo@vuahethong.com'],
        subject: 'Thông báo triển khai cụm Kubernetes SaaS mới',
        snippet: 'Cụm cluster saas đã hoàn tất cấu hình và sẵn sàng tiếp nhận khách hàng mới...',
        dateIso: new Date(now - 1000 * 60 * 45).toISOString(),
        isRead: false,
        isStarred: true,
        category: 'focused',
        hasAttachments: false,
      },
    ]

    this.data.emails = demoEmails

    this.data.bodies = {
      msg_1: {
        emailId: 'msg_1',
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #242424;">
            <h2 style="color: #0078d4; margin-top: 0;">Chào mừng Sếp đến với GenOffice Mail — GenOffice Suite</h2>
            <p>Kính gửi Sếp Châu,</p>
            <p>Ứng dụng <strong>GenOffice Mail</strong> đã được nâng cấp toàn diện với kiến trúc hiện đại:</p>
            <ul>
              <li><strong>Local Engine</strong>: SQLite Storage siêu tốc, đồng bộ Op-Queue offline.</li>
              <li><strong>Giao diện Microsoft Outlook</strong>: Ribbon Fluent UI 3 cột chuẩn Microsoft 365.</li>
              <li><strong>Đa tài khoản & Cây thư mục</strong>: Hỗ trợ cây thư mục Accordion chuyển đổi tức thì.</li>
              <li><strong>Genspark AI</strong>: Hỗ trợ tóm tắt chuỗi thư và soạn thảo phản hồi tự động thông minh.</li>
              <li><strong>To-Do, Calendar & People</strong>: Đồng bộ hóa toàn bộ công việc, lịch biểu và danh bạ đối tác.</li>
            </ul>
            <p>Trân trọng,<br/><strong>360 CORP Engineering Team</strong></p>
          </div>
        `,
        plainText: 'Chào mừng Sếp đến với GenOffice Mail trong hệ sinh thái GenOffice Suite...',
      },
      msg_2: {
        emailId: 'msg_2',
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6;">
            <h3 style="margin-top: 0; color: #0078d4;">Báo cáo tuần & Tính năng mới</h3>
            <p>Chào Sếp Châu,</p>
            <p>AI Agent xin gửi Sếp báo cáo tổng kết tuần và các tài liệu đính kèm bên dưới:</p>
            <ul>
              <li><strong>Báo cáo tuần</strong>: File DOCX chi tiết tiến độ các module GenOffice.</li>
              <li><strong>Kế hoạch triển khai GenOffice Mail</strong>: File PDF lộ trình phát triển v0.7.0.</li>
            </ul>
            <p>Sếp có thể nhấn nút <strong>"Tóm tắt email này với Genspark AI"</strong> hoặc chọn phản hồi nhanh bên dưới nhé.</p>
          </div>
        `,
        plainText: 'Báo cáo tổng kết tuần & Lịch họp rà soát tính năng mới...',
      },
      msg_3: {
        emailId: 'msg_3',
        html: '<div style="font-family: sans-serif; line-height: 1.5;"><p>Release <strong>v0.6.6</strong> is live on GitHub Releases.</p><p>All binaries and auto-updater feeds are up-to-date.</p></div>',
        plainText: 'Release v0.6.6 is live on GitHub Releases.',
      },
      msg_draft_1: {
        emailId: 'msg_draft_1',
        html: '<div style="font-family: sans-serif; line-height: 1.6;"><p>Kính gửi Quý đại diện đối tác Microsoft,</p><p>Chúng tôi đề xuất phối hợp thử nghiệm khả năng tương thích chuẩn lưu trữ tệp .pst trong GenOffice Suite...</p></div>',
        plainText: 'Kính gửi Quý đại diện đối tác Microsoft...',
      },
      msg_sent_1: {
        emailId: 'msg_sent_1',
        html: '<div style="font-family: sans-serif; line-height: 1.6;"><p>Gửi toàn bộ đội ngũ kỹ thuật 360 CORP,</p><p>Yêu cầu hoàn tất kiểm thử trải nghiệm người dùng trên tất cả các tab Mail, People, Calendar và To-Do trước khi đóng gói bản release.</p><p>Trân trọng,<br/><strong>Châu Lê</strong></p></div>',
        plainText: 'Gửi toàn bộ đội ngũ kỹ thuật 360 CORP...',
      },
      msg_arch_1: {
        emailId: 'msg_arch_1',
        html: '<div style="font-family: sans-serif;"><p>Quá trình sao lưu định kỳ lúc 02:00 sáng đã hoàn tất không có cảnh báo nào.</p></div>',
        plainText: 'Quá trình sao lưu định kỳ lúc 02:00 sáng đã hoàn tất.',
      },
      msg_trash_1: {
        emailId: 'msg_trash_1',
        html: '<div style="font-family: sans-serif;"><p>Ưu đãi máy chủ Cloud tuần này giảm giá 20%...</p></div>',
        plainText: 'Ưu đãi máy chủ Cloud...',
      },
      msg_f2_1: {
        emailId: 'msg_f2_1',
        html: '<div style="font-family: sans-serif; line-height: 1.6;"><h3 style="color: #0078d4;">Cụm Kubernetes SaaS Vua Hệ Thống</h3><p>Kính gửi CEO,</p><p>Cụm máy chủ Kubernetes cho hệ thống Vua Hệ Thống đã hoàn tất đồng bộ và tự động scale pod ổn định.</p></div>',
        plainText: 'Thông báo triển khai cụm Kubernetes SaaS mới...',
      },
    }

    this.persist()
  }

  private isSeededDemoAccount(acc: EmailAccount): boolean {
    return (
      (acc.id === 'acc_primary' || acc.id === 'acc_secondary') &&
      !acc.imapHost &&
      !acc.smtpHost
    )
  }

  private hasRealDefaultAccount(): boolean {
    return this.data.accounts.some((a) => a.isDefault && !this.isSeededDemoAccount(a))
  }

  getAccounts(): EmailAccount[] {
    return [...this.data.accounts]
  }

  addAccount(account: {
    email: string
    name: string
    username?: string
    provider: 'google' | 'microsoft' | 'custom_imap'
    imapHost?: string
    imapPort?: number
    incomingSecurity?: MailSecurityMode
    smtpHost?: string
    smtpPort?: number
    smtpSecurity?: MailSecurityMode
    smtpUsername?: string
    allowSelfSignedCert?: boolean
    imapRootPath?: string
    pop3LeaveOnServer?: boolean
    pop3DeleteAfterDays?: number
    syncIntervalMinutes?: number
    outOfOfficeEnabled?: boolean
    outOfOfficeSubject?: string
    outOfOfficeBody?: string
    incomingProtocol?: 'imap' | 'pop3'
    password?: string
  }): EmailAccount {
    const id = `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    // Tự động đặt làm tài khoản mặc định nếu chưa có tài khoản thật nào đang là mặc định
    // (tránh việc acc_primary demo chưa cấu hình chiếm quyền mặc định khi gửi thư).
    const shouldPromoteDefault = !this.hasRealDefaultAccount()
    if (shouldPromoteDefault) {
      for (const existing of this.data.accounts) {
        existing.isDefault = false
      }
    }
    const newAcc: EmailAccount = {
      id,
      email: account.email,
      name: account.name || account.email.split('@')[0],
      ...(account.username ? { username: account.username } : {}),
      provider: account.provider || 'custom_imap',
      isDefault: shouldPromoteDefault,
      imapHost: account.imapHost,
      imapPort: account.imapPort,
      ...(account.incomingSecurity ? { incomingSecurity: account.incomingSecurity } : {}),
      smtpHost: account.smtpHost,
      smtpPort: account.smtpPort,
      ...(account.smtpSecurity ? { smtpSecurity: account.smtpSecurity } : {}),
      ...(account.smtpUsername ? { smtpUsername: account.smtpUsername } : {}),
      ...(account.allowSelfSignedCert !== undefined
        ? { allowSelfSignedCert: Boolean(account.allowSelfSignedCert) }
        : {}),
      ...(account.imapRootPath ? { imapRootPath: account.imapRootPath } : {}),
      ...(account.pop3LeaveOnServer !== undefined
        ? { pop3LeaveOnServer: Boolean(account.pop3LeaveOnServer) }
        : {}),
      ...(account.pop3DeleteAfterDays !== undefined
        ? { pop3DeleteAfterDays: account.pop3DeleteAfterDays }
        : {}),
      ...(account.syncIntervalMinutes !== undefined
        ? { syncIntervalMinutes: account.syncIntervalMinutes }
        : {}),
      ...(account.outOfOfficeEnabled !== undefined
        ? { outOfOfficeEnabled: Boolean(account.outOfOfficeEnabled) }
        : {}),
      ...(account.outOfOfficeSubject ? { outOfOfficeSubject: account.outOfOfficeSubject } : {}),
      ...(account.outOfOfficeBody ? { outOfOfficeBody: account.outOfOfficeBody } : {}),
      incomingProtocol: account.incomingProtocol,
    }

    this.data.accounts.push(newAcc)

    // Automatically create all standard folders (inbox, drafts, sent, junk, archive, trash)
    const defaultFolders: MailFolder[] = STANDARD_FOLDERS.map((spec) => ({
      id: `f_${id}_${spec.kind}`,
      accountId: id,
      name: spec.name,
      kind: spec.kind,
      iconName: spec.iconName,
      unreadCount: spec.kind === 'inbox' ? 1 : 0,
      totalCount: spec.kind === 'inbox' ? 1 : 0,
      isFavorite: spec.kind === 'inbox',
    }))

    this.data.folders.push(...defaultFolders)

    // Add a welcome email for newly added account
    const welcomeMsgId = `msg_${Date.now()}`
    this.data.emails.unshift({
      id: welcomeMsgId,
      accountId: id,
      folderId: `f_${id}_inbox`,
      senderName: 'GenOffice Mail Setup',
      senderEmail: 'mailer-daemon@360.org.vn',
      recipientEmails: [account.email],
      subject: `Kết nối tài khoản ${account.email} thành công`,
      snippet: `Tài khoản mail ${account.email} đã được cấu hình thành công với giao thức ${account.provider.toUpperCase()} trên GenOffice Mail...`,
      dateIso: new Date().toISOString(),
      isRead: false,
      isStarred: true,
      category: 'focused',
      hasAttachments: false,
    })

    this.data.bodies[welcomeMsgId] = {
      emailId: welcomeMsgId,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6;">
          <h3 style="color: #0078d4;">Cấu hình tài khoản ${account.email} hoàn tất</h3>
          <p>Kính gửi ${account.name || 'Người dùng'},</p>
          <p>Tài khoản email của bạn đã được kết nối thành công vào GenOffice Mail trong hệ sinh thái GenOffice Suite.</p>
          <ul>
            <li><strong>Email:</strong> ${account.email}</li>
            <li><strong>Nhà cung cấp:</strong> ${account.provider}</li>
            <li><strong>Đồng bộ Offline SQLite:</strong> Đã kích hoạt</li>
            <li><strong>Trình đọc tệp đính kèm:</strong> Tích hợp GenOffice Engine</li>
          </ul>
          <p>Chúc bạn có trải nghiệm làm việc hiệu quả và bảo mật tuyệt đối.</p>
        </div>
      `,
      plainText: `Cấu hình tài khoản ${account.email} hoàn tất thành công.`,
    }

    this.persist()
    return newAcc
  }

  updateAccount(accountId: string, patch: UpdateAccountInput): EmailAccount | null {
    const acc = this.data.accounts.find((a) => a.id === accountId)
    if (!acc) return null

    if (patch.email !== undefined) acc.email = patch.email.trim()
    if (patch.name !== undefined) acc.name = patch.name.trim() || acc.email.split('@')[0]
    if (patch.username !== undefined) {
      const u = patch.username.trim()
      if (u) acc.username = u
      else delete acc.username
    }
    if (patch.provider !== undefined) acc.provider = patch.provider
    if (patch.incomingProtocol !== undefined) acc.incomingProtocol = patch.incomingProtocol
    if (patch.imapHost !== undefined) acc.imapHost = patch.imapHost.trim() || undefined
    if (patch.imapPort !== undefined) acc.imapPort = patch.imapPort
    if (patch.incomingSecurity !== undefined) acc.incomingSecurity = patch.incomingSecurity
    if (patch.smtpHost !== undefined) acc.smtpHost = patch.smtpHost.trim() || undefined
    if (patch.smtpPort !== undefined) acc.smtpPort = patch.smtpPort
    if (patch.smtpSecurity !== undefined) acc.smtpSecurity = patch.smtpSecurity
    if (patch.smtpUsername !== undefined) {
      const su = patch.smtpUsername.trim()
      if (su) acc.smtpUsername = su
      else delete acc.smtpUsername
    }
    if (patch.allowSelfSignedCert !== undefined) {
      acc.allowSelfSignedCert = Boolean(patch.allowSelfSignedCert)
    }
    if (patch.imapRootPath !== undefined) {
      const rp = patch.imapRootPath.trim()
      if (rp) acc.imapRootPath = rp
      else delete acc.imapRootPath
    }
    if (patch.pop3LeaveOnServer !== undefined) {
      acc.pop3LeaveOnServer = Boolean(patch.pop3LeaveOnServer)
    }
    if (patch.pop3DeleteAfterDays !== undefined) {
      acc.pop3DeleteAfterDays = Math.max(0, Number(patch.pop3DeleteAfterDays) || 0)
    }
    if (patch.syncIntervalMinutes !== undefined) {
      acc.syncIntervalMinutes = Math.max(1, Number(patch.syncIntervalMinutes) || 5)
    }
    if (patch.autoReply !== undefined) {
      acc.autoReply = {
        enabled: Boolean(patch.autoReply.enabled),
        startIso: patch.autoReply.startIso || undefined,
        endIso: patch.autoReply.endIso || undefined,
        message: String(patch.autoReply.message || ''),
      }
    }

    if (!this.isSeededDemoAccount(acc) && !this.hasRealDefaultAccount()) {
      for (const existing of this.data.accounts) {
        existing.isDefault = existing.id === acc.id
      }
    }

    this.persist()
    return { ...acc }
  }

  removeAccount(accountId: string): boolean {
    const initialLen = this.data.accounts.length
    this.data.accounts = this.data.accounts.filter((a) => a.id !== accountId)
    this.data.folders = this.data.folders.filter((f) => f.accountId !== accountId)
    this.data.emails = this.data.emails.filter((e) => e.accountId !== accountId)
    this.data.contacts = this.data.contacts.filter((c) => c.accountId !== accountId)
    if (this.data.accounts.length > 0 && !this.data.accounts.some((a) => a.isDefault)) {
      this.data.accounts[0].isDefault = true
    }
    this.persist()
    return this.data.accounts.length < initialLen
  }

  setPrimaryAccount(accountId: string): boolean {
    let found = false
    this.data.accounts.forEach((a) => {
      if (a.id === accountId) {
        a.isDefault = true
        found = true
      } else {
        a.isDefault = false
      }
    })
    if (found) {
      this.persist()
    }
    return found
  }

  /**
   * Backfill any missing standard folders (notably `junk`) for existing persisted accounts
   * without overwriting existing folder IDs or user messages.
   */
  private sanitizeCachedSnippets(): void {
    const dirtyPattern =
      /\uFFFD|^this is a multipart message in mime format\.?|&(?:nbsp|amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);|<[^>]+>|@(?:media|import|font-face)\b|\{[^}]*(?:margin|padding|font-family|display)\s*:/i
    let changed = false
    for (const email of this.data.emails) {
      const body = this.data.bodies[email.id]
      let emailChanged = false

      // Tự động giải mã lại ảnh nội tuyến cid: trong cache cũ nếu tệp đính kèm có sẵn contentBase64
      if (body?.html && /cid:/i.test(body.html) && email.attachments && email.attachments.length > 0) {
        const consumed = new Set<number>()
        const resolvedHtml = resolveInlineCidImages(body.html, email.attachments, (idx) =>
          consumed.add(idx),
        )
        if (resolvedHtml !== body.html) {
          body.html = resolvedHtml
          emailChanged = true
        }
      }

      // Chữa lành cache cũ bị lỗi ký tự thay thế U+FFFD (từ email Outlook 16.0 xuất NBSP 0xA0 trong part UTF-8)
      if (body?.plainText && body.plainText.includes('\uFFFD')) {
        const cleanedPlain = body.plainText.replace(/[ \t]*\uFFFD+/g, ' ')
        if (cleanedPlain !== body.plainText) {
          body.plainText = cleanedPlain
          emailChanged = true
        }
      }

      const current = email.snippet || ''
      if (dirtyPattern.test(current)) {
        const cleaned =
          body?.html && !body.html.includes('\uFFFD')
            ? stripHtmlToText(body.html).slice(0, 160).trim()
            : stripHtmlToText(body?.plainText || current)
                .replace(/^this is a multipart message in mime format\.?\s*/i, '')
                .replace(/\uFFFD+/g, ' ')
                .replace(/\s+/g, ' ')
                .slice(0, 160)
                .trim()
        if (cleaned && cleaned !== current) {
          email.snippet = cleaned
          emailChanged = true
        }
      }

      if (emailChanged) {
        changed = true
        this.sqliteEngine.upsertFtsEmail(email, body)
      }
    }
    if (changed) {
      this.persist()
    }
  }

  /**
   * Kiểm tra xem email đã đồng bộ trước đây có bị ảnh hưởng bởi lỗi parser cũ
   * (snippet chứa preamble MIME hoặc còn ảnh cid: chưa được nội tuyến hoá) để tự làm mới khi sync lại.
   */
  private readonly refreshedEmailIds = new Set<string>()

  needsContentRefresh(emailId: string): boolean {
    if (this.refreshedEmailIds.has(emailId)) return false
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return false
    if (
      /^this is a multipart message in mime format/i.test((email.snippet || '').trim()) ||
      (email.snippet || '').includes('\uFFFD')
    ) {
      return true
    }
    const body = this.data.bodies[emailId]
    if (body?.plainText?.includes('\uFFFD') || body?.html?.includes('\uFFFD')) {
      return true
    }
    if (body?.html && /cid:/i.test(body.html)) {
      const hasInlineCidData = (email.attachments || []).some(
        (a) => Boolean(a.contentId) && Boolean(a.contentBase64 || a.diskPath),
      )
      if (!hasInlineCidData) return true
    }
    if (email.hasAttachments && email.attachments?.some((a) => !a.contentBase64 && !a.diskPath)) {
      return true
    }
    return false
  }

  /**
   * Trả về tập các IMAP UID của tài khoản đã lưu đầy đủ nội dung trong SQLite
   * để NativeImapClient bỏ qua không tải lại BODY.PEEK[] ở các chu kỳ đồng bộ kế tiếp.
   */
  getSyncedImapUids(accountId: string): Set<number> {
    const uids = new Set<number>()
    for (const email of this.data.emails) {
      if (
        email.accountId === accountId &&
        typeof email.imapUid === 'number' &&
        email.imapUid > 0 &&
        !this.needsContentRefresh(email.id)
      ) {
        uids.add(email.imapUid)
      }
    }
    return uids
  }

  /**
   * Cập nhật lại nội dung, snippet và tệp đính kèm của thư đã có mà vẫn giữ nguyên
   * thư mục hiện tại, trạng thái đọc/gắn sao và phân loại của người dùng.
   */
  refreshEmailContent(
    emailId: string,
    patch: {
      snippet: string
      bodyHtml: string
      plainText: string
      hasAttachments?: boolean
      attachments?: Array<{
        id: string
        filename: string
        mimeType: string
        sizeBytes: number
        contentBase64?: string
        contentId?: string
      }>
    },
  ): boolean {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return false
    this.refreshedEmailIds.add(emailId)
    email.snippet = patch.snippet
    email.hasAttachments = Boolean(patch.hasAttachments)
    email.attachments = this.sqliteEngine.offloadAttachments(patch.attachments)
    this.data.bodies[emailId] = {
      emailId,
      html: patch.bodyHtml,
      plainText: patch.plainText,
    }
    this.sqliteEngine.upsertFtsEmail(email, this.data.bodies[emailId])
    this.persist()
    return true
  }

  private ensureStandardFolders(): void {
    if (this.data.accounts.length === 0) return
    const existingIds = new Set(this.data.folders.map((f) => f.id))
    let changed = false

    for (const acc of this.data.accounts) {
      const accountKinds = new Set(
        this.data.folders.filter((f) => f.accountId === acc.id).map((f) => f.kind),
      )
      for (const spec of STANDARD_FOLDERS) {
        if (accountKinds.has(spec.kind)) continue
        let candidateId = `f_${acc.id}_${spec.kind}`
        if (existingIds.has(candidateId)) {
          candidateId = `f_${acc.id}_${spec.kind}_${Date.now()}`
        }
        existingIds.add(candidateId)
        this.data.folders.push({
          id: candidateId,
          accountId: acc.id,
          name: spec.name,
          kind: spec.kind,
          iconName: spec.iconName,
          unreadCount: 0,
          totalCount: 0,
          isFavorite: spec.isFavorite,
        })
        changed = true
      }
    }

    const deduped = this.deduplicateStandardFolders(false)
    if (changed || deduped) {
      this.persist()
    }
  }

  /**
   * Gộp các thư mục chuẩn bị nhân bản trong cùng một tài khoản (VD: server IMAP trả về
   * cả `INBOX.Sent` lẫn `Sent`, hoặc `Trash` lẫn `Deleted Items` cùng kind).
   * Di chuyển toàn bộ email về thư mục chuẩn chính để không mất dữ liệu.
   */
  private deduplicateStandardFolders(persistIfChanged = true): boolean {
    let changed = false
    const standardKinds = new Set<FolderKind>(STANDARD_FOLDERS.map((s) => s.kind))

    const emailCountByFolder = new Map<string, number>()
    for (const email of this.data.emails) {
      emailCountByFolder.set(email.folderId, (emailCountByFolder.get(email.folderId) || 0) + 1)
    }

    const groups = new Map<string, MailFolder[]>()
    for (const f of this.data.folders) {
      if (!standardKinds.has(f.kind)) continue
      const key = `${f.accountId}::${f.kind}`
      const list = groups.get(key)
      if (list) list.push(f)
      else groups.set(key, [f])
    }

    const removedIds = new Set<string>()
    for (const list of groups.values()) {
      if (list.length <= 1) continue
      // Chọn canonical: ưu tiên nhiều email nhất -> có specialUse chuẩn RFC 6154 -> id mặc định -> có remotePath
      const sorted = [...list].sort((a, b) => {
        const cntDiff = (emailCountByFolder.get(b.id) || 0) - (emailCountByFolder.get(a.id) || 0)
        if (cntDiff !== 0) return cntDiff
        const suDiff = Number(Boolean(b.specialUse)) - Number(Boolean(a.specialUse))
        if (suDiff !== 0) return suDiff
        const defaultId = `f_${a.accountId}_${a.kind}`
        const defDiff = Number(b.id === defaultId) - Number(a.id === defaultId)
        if (defDiff !== 0) return defDiff
        return Number(Boolean(b.remotePath)) - Number(Boolean(a.remotePath))
      })
      const canonical = sorted[0]
      for (let i = 1; i < sorted.length; i++) {
        const dup = sorted[i]
        if (!canonical.remotePath && dup.remotePath) canonical.remotePath = dup.remotePath
        if (!canonical.delimiter && dup.delimiter) canonical.delimiter = dup.delimiter
        if (!canonical.specialUse && dup.specialUse) canonical.specialUse = dup.specialUse
        if (dup.isFavorite) canonical.isFavorite = true
        for (const email of this.data.emails) {
          if (email.folderId === dup.id) {
            email.folderId = canonical.id
          }
          if (email.previousFolderId === dup.id) {
            email.previousFolderId = canonical.id
          }
        }
        removedIds.add(dup.id)
        changed = true
      }
    }

    if (removedIds.size > 0) {
      this.data.folders = this.data.folders.filter((f) => !removedIds.has(f.id))
    }
    if (changed && persistIfChanged) {
      this.persist()
    }
    return changed
  }

  getFolders(accountId: string): MailFolder[] {
    if (accountId === 'all_accounts') {
      // Unified aggregate folders across all accounts
      return STANDARD_FOLDERS.map(({ kind, name, iconName }) => {
        const matchingFolders = this.data.folders.filter((f) => f.kind === kind)
        const matchingFolderIds = new Set(matchingFolders.map((f) => f.id))
        const matchingEmails = this.data.emails.filter((e) => matchingFolderIds.has(e.folderId))
        const unreadCount = matchingEmails.filter((e) => !e.isRead).length
        const totalCount = matchingEmails.length

        return {
          id: `all_${kind}`,
          accountId: 'all_accounts',
          name,
          kind,
          iconName,
          unreadCount,
          totalCount,
          isFavorite:
            kind === 'inbox' ||
            kind === 'outbox' ||
            kind === 'drafts' ||
            kind === 'sent' ||
            kind === 'trash',
        }
      })
    }
    return this.data.folders
      .filter((f) => f.accountId === accountId)
      .map((f) => {
        const folderEmails = this.data.emails.filter((e) => e.folderId === f.id)
        return {
          ...f,
          unreadCount: folderEmails.filter((e) => !e.isRead).length,
          totalCount: folderEmails.length,
        }
      })
      .sort((a, b) => (STANDARD_FOLDER_ORDER[a.kind] ?? 99) - (STANDARD_FOLDER_ORDER[b.kind] ?? 99))
  }

  /**
   * Tra ID thư mục hệ thống thật của một tài khoản.
   * ID thư mục sinh theo tài khoản (`f_<accountId>_sent`) nên không được hardcode.
   */
  resolveFolderId(accountId: string, kind: FolderKind): string {
    const owned = this.data.folders.find((f) => f.accountId === accountId && f.kind === kind)
    if (owned) return owned.id
    // ponytail: tài khoản thiếu thư mục hệ thống (dữ liệu cũ) thì lùi về thư mục
    // cùng loại đầu tiên, để thư vẫn hiện thay vì rơi vào ID không tồn tại.
    return this.data.folders.find((f) => f.kind === kind)?.id ?? `f_${accountId}_${kind}`
  }

  getEmails(folderId: string, category?: 'focused' | 'other'): EmailMessage[] {
    if (folderId.startsWith('all_')) {
      const targetKind = folderId.replace('all_', '')
      const matchingFolderIds = new Set(
        this.data.folders.filter((f) => f.kind === targetKind).map((f) => f.id),
      )
      return this.data.emails.filter((e) => {
        if (!matchingFolderIds.has(e.folderId)) return false
        if (category && e.category !== category) return false
        return true
      })
    }
    return this.data.emails.filter((e) => {
      if (e.folderId !== folderId) return false
      if (category && e.category !== category) return false
      return true
    })
  }

  registerEphemeralEml(email: EmailMessage, body: EmailBody): void {
    this.ephemeralEmails.set(email.id, email)
    this.ephemeralBodies.set(email.id, body)
  }

  getEmailBody(emailId: string): EmailBody | null {
    return this.ephemeralBodies.get(emailId) || this.data.bodies[emailId] || null
  }

  getEmailById(emailId: string): EmailMessage | null {
    return this.ephemeralEmails.get(emailId) || this.data.emails.find((e) => e.id === emailId) || null
  }

  getThreadEmails(emailId: string): Array<{
    email: EmailMessage
    folderKind?: FolderKind
    body: EmailBody | null
  }> {
    const target = this.getEmailById(emailId)
    if (!target) return []
    if (this.ephemeralEmails.has(emailId)) {
      return [{ email: target, body: this.getEmailBody(emailId) }]
    }

    const folderKindById = new Map<string, FolderKind>()
    for (const f of this.data.folders) {
      folderKindById.set(f.id, f.kind)
    }
    const targetKind = folderKindById.get(target.folderId)
    const allowTrashJunk = targetKind === 'trash' || targetKind === 'junk'

    const normSubject = (s: string) =>
      (s || '')
        .replace(
          /^(?:\s*(?:re|fwd|fw|aw|sv|rv|phản hồi|phan hoi|trả lời|tra loi|chuyển tiếp|chuyen tiep)\s*:\s*)+/i,
          '',
        )
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()

    const targetNorm = normSubject(target.subject)
    const targetThreadId = (target.threadId || '').trim()

    const matched = this.data.emails.filter((e) => {
      if (e.accountId !== target.accountId) return false
      const kind = folderKindById.get(e.folderId)
      if (!allowTrashJunk && (kind === 'trash' || kind === 'junk')) return false
      if (e.id === target.id) return true
      if (targetThreadId && e.threadId && e.threadId === targetThreadId) return true
      if (targetNorm && targetNorm !== '(không có chủ đề)' && normSubject(e.subject) === targetNorm) {
        return true
      }
      return false
    })

    matched.sort((a, b) => Date.parse(a.dateIso) - Date.parse(b.dateIso))
    return matched.map((email) => ({
      email,
      folderKind: folderKindById.get(email.folderId),
      body: this.data.bodies[email.id] || null,
    }))
  }

  hasEmailInAccount(accountId: string, emailId: string): boolean {
    return this.data.emails.some((e) => e.accountId === accountId && e.id === emailId)
  }

  markRead(emailId: string, isRead: boolean): void {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (email) {
      email.isRead = isRead
      if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
        this.enqueueOp(
          'imap_flags',
          email.id,
          JSON.stringify({
            accountId: email.accountId,
            mailbox: email.imapMailbox || this.resolveRemoteMailbox(email.folderId),
            imapUid: email.imapUid,
            flags: ['\\Seen'],
            mode: isRead ? '+' : '-',
          }),
        )
        return
      }
      this.persist()
    }
  }

  toggleStarred(emailId: string): boolean {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (email) {
      email.isStarred = !email.isStarred
      email.flagStatus = email.isStarred ? 'flagged' : 'none'
      if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
        this.enqueueOp(
          'imap_flags',
          email.id,
          JSON.stringify({
            accountId: email.accountId,
            mailbox: email.imapMailbox || this.resolveRemoteMailbox(email.folderId),
            imapUid: email.imapUid,
            flags: ['\\Flagged'],
            mode: email.isStarred ? '+' : '-',
          }),
        )
        return email.isStarred
      }
      this.persist()
      return email.isStarred
    }
    return false
  }

  updateEmailMeta(emailId: string, patch: EmailMetaPatch): EmailMessage | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return null

    const prevFlagged = Boolean(email.isStarred)
    if (patch.flagStatus !== undefined) {
      email.flagStatus = patch.flagStatus
      email.isStarred = patch.flagStatus === 'flagged'
    }
    if (patch.categories !== undefined) {
      email.categories = Array.from(new Set(patch.categories.filter(Boolean)))
    }
    if (patch.priority !== undefined) {
      email.priority = patch.priority
      email.isImportant = patch.priority === 'high'
    }
    if (patch.sensitivity !== undefined) {
      email.sensitivity = patch.sensitivity
    }
    if (patch.isPinned !== undefined) {
      email.isPinned = Boolean(patch.isPinned)
    }
    if (patch.isMuted !== undefined) {
      email.isMuted = Boolean(patch.isMuted)
    }
    if (patch.followUpStartIso !== undefined) {
      if (patch.followUpStartIso) email.followUpStartIso = patch.followUpStartIso
      else delete email.followUpStartIso
    }
    if (patch.followUpDueIso !== undefined) {
      if (patch.followUpDueIso) email.followUpDueIso = patch.followUpDueIso
      else delete email.followUpDueIso
    }
    if (patch.followUpReminderIso !== undefined) {
      if (patch.followUpReminderIso) email.followUpReminderIso = patch.followUpReminderIso
      else delete email.followUpReminderIso
    }
    if (patch.snoozedUntilIso !== undefined) {
      if (patch.snoozedUntilIso) {
        email.snoozedUntilIso = patch.snoozedUntilIso
      } else {
        delete email.snoozedUntilIso
      }
    }
    if (
      patch.flagStatus !== undefined &&
      email.isStarred !== prevFlagged &&
      email.imapUid &&
      this.isImapSyncAccount(email.accountId)
    ) {
      this.enqueueOp(
        'imap_flags',
        email.id,
        JSON.stringify({
          accountId: email.accountId,
          mailbox: email.imapMailbox || this.resolveRemoteMailbox(email.folderId),
          imapUid: email.imapUid,
          flags: ['\\Flagged'],
          mode: email.isStarred ? '+' : '-',
        }),
      )
      return { ...email }
    }
    this.persist()
    return { ...email }
  }

  markEmailSendStatus(emailId: string, status: EmailSendStatus, error?: string): void {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return
    email.sendStatus = status
    if (status === 'sent') {
      delete email.sendError
      delete email.scheduledAtIso
      email.folderId = this.resolveFolderId(email.accountId, 'sent')
    } else if (
      status === 'sending' ||
      status === 'queued' ||
      status === 'failed' ||
      status === 'scheduled'
    ) {
      email.folderId = this.resolveFolderId(email.accountId, 'outbox')
      if (status === 'failed') {
        email.sendError = error || 'Gửi thư qua SMTP thất bại'
      } else {
        delete email.sendError
      }
    }
    this.persist()
  }

  requeueFailedSend(emailId: string): boolean {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return false

    // Đã có pending op cho email này thì reset lỗi và giữ nguyên
    const existingPending = this.data.opQueue.find(
      (o) => o.opType === 'send_draft' && o.emailId === emailId && o.status === 'pending',
    )
    if (existingPending) {
      existingPending.retryCount = 0
      delete existingPending.lastError
      this.markEmailSendStatus(emailId, 'queued')
      return true
    }

    // Dựng lại op gửi từ op cũ (failed) hoặc từ chính email + body đang lưu trong Outbox
    const previousOp = [...this.data.opQueue]
      .reverse()
      .find((o) => o.opType === 'send_draft' && o.emailId === emailId)
    const acc = this.data.accounts.find((a) => a.id === email.accountId)
    const body = this.data.bodies[emailId]
    const payloadJson =
      previousOp?.payloadJson ||
      JSON.stringify({
        accountId: email.accountId,
        from: acc?.email || email.senderEmail,
        to: email.recipientEmails,
        cc: email.ccEmails,
        bcc: email.bccEmails,
        subject: email.subject,
        bodyHtml: body?.html || `<p>${email.snippet}</p>`,
        attachments: email.attachments,
        priority: email.priority,
        requestReadReceipt: email.requestReadReceipt,
        smtpHost: acc?.smtpHost,
        smtpPort: acc?.smtpPort,
      })

    this.enqueueOp('send_draft', emailId, payloadJson)
    this.markEmailSendStatus(emailId, 'queued')
    return true
  }

  deleteEmail(emailId: string): void {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (email) {
      const folderKind = this.data.folders.find((f) => f.id === email.folderId)?.kind
      const sourceMailbox = email.imapMailbox || this.resolveRemoteMailbox(email.folderId)
      if (
        folderKind === 'trash' ||
        email.folderId === 'f_trash' ||
        email.folderId === 'all_trash'
      ) {
        // permanently delete
        this.data.emails = this.data.emails.filter((e) => e.id !== emailId)
        delete this.data.bodies[emailId]
        this.sqliteEngine.deleteFtsEmail(emailId)
        if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
          this.enqueueOp(
            'imap_delete',
            email.id,
            JSON.stringify({
              accountId: email.accountId,
              mailbox: sourceMailbox,
              imapUid: email.imapUid,
            }),
          )
          return
        }
      } else {
        // remember previous location for 1-click restore
        email.previousFolderId = email.folderId
        const trashId = this.resolveFolderId(email.accountId, 'trash')
        email.folderId = trashId
        if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
          const targetMailbox = this.resolveRemoteMailbox(trashId)
          email.imapMailbox = targetMailbox
          this.enqueueOp(
            'imap_move',
            email.id,
            JSON.stringify({
              accountId: email.accountId,
              mailbox: sourceMailbox,
              imapUid: email.imapUid,
              targetMailbox,
            }),
          )
          return
        }
      }
      this.persist()
    }
  }

  moveEmail(emailId: string, targetFolderId: string, targetAccountId?: string): boolean {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return false

    // If target folder is a virtual unified folder, map to corresponding account folder
    let resolvedFolderId = targetFolderId
    if (targetFolderId.startsWith('all_')) {
      const kind = targetFolderId.replace('all_', '') as FolderKind
      resolvedFolderId = this.resolveFolderId(email.accountId, kind)
    }

    const prevFolderId = email.folderId
    const sourceMailbox = email.imapMailbox || this.resolveRemoteMailbox(prevFolderId)
    if (email.folderId !== resolvedFolderId) {
      email.previousFolderId = email.folderId
      email.folderId = resolvedFolderId
    }

    if (
      targetAccountId &&
      targetAccountId !== 'all_accounts' &&
      targetAccountId !== email.accountId
    ) {
      email.accountId = targetAccountId
    }

    if (
      prevFolderId !== resolvedFolderId &&
      email.imapUid &&
      this.isImapSyncAccount(email.accountId)
    ) {
      const targetMailbox = this.resolveRemoteMailbox(resolvedFolderId)
      email.imapMailbox = targetMailbox
      this.enqueueOp(
        'imap_move',
        email.id,
        JSON.stringify({
          accountId: email.accountId,
          mailbox: sourceMailbox,
          imapUid: email.imapUid,
          targetMailbox,
        }),
      )
      return true
    }

    this.persist()
    return true
  }

  restoreEmail(emailId: string): { success: boolean; restoredFolderId?: string } {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return { success: false }

    // Restore to previousFolderId if known, else default to inbox of email's account
    const sourceMailbox = email.imapMailbox || this.resolveRemoteMailbox(email.folderId)
    let targetFolderId = email.previousFolderId
    const targetKind = targetFolderId
      ? this.data.folders.find((f) => f.id === targetFolderId)?.kind
      : undefined
    if (
      !targetFolderId ||
      targetKind === 'trash' ||
      targetFolderId === 'f_trash' ||
      targetFolderId === 'all_trash'
    ) {
      targetFolderId = this.resolveFolderId(email.accountId, 'inbox')
    }

    email.folderId = targetFolderId
    delete email.previousFolderId
    if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
      const targetMailbox = this.resolveRemoteMailbox(targetFolderId)
      email.imapMailbox = targetMailbox
      this.enqueueOp(
        'imap_move',
        email.id,
        JSON.stringify({
          accountId: email.accountId,
          mailbox: sourceMailbox,
          imapUid: email.imapUid,
          targetMailbox,
        }),
      )
      return { success: true, restoredFolderId: targetFolderId }
    }
    this.persist()
    return { success: true, restoredFolderId: targetFolderId }
  }

  archiveEmail(emailId: string): void {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (email) {
      const sourceMailbox = email.imapMailbox || this.resolveRemoteMailbox(email.folderId)
      email.previousFolderId = email.folderId
      const archiveId = this.resolveFolderId(email.accountId, 'archive')
      email.folderId = archiveId
      if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
        const targetMailbox = this.resolveRemoteMailbox(archiveId)
        email.imapMailbox = targetMailbox
        this.enqueueOp(
          'imap_move',
          email.id,
          JSON.stringify({
            accountId: email.accountId,
            mailbox: sourceMailbox,
            imapUid: email.imapUid,
            targetMailbox,
          }),
        )
        return
      }
      this.persist()
    }
  }

  saveDraft(draft: {
    draftId?: string
    accountId: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
    scheduledAtIso?: string
  }): EmailMessage {
    const nowIso = new Date().toISOString()
    const plainText = stripHtmlToText(draft.bodyHtml).trim()
    const snippet = plainText.slice(0, 140)
    const targetAccount =
      this.data.accounts.find((a) => a.id === draft.accountId) ||
      this.data.accounts.find((a) => a.isDefault) ||
      this.data.accounts[0]
    const effectiveAccountId = targetAccount?.id || draft.accountId
    const draftsFolderId = this.resolveFolderId(effectiveAccountId, 'drafts')
    const safeAttachments = Array.isArray(draft.attachments)
      ? this.sqliteEngine.offloadAttachments(draft.attachments)
      : undefined

    const existingIdx = draft.draftId
      ? this.data.emails.findIndex((e) => e.id === draft.draftId)
      : -1
    const id =
      existingIdx >= 0
        ? this.data.emails[existingIdx].id
        : draft.draftId && draft.draftId.startsWith('draft_')
          ? draft.draftId
          : `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

    const draftEmail: EmailMessage = {
      id,
      accountId: effectiveAccountId,
      folderId: draftsFolderId,
      senderName: targetAccount ? targetAccount.name : 'Châu Lê',
      senderEmail: targetAccount ? targetAccount.email : 'chau.le@360.org.vn',
      recipientEmails: draft.to || [],
      ccEmails: draft.cc && draft.cc.length > 0 ? draft.cc : undefined,
      bccEmails: draft.bcc && draft.bcc.length > 0 ? draft.bcc : undefined,
      subject: draft.subject?.trim() || '(Chưa có tiêu đề)',
      snippet: snippet || '(Thư nháp trống)',
      dateIso: nowIso,
      isRead: true,
      isStarred: false,
      flagStatus: 'none',
      priority: draft.priority || 'normal',
      isImportant: draft.priority === 'high',
      requestReadReceipt: Boolean(draft.requestReadReceipt),
      scheduledAtIso: draft.scheduledAtIso || undefined,
      category: 'focused',
      hasAttachments: Boolean(safeAttachments && safeAttachments.length > 0),
      attachments: safeAttachments,
    }

    if (existingIdx >= 0) {
      this.data.emails.splice(existingIdx, 1)
    }
    this.data.emails.unshift(draftEmail)
    this.data.bodies[id] = {
      emailId: id,
      html: draft.bodyHtml || '',
      plainText: plainText || snippet,
    }
    this.sqliteEngine.upsertFtsEmail(draftEmail, this.data.bodies[id])
    this.persist()
    return { ...draftEmail }
  }

  deleteDraft(draftId: string): boolean {
    const idx = this.data.emails.findIndex((e) => e.id === draftId)
    if (idx < 0) return false
    const email = this.data.emails[idx]
    const folder = this.data.folders.find((f) => f.id === email.folderId)
    if (folder && folder.kind !== 'drafts') {
      // Bảo vệ: chỉ xóa cứng bản ghi thuộc thư mục Thư nháp
      return false
    }
    this.data.emails.splice(idx, 1)
    delete this.data.bodies[draftId]
    this.sqliteEngine.deleteFtsEmail(draftId)
    this.persist()
    return true
  }

  sendEmail(draft: {
    accountId: string
    draftId?: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    sensitivity?: EmailSensitivity
    requestReadReceipt?: boolean
    requestDeliveryReceipt?: boolean
    replyTo?: string
    sendAsAlias?: string
    redirectFromEmailId?: string
    scheduledAtIso?: string
    mentions?: string[]
    sourceEmailId?: string
    sourceAction?: 'reply' | 'replyAll' | 'forward' | 'redirect'
  }): { success: boolean; emailId?: string; scheduled?: boolean } {
    if (draft.draftId) {
      this.deleteDraft(draft.draftId)
    }
    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const nowIso = new Date().toISOString()
    const plainText = stripHtmlToText(draft.bodyHtml).trim()
    const snippet = plainText.slice(0, 140)
    const scheduledMs = draft.scheduledAtIso ? Date.parse(draft.scheduledAtIso) : Number.NaN
    const isScheduled = Number.isFinite(scheduledMs) && scheduledMs > Date.now() + 1000

    const targetAccount =
      this.data.accounts.find((a) => a.id === draft.accountId) ||
      this.data.accounts.find((a) => a.isDefault) ||
      this.data.accounts[0]
    const effectiveAccountId = targetAccount?.id || draft.accountId
    const targetFolder = this.resolveFolderId(effectiveAccountId, isScheduled ? 'outbox' : 'sent')
    const safeAttachments = Array.isArray(draft.attachments)
      ? this.sqliteEngine.offloadAttachments(draft.attachments)
      : undefined

    const effectiveSenderEmail =
      draft.sendAsAlias?.trim() || (targetAccount ? targetAccount.email : 'chau.le@360.org.vn')
    const newEmail: EmailMessage = {
      id,
      accountId: effectiveAccountId,
      folderId: targetFolder,
      senderName: targetAccount ? targetAccount.name : 'Châu Lê',
      senderEmail: effectiveSenderEmail,
      recipientEmails: draft.to,
      ccEmails: draft.cc,
      bccEmails: draft.bcc,
      subject: draft.subject,
      snippet,
      dateIso: nowIso,
      isRead: true,
      isStarred: false,
      flagStatus: 'none',
      priority: draft.priority || 'normal',
      sensitivity: draft.sensitivity && draft.sensitivity !== 'normal' ? draft.sensitivity : undefined,
      isImportant: draft.priority === 'high',
      requestReadReceipt: Boolean(draft.requestReadReceipt),
      requestDeliveryReceipt: Boolean(draft.requestDeliveryReceipt),
      replyTo: draft.replyTo?.trim() || undefined,
      sendAsAlias: draft.sendAsAlias?.trim() || undefined,
      resentFrom: draft.redirectFromEmailId ? effectiveSenderEmail : undefined,
      sendStatus: isScheduled ? 'scheduled' : 'queued',
      scheduledAtIso: isScheduled ? new Date(scheduledMs).toISOString() : undefined,
      mentions: draft.mentions && draft.mentions.length > 0 ? draft.mentions : undefined,
      category: 'focused',
      hasAttachments: Boolean(safeAttachments && safeAttachments.length > 0),
      attachments: safeAttachments,
    }

    this.data.emails.unshift(newEmail)
    this.data.bodies[id] = {
      emailId: id,
      html: draft.bodyHtml,
      plainText: plainText || snippet,
    }
    this.sqliteEngine.upsertFtsEmail(newEmail, this.data.bodies[id])

    // Cập nhật dấu mốc Reply / Forward lên email nguồn (Infobar B4)
    if (draft.sourceEmailId && draft.sourceAction) {
      const sourceEmail = this.data.emails.find((e) => e.id === draft.sourceEmailId)
      if (sourceEmail) {
        if (draft.sourceAction === 'forward') {
          sourceEmail.forwardedAtIso = nowIso
          sourceEmail.forwardedEmailId = id
        } else {
          sourceEmail.repliedAtIso = nowIso
          sourceEmail.repliedEmailId = id
        }
      }
    }

    // Hàng đợi gửi chạy ở tiến trình nền và không đọc lại được bản ghi tài khoản,
    // nên payload phải mang đủ thông tin máy chủ gửi của chính tài khoản này.
    this.enqueueOp(
      'send_draft',
      id,
      JSON.stringify({
        ...draft,
        accountId: effectiveAccountId,
        from: newEmail.senderEmail,
        attachments: safeAttachments,
        priority: draft.priority,
        sensitivity: draft.sensitivity,
        replyTo: draft.replyTo?.trim() || undefined,
        requestReadReceipt: Boolean(draft.requestReadReceipt),
        requestDeliveryReceipt: Boolean(draft.requestDeliveryReceipt),
        redirectFromEmailId: draft.redirectFromEmailId,
        scheduledAtIso: isScheduled ? new Date(scheduledMs).toISOString() : undefined,
        smtpHost: targetAccount?.smtpHost,
        smtpPort: targetAccount?.smtpPort,
      }),
    )
    this.syncContactsFromEmails(effectiveAccountId)
    this.persist()

    return { success: true, emailId: id, scheduled: isScheduled }
  }

  insertEmailDirectly(email: {
    id: string
    accountId: string
    folderId: string
    senderName: string
    senderEmail: string
    recipientEmails: string[]
    ccEmails?: string[]
    subject: string
    snippet: string
    dateIso: string
    isRead: boolean
    isStarred: boolean
    category: 'focused' | 'other'
    bodyHtml: string
    plainText: string
    rawHeaders?: string
    listUnsubscribe?: ListUnsubscribeInfo
    readReceiptTo?: string
    hasAttachments?: boolean
    imapUid?: number
    imapMailbox?: string
    sizeBytes?: number
    attachments?: Array<{
      id: string
      filename: string
      mimeType: string
      sizeBytes: number
      contentBase64?: string
      contentId?: string
      diskPath?: string
    }>
  }): void {
    const existingIndex = this.data.emails.findIndex((e) => e.id === email.id)
    const offloadedAttachments = this.sqliteEngine.offloadAttachments(email.attachments)
    const msg: EmailMessage = {
      id: email.id,
      accountId: email.accountId,
      folderId: email.folderId,
      senderName: email.senderName,
      senderEmail: email.senderEmail,
      recipientEmails: email.recipientEmails,
      ccEmails: email.ccEmails,
      subject: email.subject,
      snippet: email.snippet,
      dateIso: email.dateIso,
      isRead: email.isRead,
      isStarred: email.isStarred,
      flagStatus: email.isStarred ? 'flagged' : 'none',
      listUnsubscribe: email.listUnsubscribe,
      readReceiptTo: email.readReceiptTo,
      category: email.category,
      hasAttachments: Boolean(email.hasAttachments),
      attachments: offloadedAttachments,
      imapUid: email.imapUid,
      imapMailbox: email.imapMailbox,
      sizeBytes: email.sizeBytes,
    }

    if (existingIndex >= 0) {
      this.data.emails[existingIndex] = msg
    } else {
      this.data.emails.unshift(msg)
    }

    this.data.bodies[email.id] = {
      emailId: email.id,
      html: email.bodyHtml,
      plainText: email.plainText,
      rawHeaders: email.rawHeaders,
    }
    this.sqliteEngine.upsertFtsEmail(msg, this.data.bodies[email.id])

    this.persist()
  }

  enqueueOp(opType: string, emailId: string, payloadJson: string): void {
    const opId = `op_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    this.data.opQueue.push({
      id: opId,
      opType,
      emailId,
      payloadJson,
      status: 'pending',
      createdAt: Date.now(),
    })
    this.persist()
  }

  getPendingOps(): Array<{ id: string; opType: string; emailId: string; payloadJson: string }> {
    return this.data.opQueue
      .filter((op) => op.status === 'pending')
      .map((op) => ({
        id: op.id,
        opType: op.opType,
        emailId: op.emailId,
        payloadJson: op.payloadJson,
      }))
  }

  getPendingOpsCount(): number {
    return this.data.opQueue.filter((op) => op.status === 'pending').length
  }

  markOpCompleted(id: string): void {
    const op = this.data.opQueue.find((o) => o.id === id)
    if (op) {
      op.status = 'completed'
      this.persist()
    }
  }

  recordOpFailure(id: string, errorMessage: string, maxRetries = 5): void {
    const op = this.data.opQueue.find((o) => o.id === id)
    if (!op) return
    op.retryCount = (op.retryCount || 0) + 1
    op.lastError = errorMessage
    if (op.retryCount >= maxRetries) {
      op.status = 'failed'
    }
    this.persist()
  }

  // --- Contacts (đồng bộ theo từng tài khoản email) ---

  private contactKey(accountId: string | undefined, email: string): string {
    return `${accountId || 'global'}::${email.trim().toLowerCase()}`
  }

  private isWeakDisplayName(name: string | undefined, email: string): boolean {
    if (!name || !name.trim()) return true
    const clean = name.trim().toLowerCase()
    const lowerEmail = email.toLowerCase()
    const local = lowerEmail.split('@')[0]
    return clean === lowerEmail || clean === local || clean === formatNameFromEmail(lowerEmail).toLowerCase()
  }

  getContacts(accountId?: string): ContactInfo[] {
    const scoped =
      accountId && accountId !== 'all_accounts'
        ? this.data.contacts.filter((c) => c.accountId === accountId)
        : this.data.contacts
    return [...scoped].sort((a, b) => {
      if (Boolean(b.isFavorite) !== Boolean(a.isFavorite)) return b.isFavorite ? 1 : -1
      const timeDiff =
        (b.lastContactedIso ? new Date(b.lastContactedIso).getTime() : 0) -
        (a.lastContactedIso ? new Date(a.lastContactedIso).getTime() : 0)
      if (timeDiff !== 0) return timeDiff
      const countDiff = (b.emailCount || 0) - (a.emailCount || 0)
      if (countDiff !== 0) return countDiff
      return a.name.localeCompare(b.name, 'vi')
    })
  }

  upsertContact(input: Partial<ContactInfo> & { email: string; name: string }): ContactInfo {
    const parsed = parseAddressEntry(input.email)
    if (!parsed) {
      throw new Error('Địa chỉ email liên hệ không hợp lệ')
    }
    const normalizedEmail = parsed.email
    const cleanName = input.name.trim() || parsed.name || formatNameFromEmail(normalizedEmail)
    const fallbackAccountId =
      this.data.accounts.find((a) => a.isDefault)?.id || this.data.accounts[0]?.id
    const effectiveAccountId =
      input.accountId && input.accountId !== 'all_accounts'
        ? input.accountId
        : fallbackAccountId

    const key = this.contactKey(effectiveAccountId, normalizedEmail)
    if (this.data.deletedContactKeys?.includes(key)) {
      this.data.deletedContactKeys = this.data.deletedContactKeys.filter((k) => k !== key)
    }

    const existing =
      (input.id ? this.data.contacts.find((c) => c.id === input.id) : undefined) ||
      this.data.contacts.find(
        (c) =>
          c.email.toLowerCase() === normalizedEmail &&
          (c.accountId || '') === (effectiveAccountId || ''),
      )

    if (existing) {
      existing.name = cleanName
      existing.email = normalizedEmail
      if (effectiveAccountId) existing.accountId = effectiveAccountId
      if (input.jobTitle !== undefined) existing.jobTitle = input.jobTitle.trim() || undefined
      if (input.department !== undefined) existing.department = input.department.trim() || undefined
      if (input.company !== undefined) existing.company = input.company.trim() || undefined
      if (input.phone !== undefined) existing.phone = input.phone.trim() || undefined
      if (input.notes !== undefined) existing.notes = input.notes.trim() || undefined
      if (input.isFavorite !== undefined) existing.isFavorite = input.isFavorite
      if (input.source) existing.source = input.source
      this.persist()
      return existing
    }

    const created: ContactInfo = {
      id: input.id || `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      accountId: effectiveAccountId,
      name: cleanName,
      email: normalizedEmail,
      jobTitle: input.jobTitle?.trim() || undefined,
      department: input.department?.trim() || undefined,
      company: input.company?.trim() || inferCompanyFromEmail(normalizedEmail),
      phone: input.phone?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      isFavorite: Boolean(input.isFavorite),
      source: input.source || 'manual',
      emailCount: input.emailCount || 0,
      lastContactedIso: input.lastContactedIso,
    }
    this.data.contacts.push(created)
    this.persist()
    return created
  }

  deleteContact(contactId: string): boolean {
    const idx = this.data.contacts.findIndex((c) => c.id === contactId)
    if (idx < 0) return false
    const [removed] = this.data.contacts.splice(idx, 1)
    const key = this.contactKey(removed.accountId, removed.email)
    this.data.deletedContactKeys = this.data.deletedContactKeys || []
    if (!this.data.deletedContactKeys.includes(key)) {
      this.data.deletedContactKeys.push(key)
    }
    this.persist()
    return true
  }

  syncContactsFromEmails(accountId?: string): number {
    const deletedKeys = new Set(this.data.deletedContactKeys || [])
    const ownEmailByAccount = new Map<string, string>(
      this.data.accounts.map((a) => [a.id, a.email.trim().toLowerCase()]),
    )
    const validAccountIds = new Set(this.data.accounts.map((a) => a.id))

    const aggregated = new Map<
      string,
      {
        accountId: string
        email: string
        name: string
        emailCount: number
        lastContactedIso: string
      }
    >()

    const recordCandidate = (
      accId: string,
      rawEmail: string,
      explicitName: string | undefined,
      dateIso: string,
    ) => {
      const parsed = parseAddressEntry(rawEmail)
      if (!parsed) return
      const email = parsed.email
      if (isSystemDaemonEmail(email)) return
      if (ownEmailByAccount.get(accId) === email) return
      const key = this.contactKey(accId, email)
      if (deletedKeys.has(key)) return

      const candidateName = (explicitName || parsed.name || '').trim()
      const prev = aggregated.get(key)
      if (!prev) {
        aggregated.set(key, {
          accountId: accId,
          email,
          name: candidateName || formatNameFromEmail(email),
          emailCount: 1,
          lastContactedIso: dateIso,
        })
      } else {
        prev.emailCount += 1
        if (dateIso > prev.lastContactedIso) {
          prev.lastContactedIso = dateIso
        }
        if (
          candidateName &&
          !this.isWeakDisplayName(candidateName, email) &&
          this.isWeakDisplayName(prev.name, email)
        ) {
          prev.name = candidateName
        }
      }
    }

    for (const msg of this.data.emails) {
      if (!validAccountIds.has(msg.accountId)) continue
      if (accountId && accountId !== 'all_accounts' && msg.accountId !== accountId) continue
      recordCandidate(msg.accountId, msg.senderEmail, msg.senderName, msg.dateIso)
      for (const r of msg.recipientEmails || []) {
        recordCandidate(msg.accountId, r, undefined, msg.dateIso)
      }
      for (const r of msg.ccEmails || []) {
        recordCandidate(msg.accountId, r, undefined, msg.dateIso)
      }
      for (const r of msg.bccEmails || []) {
        recordCandidate(msg.accountId, r, undefined, msg.dateIso)
      }
    }

    const existingByKey = new Map<string, ContactInfo>(
      this.data.contacts.map((c) => [this.contactKey(c.accountId, c.email), c]),
    )

    let changed = false
    let touched = 0

    for (const [key, entry] of aggregated.entries()) {
      const existing = existingByKey.get(key)
      if (existing) {
        if ((existing.emailCount || 0) !== entry.emailCount) {
          existing.emailCount = entry.emailCount
          changed = true
        }
        if (!existing.lastContactedIso || entry.lastContactedIso > existing.lastContactedIso) {
          existing.lastContactedIso = entry.lastContactedIso
          changed = true
        }
        if (
          existing.source === 'synced_email' &&
          !this.isWeakDisplayName(entry.name, entry.email) &&
          this.isWeakDisplayName(existing.name, entry.email)
        ) {
          existing.name = entry.name
          changed = true
        }
        if (!existing.company) {
          const inferred = inferCompanyFromEmail(entry.email)
          if (inferred) {
            existing.company = inferred
            changed = true
          }
        }
        touched++
      } else {
        const created: ContactInfo = {
          id: `c_${entry.accountId}_${entry.email.replace(/[^a-z0-9]/gi, '_')}`,
          accountId: entry.accountId,
          name: entry.name,
          email: entry.email,
          company: inferCompanyFromEmail(entry.email),
          isFavorite: false,
          source: 'synced_email',
          emailCount: entry.emailCount,
          lastContactedIso: entry.lastContactedIso,
        }
        this.data.contacts.push(created)
        existingByKey.set(key, created)
        changed = true
        touched++
      }
    }

    if (changed) {
      this.persist()
    }
    return touched
  }

  mergeExternalContacts(
    accountId: string,
    items: Array<Partial<ContactInfo> & { email: string }>,
    source: 'google' | 'microsoft',
  ): number {
    const deletedKeys = new Set(this.data.deletedContactKeys || [])
    const ownEmail = this.data.accounts
      .find((a) => a.id === accountId)
      ?.email.trim()
      .toLowerCase()
    const existingByKey = new Map<string, ContactInfo>(
      this.data.contacts.map((c) => [this.contactKey(c.accountId, c.email), c]),
    )

    let changed = false
    let mergedCount = 0

    for (const item of items) {
      const parsed = parseAddressEntry(item.email)
      if (!parsed) continue
      const email = parsed.email
      if (ownEmail && email === ownEmail) continue
      const key = this.contactKey(accountId, email)
      if (deletedKeys.has(key)) continue

      const existing = existingByKey.get(key)
      const incomingName = (item.name || parsed.name || '').trim() || formatNameFromEmail(email)
      if (existing) {
        if (existing.source !== 'manual') {
          if (!this.isWeakDisplayName(incomingName, email) && this.isWeakDisplayName(existing.name, email)) {
            existing.name = incomingName
            changed = true
          }
          if (!existing.phone && item.phone) {
            existing.phone = item.phone.trim()
            changed = true
          }
          if (!existing.company && item.company) {
            existing.company = item.company.trim()
            changed = true
          }
          if (!existing.jobTitle && item.jobTitle) {
            existing.jobTitle = item.jobTitle.trim()
            changed = true
          }
          if (!existing.department && item.department) {
            existing.department = item.department.trim()
            changed = true
          }
          if (existing.source === 'synced_email') {
            existing.source = source
            changed = true
          }
        }
        mergedCount++
      } else {
        const created: ContactInfo = {
          id: `c_${accountId}_${email.replace(/[^a-z0-9]/gi, '_')}`,
          accountId,
          name: incomingName,
          email,
          phone: item.phone?.trim() || undefined,
          company: item.company?.trim() || inferCompanyFromEmail(email),
          jobTitle: item.jobTitle?.trim() || undefined,
          department: item.department?.trim() || undefined,
          isFavorite: false,
          source,
          emailCount: 0,
        }
        this.data.contacts.push(created)
        existingByKey.set(key, created)
        changed = true
        mergedCount++
      }
    }

    if (changed) {
      this.persist()
    }
    return mergedCount
  }

  /**
   * Zero-Touch Exchange → IMAP Sanitizer:
   * Quét toàn bộ thư cục bộ & sổ liên hệ (Auto-Complete cache) thuộc `accountId` (hoặc toàn bộ DB)
   * để tự động chuyển `EX:` / `X.500` / `IMCEAEX-` sang SMTP hợp lệ (nhờ danh bạ + trích dẫn body),
   * bóc dấu nháy đơn `'email' <email>`, tách `;` và gộp trùng địa chỉ người nhận.
   */
  sanitizeMailboxExchangeData(accountId?: string): MailboxSanitizeReport {
    const scopeEmails = this.data.emails.filter(
      (e) => !accountId || accountId === 'all_accounts' || e.accountId === accountId,
    )
    const scopeContacts = this.data.contacts.filter(
      (c) => !accountId || accountId === 'all_accounts' || c.accountId === accountId,
    )

    // Collect valid SMTP addresses & body quoted headers for Exchange LegacyDN resolution
    const knownAddresses: string[] = []
    const bodyTexts: string[] = []
    for (const msg of scopeEmails) {
      if (msg.senderEmail) {
        knownAddresses.push(
          msg.senderName && msg.senderName !== msg.senderEmail
            ? `${msg.senderName} <${msg.senderEmail}>`
            : msg.senderEmail,
        )
      }
      if (msg.recipientEmails) knownAddresses.push(...msg.recipientEmails)
      if (msg.ccEmails) knownAddresses.push(...msg.ccEmails)
      const body = this.data.bodies[msg.id]
      if (body?.plainText) bodyTexts.push(body.plainText)
      else if (body?.html) bodyTexts.push(body.html)
    }

    const resolver = buildSmtpResolver({
      contacts: scopeContacts,
      knownAddresses,
      bodyTexts,
    })

    let cleanedEmails = 0
    let resolvedExchangeAddresses = 0
    let cleanedQuotedAddresses = 0
    let dedupedRecipients = 0
    const unresolvedSet = new Set<string>()
    let dirty = false

    for (const msg of scopeEmails) {
      let emailChanged = false

      const senderCombined =
        msg.senderName && msg.senderName !== msg.senderEmail
          ? `${msg.senderName} <${msg.senderEmail}>`
          : msg.senderEmail
      const cleanSender = sanitizeSingleAddress(senderCombined, resolver)
      if (cleanSender.status === 'valid' && cleanSender.address) {
        if (cleanSender.address.address !== msg.senderEmail) {
          msg.senderEmail = cleanSender.address.address
          emailChanged = true
          if (cleanSender.wasExchange) resolvedExchangeAddresses++
          else cleanedQuotedAddresses++
        }
        const cleanSenderName = cleanSender.address.name || msg.senderName
        if (cleanSenderName && cleanSenderName !== msg.senderName) {
          msg.senderName = cleanSenderName
          emailChanged = true
        }
      } else if (cleanSender.status === 'unresolved_exchange' && cleanSender.unresolved) {
        unresolvedSet.add(cleanSender.unresolved.displayName || cleanSender.unresolved.raw)
      }

      if (Array.isArray(msg.recipientEmails) && msg.recipientEmails.length > 0) {
        const res = sanitizeAddressList(msg.recipientEmails, resolver)
        resolvedExchangeAddresses += res.resolvedExchangeCount
        cleanedQuotedAddresses += res.cleanedCount
        dedupedRecipients += res.dedupedCount
        for (const u of res.unresolvedExchange) {
          unresolvedSet.add(u.displayName || u.raw)
        }
        if (res.changed && res.formattedList.length > 0) {
          msg.recipientEmails = res.formattedList
          emailChanged = true
        }
      }

      if (Array.isArray(msg.ccEmails) && msg.ccEmails.length > 0) {
        const res = sanitizeAddressList(msg.ccEmails, resolver)
        resolvedExchangeAddresses += res.resolvedExchangeCount
        cleanedQuotedAddresses += res.cleanedCount
        dedupedRecipients += res.dedupedCount
        for (const u of res.unresolvedExchange) {
          unresolvedSet.add(u.displayName || u.raw)
        }
        if (res.changed && res.formattedList.length > 0) {
          msg.ccEmails = res.formattedList
          emailChanged = true
        }
      }

      if (emailChanged) {
        cleanedEmails++
        dirty = true
      }
    }

    // Sanitize Auto-Complete contacts cache (remove EX:/X.500/IMCEAEX or quote-wrapped junk)
    let cleanedContacts = 0
    let removedInvalidContacts = 0
    const dedupContactKeys = new Set<string>()
    const nextContacts: ContactInfo[] = []
    for (const c of this.data.contacts) {
      const inScope = !accountId || accountId === 'all_accounts' || c.accountId === accountId
      if (!inScope) {
        nextContacts.push(c)
        continue
      }
      const combined = c.name && c.name !== c.email ? `${c.name} <${c.email}>` : c.email
      const res = sanitizeSingleAddress(combined, resolver)
      if (res.status !== 'valid' || !res.address) {
        removedInvalidContacts++
        dirty = true
        continue
      }
      const nextEmail = res.address.address
      const nextName = (res.address.name || c.name || formatNameFromEmail(nextEmail)).trim()
      const key = this.contactKey(c.accountId, nextEmail)
      if (dedupContactKeys.has(key)) {
        removedInvalidContacts++
        dirty = true
        continue
      }
      dedupContactKeys.add(key)
      if (nextEmail !== c.email || nextName !== c.name) {
        c.email = nextEmail
        c.name = nextName
        cleanedContacts++
        dirty = true
      }
      nextContacts.push(c)
    }

    if (dirty) {
      this.data.contacts = nextContacts
      this.persist()
    }

    return {
      accountId,
      scannedEmails: scopeEmails.length,
      cleanedEmails,
      resolvedExchangeAddresses,
      cleanedQuotedAddresses,
      dedupedRecipients,
      cleanedContacts,
      removedInvalidContacts,
      unresolvedExchangeCount: unresolvedSet.size,
      unresolvedSamples: Array.from(unresolvedSet).slice(0, 12),
    }
  }

  /**
   * Trả toàn bộ thư + nội dung + thư mục của 1 tài khoản cục bộ để phục vụ
   * native Exchange → IMAP migration (chế độ `local_mailbox_to_imap`).
   */
  getAccountEmailsWithBodies(accountId: string): Array<{
    email: EmailMessage
    body?: EmailBody
    folder?: MailFolder
  }> {
    const folderById = new Map<string, MailFolder>(
      this.data.folders.filter((f) => f.accountId === accountId).map((f) => [f.id, f]),
    )
    return this.data.emails
      .filter((e) => e.accountId === accountId)
      .map((email) => ({
        email,
        body: this.data.bodies[email.id],
        folder: folderById.get(email.folderId),
      }))
  }

  // --- Folder CRUD & Bulk Folder Actions ---

  createFolder(accountId: string, name: string): MailFolder {
    const cleanName = name.trim()
    if (!cleanName) throw new Error('Tên thư mục không được để trống')
    const targetAccountId =
      accountId && accountId !== 'all_accounts'
        ? accountId
        : this.data.accounts.find((a) => a.isDefault)?.id || this.data.accounts[0]?.id || 'acc_primary'
    const dup = this.data.folders.find(
      (f) => f.accountId === targetAccountId && f.name.trim().toLowerCase() === cleanName.toLowerCase(),
    )
    if (dup) throw new Error(`Thư mục "${cleanName}" đã tồn tại`)
    const folder: MailFolder = {
      id: `f_${targetAccountId}_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId: targetAccountId,
      name: cleanName,
      kind: 'custom',
      iconName: 'Folder',
      unreadCount: 0,
      totalCount: 0,
      isFavorite: false,
      remotePath: cleanName,
      subscribed: true,
    }
    this.data.folders.push(folder)
    if (this.isImapSyncAccount(targetAccountId)) {
      this.enqueueOp(
        'imap_folder_create',
        folder.id,
        JSON.stringify({ accountId: targetAccountId, folderId: folder.id, name: cleanName }),
      )
      return { ...folder }
    }
    this.persist()
    return { ...folder }
  }

  renameFolder(folderId: string, name: string): MailFolder | null {
    const cleanName = name.trim()
    if (!cleanName) throw new Error('Tên thư mục không được để trống')
    const folder = this.data.folders.find((f) => f.id === folderId)
    if (!folder || folder.kind !== 'custom') return null
    const oldPath = folder.remotePath || folder.name
    folder.name = cleanName
    folder.remotePath = cleanName
    if (this.isImapSyncAccount(folder.accountId)) {
      this.enqueueOp(
        'imap_folder_rename',
        folder.id,
        JSON.stringify({
          accountId: folder.accountId,
          folderId: folder.id,
          oldPath,
          newName: cleanName,
        }),
      )
      return { ...folder }
    }
    this.persist()
    return { ...folder }
  }

  deleteFolder(folderId: string): boolean {
    const idx = this.data.folders.findIndex((f) => f.id === folderId)
    if (idx < 0) return false
    const folder = this.data.folders[idx]
    if (folder.kind !== 'custom') return false
    const trashId = this.resolveFolderId(folder.accountId, 'trash')
    for (const email of this.data.emails) {
      if (email.folderId === folderId) {
        email.previousFolderId = this.resolveFolderId(folder.accountId, 'inbox')
        email.folderId = trashId
      }
    }
    this.data.folders.splice(idx, 1)
    if (this.isImapSyncAccount(folder.accountId)) {
      this.enqueueOp(
        'imap_folder_delete',
        folder.id,
        JSON.stringify({
          accountId: folder.accountId,
          remotePath: folder.remotePath || folder.name,
        }),
      )
      return true
    }
    this.persist()
    return true
  }

  subscribeFolder(folderId: string, subscribed: boolean): MailFolder | null {
    const folder = this.data.folders.find((f) => f.id === folderId)
    if (!folder) return null
    folder.subscribed = subscribed
    if (this.isImapSyncAccount(folder.accountId)) {
      this.enqueueOp(
        'imap_folder_subscribe',
        folder.id,
        JSON.stringify({
          accountId: folder.accountId,
          remotePath: folder.remotePath || this.resolveRemoteMailbox(folder.id),
          subscribed,
        }),
      )
      return { ...folder }
    }
    this.persist()
    return { ...folder }
  }

  /** Ghim / Bỏ ghim thư mục vào nhóm Mục Yêu thích (D3). */
  setFolderFavorite(folderId: string, isFavorite: boolean): MailFolder | null {
    const folder = this.data.folders.find((f) => f.id === folderId)
    if (!folder) return null
    folder.isFavorite = Boolean(isFavorite)
    this.persist()
    return { ...folder }
  }

  /** Xóa một tệp đính kèm khỏi email đã lưu cục bộ (B2). */
  removeEmailAttachment(emailId: string, attachmentId: string): EmailMessage | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email || !Array.isArray(email.attachments)) return null
    const next = email.attachments.filter((a) => a.id !== attachmentId)
    if (next.length === email.attachments.length) return { ...email }
    email.attachments = next
    email.hasAttachments = next.length > 0
    this.persist()
    return { ...email }
  }

  /** Ghi nhận đã gửi xác nhận đã đọc (MDN) cho thư đến (B4). */
  markReadReceiptSent(emailId: string): EmailMessage | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return null
    email.readReceiptSentAtIso = new Date().toISOString()
    this.persist()
    return { ...email }
  }

  /** Cập nhật trạng thái phản hồi lời mời họp .ics trên email (B1). */
  setMeetingRsvpStatus(
    emailId: string,
    status: 'accepted' | 'tentative' | 'declined' | 'proposed',
  ): EmailMessage | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return null
    email.meetingRsvpStatus = status
    this.persist()
    return { ...email }
  }

  /**
   * A2: Đồng bộ cây thư mục thật từ máy chủ IMAP vào danh sách thư mục của tài khoản.
   * Ánh xạ các thư mục chuẩn (SPECIAL-USE) vào folder chuẩn sẵn có và thêm mới thư mục tuỳ chỉnh.
   */
  upsertRemoteFolders(accountId: string, remoteFolders: RemoteImapFolder[]): MailFolder[] {
    let changed = false
    const accountFolders = this.data.folders.filter((f) => f.accountId === accountId)

    for (const rf of remoteFolders) {
      // 1. Khớp theo remotePath trước
      let target = accountFolders.find(
        (f) => f.remotePath && f.remotePath.toLowerCase() === rf.remotePath.toLowerCase(),
      )
      // 2. Nếu là thư mục chuẩn (inbox/sent/drafts/trash/junk/archive), TUYỆT ĐỐI ánh xạ vào
      // duy nhất 1 folder chuẩn của tài khoản — không bao giờ nhân bản thêm folder cùng kind
      // khi server IMAP có nhiều alias (VD: Sent + INBOX.Sent, Trash + Deleted Items).
      if (!target && rf.kind !== 'custom') {
        const existingStandard = accountFolders.find((f) => f.kind === rf.kind)
        if (existingStandard) {
          // Chỉ cập nhật remotePath khi folder chuẩn chưa gán đường dẫn hoặc alias mới có specialUse chuẩn RFC 6154
          const shouldAdoptPath =
            !existingStandard.remotePath || (Boolean(rf.specialUse) && !existingStandard.specialUse)
          if (shouldAdoptPath) {
            target = existingStandard
          } else {
            continue
          }
        }
      }
      // 3. Nếu là custom, khớp tên hiển thị
      if (!target && rf.kind === 'custom') {
        target = accountFolders.find(
          (f) => f.kind === 'custom' && f.name.toLowerCase() === rf.name.toLowerCase(),
        )
      }

      if (target) {
        if (target.remotePath !== rf.remotePath) {
          target.remotePath = rf.remotePath
          changed = true
        }
        if (target.delimiter !== rf.delimiter) {
          target.delimiter = rf.delimiter
          changed = true
        }
        if (rf.specialUse && target.specialUse !== rf.specialUse) {
          target.specialUse = rf.specialUse
          changed = true
        }
        if (target.subscribed !== rf.subscribed) {
          target.subscribed = rf.subscribed
          changed = true
        }
      } else {
        const created: MailFolder = {
          id: `f_${accountId}_imap_${Buffer.from(rf.remotePath).toString('hex').slice(0, 16)}`,
          accountId,
          name: rf.name,
          kind: rf.kind,
          iconName: rf.kind === 'custom' ? 'Folder' : 'Inbox',
          unreadCount: 0,
          totalCount: 0,
          isFavorite: rf.kind === 'inbox',
          remotePath: rf.remotePath,
          delimiter: rf.delimiter,
          specialUse: rf.specialUse,
          subscribed: rf.subscribed,
        }
        this.data.folders.push(created)
        accountFolders.push(created)
        changed = true
      }
    }

    const deduped = this.deduplicateStandardFolders(false)
    if (changed || deduped) this.persist()
    return this.getFolders(accountId)
  }

  getOldestImapUid(
    accountId: string,
    folderId: string,
  ): { mailbox: string; oldestUid?: number } | null {
    const folder = this.data.folders.find((f) => f.id === folderId && f.accountId === accountId)
    if (!folder) return null
    const mailbox = this.resolveRemoteMailbox(folder.id)
    let oldestUid: number | undefined
    for (const email of this.data.emails) {
      if (email.accountId !== accountId || email.folderId !== folder.id) continue
      if (typeof email.imapUid === 'number' && email.imapUid > 0) {
        if (oldestUid === undefined || email.imapUid < oldestUid) {
          oldestUid = email.imapUid
        }
      }
    }
    return { mailbox, oldestUid }
  }

  private resolveTargetFolderIds(folderId: string): string[] {
    if (folderId.startsWith('all_')) {
      const kind = folderId.replace('all_', '') as FolderKind
      return this.data.folders.filter((f) => f.kind === kind).map((f) => f.id)
    }
    return [folderId]
  }

  markAllRead(folderId: string): number {
    const targetIds = new Set(this.resolveTargetFolderIds(folderId))
    let updated = 0
    for (const email of this.data.emails) {
      if (targetIds.has(email.folderId) && !email.isRead) {
        email.isRead = true
        updated++
      }
    }
    if (updated > 0) this.persist()
    return updated
  }

  emptyFolder(folderId: string): number {
    const targetIds = new Set(this.resolveTargetFolderIds(folderId))
    const allowedKinds = new Set<FolderKind>(['trash', 'junk'])
    const validIds = new Set(
      this.data.folders
        .filter((f) => targetIds.has(f.id) && allowedKinds.has(f.kind))
        .map((f) => f.id),
    )
    if (validIds.size === 0) return 0
    const before = this.data.emails.length
    const removedEmails: EmailMessage[] = []
    this.data.emails = this.data.emails.filter((e) => {
      if (validIds.has(e.folderId)) {
        removedEmails.push(e)
        return false
      }
      return true
    })
    for (const email of removedEmails) {
      delete this.data.bodies[email.id]
      this.sqliteEngine.deleteFtsEmail(email.id)
      if (email.imapUid && this.isImapSyncAccount(email.accountId)) {
        this.enqueueOp(
          'imap_delete',
          email.id,
          JSON.stringify({
            accountId: email.accountId,
            mailbox: email.imapMailbox || this.resolveRemoteMailbox(email.folderId),
            imapUid: email.imapUid,
          }),
        )
      }
    }
    const removedCount = before - this.data.emails.length
    if (removedCount > 0) this.persist()
    return removedCount
  }

  // --- Scheduled Send, Undo Send, Snooze & View Source ---

  cancelScheduledSend(emailId: string): {
    success: boolean
    draftHtml?: string
    email?: EmailMessage
  } {
    const emailIdx = this.data.emails.findIndex((e) => e.id === emailId)
    if (emailIdx < 0) return { success: false }
    const email = this.data.emails[emailIdx]
    // Chỉ cho phép hủy khi thư chưa gửi xong
    if (email.sendStatus === 'sent') return { success: false }

    const pendingOp = this.data.opQueue.find(
      (o) => o.opType === 'send_draft' && o.emailId === emailId && o.status === 'pending',
    )
    if (pendingOp) {
      pendingOp.status = 'completed'
      pendingOp.lastError = 'canceled_by_user'
    }
    const body = this.data.bodies[emailId]
    const snapshot = { ...email }
    this.data.emails.splice(emailIdx, 1)
    delete this.data.bodies[emailId]
    this.persist()
    return {
      success: true,
      draftHtml: body?.html || body?.plainText || '',
      email: snapshot,
    }
  }

  snoozeEmail(emailId: string, snoozeUntilIso: string | null): EmailMessage | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return null
    if (snoozeUntilIso) {
      email.snoozedUntilIso = snoozeUntilIso
      // Chuyển tạm sang Archive để ẩn khỏi Inbox tới giờ nhắc
      const curKind = this.data.folders.find((f) => f.id === email.folderId)?.kind
      if (curKind === 'inbox') {
        email.previousFolderId = email.folderId
        email.folderId = this.resolveFolderId(email.accountId, 'archive')
      }
    } else {
      delete email.snoozedUntilIso
      email.folderId = this.resolveFolderId(email.accountId, 'inbox')
    }
    this.persist()
    return { ...email }
  }

  wakeDueSnoozedEmails(nowMs = Date.now()): EmailMessage[] {
    const woken: EmailMessage[] = []
    for (const email of this.data.emails) {
      if (!email.snoozedUntilIso) continue
      const dueMs = Date.parse(email.snoozedUntilIso)
      if (!Number.isFinite(dueMs) || dueMs > nowMs) continue
      delete email.snoozedUntilIso
      email.folderId = this.resolveFolderId(email.accountId, 'inbox')
      email.isRead = false
      email.dateIso = new Date(nowMs).toISOString()
      woken.push({ ...email })
    }
    if (woken.length > 0) this.persist()
    return woken
  }

  getEmailSource(emailId: string): { headers: string; bodyPreview: string; rawEml: string } | null {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return null
    const body = this.data.bodies[emailId]
    const fallbackHeaders = [
      `From: "${email.senderName}" <${email.senderEmail}>`,
      `To: ${email.recipientEmails.join(', ')}`,
      ...(email.ccEmails && email.ccEmails.length > 0 ? [`Cc: ${email.ccEmails.join(', ')}`] : []),
      `Subject: ${email.subject}`,
      `Date: ${new Date(email.dateIso).toUTCString()}`,
      `Message-ID: <${email.id}@vuaoffice.local>`,
      ...(email.listUnsubscribe?.raw ? [`List-Unsubscribe: ${email.listUnsubscribe.raw}`] : []),
      `MIME-Version: 1.0`,
      `Content-Type: text/html; charset=utf-8`,
    ].join('\r\n')
    const headers = body?.rawHeaders?.trim() || fallbackHeaders
    const bodyText = body?.html || body?.plainText || email.snippet || ''
    return {
      headers,
      bodyPreview: bodyText.slice(0, 12000),
      rawEml: `${headers}\r\n\r\n${bodyText}`,
    }
  }

  // --- Settings, Blocked Senders, Rules & Quick Steps ---

  getMailSettings(): MailAppSettings {
    return { ...DEFAULT_MAIL_SETTINGS, ...(this.data.mailSettings || {}) }
  }

  updateMailSettings(patch: Partial<MailAppSettings>): MailAppSettings {
    const current = this.getMailSettings()
    const next: MailAppSettings = {
      ...current,
      ...patch,
      trustedExternalImageSenders: Array.isArray(patch.trustedExternalImageSenders)
        ? Array.from(
            new Set(
              patch.trustedExternalImageSenders
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean),
            ),
          )
        : current.trustedExternalImageSenders,
    }
    this.data.mailSettings = next
    this.persist()
    return { ...next }
  }

  getSignatures(): MailSignature[] {
    return [...(this.data.signatures || [])]
  }

  upsertSignature(input: {
    id?: string
    name: string
    accountId?: string
    html: string
  }): MailSignature {
    const cleanName = input.name.trim()
    if (!cleanName) throw new Error('Tên chữ ký không được để trống')
    this.data.signatures = this.data.signatures || []
    const nowIso = new Date().toISOString()
    if (input.id) {
      const existing = this.data.signatures.find((s) => s.id === input.id)
      if (existing) {
        existing.name = cleanName
        existing.accountId = input.accountId || undefined
        existing.html = input.html
        existing.updatedAtIso = nowIso
        this.persist()
        return { ...existing }
      }
    }
    const created: MailSignature = {
      id: input.id || `sig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      accountId: input.accountId || undefined,
      html: input.html,
      updatedAtIso: nowIso,
    }
    this.data.signatures.push(created)
    this.persist()
    return { ...created }
  }

  deleteSignature(signatureId: string): boolean {
    const list = this.data.signatures || []
    const next = list.filter((s) => s.id !== signatureId)
    if (next.length === list.length) return false
    this.data.signatures = next
    // Dọn các gán mặc định trỏ tới chữ ký đã xoá
    if (this.data.mailSettings?.signatureDefaults) {
      for (const accId of Object.keys(this.data.mailSettings.signatureDefaults)) {
        const assign = this.data.mailSettings.signatureDefaults[accId]
        if (assign.newMailSignatureId === signatureId) delete assign.newMailSignatureId
        if (assign.replyForwardSignatureId === signatureId) delete assign.replyForwardSignatureId
      }
    }
    this.persist()
    return true
  }

  getBlockedSenders(): string[] {
    return [...(this.data.blockedSenders || [])]
  }

  addBlockedSender(pattern: string): string[] {
    const clean = pattern.trim().toLowerCase()
    if (!clean) return this.getBlockedSenders()
    this.data.blockedSenders = this.data.blockedSenders || []
    if (!this.data.blockedSenders.includes(clean)) {
      this.data.blockedSenders.push(clean)
    }
    // Tự động chuyển thư hiện có trong Inbox của người gửi bị chặn vào Junk
    for (const email of this.data.emails) {
      const folderKind = this.data.folders.find((f) => f.id === email.folderId)?.kind
      if (folderKind === 'inbox' && isSenderBlocked(email.senderEmail, this.data.blockedSenders)) {
        email.previousFolderId = email.folderId
        email.folderId = this.resolveFolderId(email.accountId, 'junk')
      }
    }
    this.persist()
    return [...this.data.blockedSenders]
  }

  removeBlockedSender(pattern: string): string[] {
    const clean = pattern.trim().toLowerCase()
    this.data.blockedSenders = (this.data.blockedSenders || []).filter((p) => p !== clean)
    this.persist()
    return [...this.data.blockedSenders]
  }

  getMailRules(): MailRule[] {
    return [...(this.data.mailRules || [])]
  }

  upsertMailRule(rule: Omit<MailRule, 'id'> & { id?: string }): MailRule {
    this.data.mailRules = this.data.mailRules || []
    if (rule.id) {
      const existing = this.data.mailRules.find((r) => r.id === rule.id)
      if (existing) {
        Object.assign(existing, rule)
        this.persist()
        return { ...existing }
      }
    }
    const created: MailRule = {
      ...rule,
      id: rule.id || `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }
    this.data.mailRules.push(created)
    this.persist()
    return { ...created }
  }

  deleteMailRule(ruleId: string): boolean {
    const list = this.data.mailRules || []
    const next = list.filter((r) => r.id !== ruleId)
    if (next.length === list.length) return false
    this.data.mailRules = next
    this.persist()
    return true
  }

  private applyRuleAction(email: EmailMessage, rule: MailRule): boolean {
    switch (rule.actionType) {
      case 'mark_read':
        email.isRead = true
        return true
      case 'flag':
        email.isStarred = true
        email.flagStatus = 'flagged'
        return true
      case 'category':
        if (rule.actionValue) {
          const set = new Set(email.categories || [])
          set.add(rule.actionValue)
          email.categories = Array.from(set)
          return true
        }
        return false
      case 'archive':
        email.previousFolderId = email.folderId
        email.folderId = this.resolveFolderId(email.accountId, 'archive')
        return true
      case 'delete':
        email.previousFolderId = email.folderId
        email.folderId = this.resolveFolderId(email.accountId, 'trash')
        return true
      case 'junk':
        email.previousFolderId = email.folderId
        email.folderId = this.resolveFolderId(email.accountId, 'junk')
        return true
      case 'move_folder':
        if (rule.actionValue && this.data.folders.some((f) => f.id === rule.actionValue)) {
          email.previousFolderId = email.folderId
          email.folderId = rule.actionValue
          return true
        }
        return false
      default:
        return false
    }
  }

  /** Chạy chính sách thư mới: Blocked Senders → Mail Rules → Trích lời mời họp .ics. */
  applyIncomingPolicies(emailId: string): { blocked: boolean; rulesMatched: number; eventsExtracted: number } {
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!email) return { blocked: false, rulesMatched: 0, eventsExtracted: 0 }
    let blocked = false
    let rulesMatched = 0
    let eventsExtracted = 0
    let changed = false

    // 1. Blocked Senders & Muted Threads (D5 Ignore Conversation)
    const threadKey = this.computeThreadKey(email)
    if (isSenderBlocked(email.senderEmail, this.data.blockedSenders || [])) {
      email.previousFolderId = email.folderId
      email.folderId = this.resolveFolderId(email.accountId, 'junk')
      blocked = true
      changed = true
    } else if ((this.data.mutedThreadKeys || []).includes(threadKey)) {
      email.previousFolderId = email.folderId
      email.folderId = this.resolveFolderId(email.accountId, 'trash')
      email.isRead = true
      email.isMuted = true
      blocked = true
      changed = true
    } else {
      // 2. Active Mail Rules
      const bodyText = this.data.bodies[email.id]?.plainText || email.snippet
      for (const rule of this.data.mailRules || []) {
        if (evaluateMailRule(rule, email, bodyText)) {
          if (this.applyRuleAction(email, rule)) {
            rulesMatched++
            changed = true
          }
        }
      }
    }

    // 3. Tự động trích xuất sự kiện lịch từ tệp đính kèm .ics / text/calendar
    if (!blocked && email.attachments && email.attachments.length > 0) {
      for (const rawAtt of email.attachments) {
        const att = this.sqliteEngine.hydrateAttachment(rawAtt)
        const isIcs =
          att.filename.toLowerCase().endsWith('.ics') ||
          att.mimeType.toLowerCase().includes('text/calendar')
        if (!isIcs || !att.contentBase64) continue
        try {
          const icsText = Buffer.from(att.contentBase64, 'base64').toString('utf8')
          const imported = this.importIcsText(icsText, {
            accountId: email.accountId,
            sourceEmailId: email.id,
            calendarName: 'Lời mời từ Email',
          })
          eventsExtracted += imported.length
        } catch {
          // Bỏ qua file .ics hỏng
        }
      }
    }

    if (changed) this.persist()
    return { blocked, rulesMatched, eventsExtracted }
  }

  runMailRules(accountId?: string): { matchedCount: number } {
    const activeRules = (this.data.mailRules || []).filter((r) => r.enabled)
    if (activeRules.length === 0) return { matchedCount: 0 }
    let matchedCount = 0
    let changed = false
    for (const email of this.data.emails) {
      if (accountId && accountId !== 'all_accounts' && email.accountId !== accountId) continue
      const folderKind = this.data.folders.find((f) => f.id === email.folderId)?.kind
      if (folderKind === 'trash' || folderKind === 'sent' || folderKind === 'outbox') continue
      const bodyText = this.data.bodies[email.id]?.plainText || email.snippet
      for (const rule of activeRules) {
        if (evaluateMailRule(rule, email, bodyText)) {
          if (this.applyRuleAction(email, rule)) {
            matchedCount++
            changed = true
          }
        }
      }
    }
    if (changed) this.persist()
    return { matchedCount }
  }

  getQuickSteps(): QuickStep[] {
    if (!this.data.quickSteps || this.data.quickSteps.length === 0) {
      this.data.quickSteps = [...DEFAULT_QUICK_STEPS]
    }
    return [...this.data.quickSteps]
  }

  upsertQuickStep(step: Omit<QuickStep, 'id'> & { id?: string }): QuickStep {
    this.data.quickSteps = this.getQuickSteps()
    if (step.id) {
      const existing = this.data.quickSteps.find((s) => s.id === step.id)
      if (existing) {
        Object.assign(existing, step)
        this.persist()
        return { ...existing }
      }
    }
    const created: QuickStep = {
      ...step,
      id: step.id || `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }
    this.data.quickSteps.push(created)
    this.persist()
    return { ...created }
  }

  deleteQuickStep(stepId: string): boolean {
    const list = this.getQuickSteps()
    const next = list.filter((s) => s.id !== stepId)
    if (next.length === list.length) return false
    this.data.quickSteps = next
    this.persist()
    return true
  }

  runQuickStep(stepId: string, emailId: string): { ok: boolean; email?: EmailMessage | null } {
    const step = this.getQuickSteps().find((s) => s.id === stepId)
    const email = this.data.emails.find((e) => e.id === emailId)
    if (!step || !email) return { ok: false, email: null }
    for (const act of step.actions) {
      switch (act.type) {
        case 'mark_read':
          email.isRead = true
          break
        case 'mark_unread':
          email.isRead = false
          break
        case 'flag':
          email.isStarred = true
          email.flagStatus = 'flagged'
          break
        case 'archive':
          email.previousFolderId = email.folderId
          email.folderId = this.resolveFolderId(email.accountId, 'archive')
          break
        case 'delete':
          email.previousFolderId = email.folderId
          email.folderId = this.resolveFolderId(email.accountId, 'trash')
          break
        case 'junk':
          email.previousFolderId = email.folderId
          email.folderId = this.resolveFolderId(email.accountId, 'junk')
          break
        case 'move_folder':
          if (this.data.folders.some((f) => f.id === act.folderId)) {
            email.previousFolderId = email.folderId
            email.folderId = act.folderId
          }
          break
        case 'category': {
          const set = new Set(email.categories || [])
          set.add(act.categoryId)
          email.categories = Array.from(set)
          break
        }
      }
    }
    this.persist()
    return { ok: true, email: { ...email } }
  }

  // --- Email Brain (Real Local Analysis & Persistent Facts) ---

  private resolveBrainAccount(accountId: string): EmailAccount | undefined {
    if (accountId && accountId !== 'all_accounts') {
      return this.data.accounts.find((a) => a.id === accountId)
    }
    return this.data.accounts.find((a) => a.isDefault) || this.data.accounts[0]
  }

  getBrainProfile(accountId: string): BrainProfile | null {
    const acc = this.resolveBrainAccount(accountId)
    if (!acc) return null
    this.data.brainProfiles = this.data.brainProfiles || {}
    const existing = this.data.brainProfiles[acc.id]
    if (existing) return existing
    return this.analyzeBrain(acc.id)
  }

  analyzeBrain(accountId: string): BrainProfile | null {
    const acc = this.resolveBrainAccount(accountId)
    if (!acc) return null
    this.data.brainProfiles = this.data.brainProfiles || {}
    const scopedEmails = this.data.emails.filter((e) => e.accountId === acc.id)
    const profile = analyzeAccountBrain(acc, scopedEmails, this.data.brainProfiles[acc.id])
    this.data.brainProfiles[acc.id] = profile
    this.persist()
    return profile
  }

  upsertBrainFact(
    accountId: string,
    fact: { id?: string; category: BrainFactCategory; text: string; source?: 'manual' | 'ai' | 'auto' },
  ): BrainProfile | null {
    const profile = this.getBrainProfile(accountId)
    if (!profile) return null
    const cleanText = fact.text.trim()
    if (!cleanText) return profile
    const nowIso = new Date().toISOString()
    if (fact.id) {
      const existing = profile.facts.find((f) => f.id === fact.id)
      if (existing) {
        existing.category = fact.category
        existing.text = cleanText
        existing.updatedAtIso = nowIso
        if (fact.source) existing.source = fact.source
        profile.updatedAtIso = nowIso
        this.persist()
        return profile
      }
    }
    profile.facts.unshift({
      id: fact.id || `bf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category: fact.category,
      text: cleanText,
      source: fact.source || 'manual',
      updatedAtIso: nowIso,
    })
    profile.updatedAtIso = nowIso
    this.persist()
    return profile
  }

  deleteBrainFact(accountId: string, factId: string): BrainProfile | null {
    const profile = this.getBrainProfile(accountId)
    if (!profile) return null
    profile.facts = profile.facts.filter((f) => f.id !== factId)
    profile.updatedAtIso = new Date().toISOString()
    this.persist()
    return profile
  }

  updateBrainIdentity(accountId: string, patch: Partial<BrainIdentity>): BrainProfile | null {
    const profile = this.getBrainProfile(accountId)
    if (!profile) return null
    profile.identity = { ...profile.identity, ...patch }
    profile.updatedAtIso = new Date().toISOString()
    this.persist()
    return profile
  }

  // --- Calendar & iCal Feeds ---

  getCalendarEvents(accountId?: string): CalendarEvent[] {
    const list = this.data.calendarEvents || []
    const scoped =
      accountId && accountId !== 'all_accounts'
        ? list.filter((e) => !e.accountId || e.accountId === accountId)
        : list
    return [...scoped].sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso))
  }

  upsertCalendarEvent(
    input: Partial<CalendarEvent> & { title: string; startIso: string; endIso: string },
  ): CalendarEvent {
    this.data.calendarEvents = this.data.calendarEvents || []
    const existing =
      (input.id ? this.data.calendarEvents.find((e) => e.id === input.id) : undefined) ||
      (input.uid ? this.data.calendarEvents.find((e) => e.uid === input.uid) : undefined)
    if (existing) {
      Object.assign(existing, {
        ...input,
        id: existing.id,
        title: input.title.trim() || existing.title,
      })
      this.persist()
      return { ...existing }
    }
    const created: CalendarEvent = {
      id: input.id || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid: input.uid || `vuaoffice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@vuaoffice.local`,
      accountId:
        input.accountId && input.accountId !== 'all_accounts'
          ? input.accountId
          : this.data.accounts.find((a) => a.isDefault)?.id || this.data.accounts[0]?.id,
      sourceEmailId: input.sourceEmailId,
      feedId: input.feedId,
      calendarName: input.calendarName || 'Lịch cá nhân',
      title: input.title.trim(),
      startIso: input.startIso,
      endIso: input.endIso,
      location: input.location?.trim() || undefined,
      meetingUrl: input.meetingUrl?.trim() || undefined,
      description: input.description?.trim() || undefined,
      organizer: input.organizer?.trim() || undefined,
      attendees: input.attendees,
      optionalAttendees: input.optionalAttendees,
      attendeeStatuses: input.attendeeStatuses,
      sequence: input.sequence ?? 0,
      meetingStatus: input.meetingStatus || 'confirmed',
      recurrenceRule: input.recurrenceRule?.trim() || undefined,
      exceptionDates: input.exceptionDates,
      reminderMinutes:
        typeof input.reminderMinutes === 'number' ? input.reminderMinutes : 15,
      snoozeUntilIso: input.snoozeUntilIso,
      reminderDismissed: Boolean(input.reminderDismissed),
      icsUid: input.icsUid || input.uid,
      isAllDay: Boolean(input.isAllDay),
      category: input.category || 'work',
      color: input.color,
    }
    this.data.calendarEvents.push(created)
    this.persist()
    return { ...created }
  }

  deleteCalendarEvent(eventId: string): boolean {
    const list = this.data.calendarEvents || []
    const next = list.filter((e) => e.id !== eventId)
    if (next.length === list.length) return false
    this.data.calendarEvents = next
    this.persist()
    return true
  }

  getCalendarFeeds(): CalendarFeed[] {
    return [...(this.data.calendarFeeds || [])]
  }

  addCalendarFeedRecord(input: {
    name: string
    url: string
    color?: string
    accountId?: string
  }): CalendarFeed {
    this.data.calendarFeeds = this.data.calendarFeeds || []
    const created: CalendarFeed = {
      id: `feed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId: input.accountId && input.accountId !== 'all_accounts' ? input.accountId : undefined,
      name: input.name.trim() || 'Lịch iCal',
      url: input.url.trim(),
      color: input.color || 'work',
      enabled: true,
    }
    this.data.calendarFeeds.push(created)
    this.persist()
    return { ...created }
  }

  updateCalendarFeedSync(feedId: string, lastSyncedIso: string, lastError?: string): void {
    const feed = (this.data.calendarFeeds || []).find((f) => f.id === feedId)
    if (!feed) return
    feed.lastSyncedIso = lastSyncedIso
    feed.lastError = lastError
    this.persist()
  }

  removeCalendarFeed(feedId: string): boolean {
    const list = this.data.calendarFeeds || []
    const next = list.filter((f) => f.id !== feedId)
    if (next.length === list.length) return false
    this.data.calendarFeeds = next
    this.data.calendarEvents = (this.data.calendarEvents || []).filter((e) => e.feedId !== feedId)
    this.persist()
    return true
  }

  importIcsText(
    icsText: string,
    meta?: { accountId?: string; feedId?: string; sourceEmailId?: string; calendarName?: string },
  ): CalendarEvent[] {
    const parsed = parseIcsEvents(icsText, meta)
    const saved: CalendarEvent[] = []
    for (const ev of parsed) {
      saved.push(this.upsertCalendarEvent(ev))
    }
    return saved
  }

  // --- To-Do & Flagged Email Sync ---

  getTodos(accountId?: string): TodoItem[] {
    this.data.todos = this.data.todos || []
    const dismissed = new Set(this.data.dismissedFlaggedTodoEmailIds || [])
    const existingBySourceEmail = new Map<string, TodoItem>()
    for (const t of this.data.todos) {
      if (t.sourceEmailId) existingBySourceEmail.set(t.sourceEmailId, t)
    }

    // Đồng bộ tự động các thư đang gắn cờ (flagStatus === 'flagged' hoặc isStarred) sang To-Do
    let changed = false
    for (const email of this.data.emails) {
      const isFlagged = email.flagStatus === 'flagged' || (email.isStarred && email.flagStatus !== 'completed')
      if (!isFlagged || dismissed.has(email.id)) continue
      if (!existingBySourceEmail.has(email.id)) {
        const todo: TodoItem = {
          id: `todo_email_${email.id}`,
          accountId: email.accountId,
          sourceEmailId: email.id,
          title: email.subject?.trim() || '(Thư không có tiêu đề)',
          isCompleted: email.flagStatus === 'completed',
          priority: email.priority || 'normal',
          category: 'email',
          notes: `Từ: ${email.senderName} <${email.senderEmail}>`,
          createdAtIso: email.dateIso,
        }
        this.data.todos.unshift(todo)
        existingBySourceEmail.set(email.id, todo)
        changed = true
      }
    }
    if (changed) this.persist()

    const scoped =
      accountId && accountId !== 'all_accounts'
        ? this.data.todos.filter((t) => !t.accountId || t.accountId === accountId)
        : this.data.todos
    return [...scoped].sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1
      return (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
    })
  }

  upsertTodo(input: Partial<TodoItem> & { title: string }): TodoItem {
    this.data.todos = this.data.todos || []
    const existing = input.id ? this.data.todos.find((t) => t.id === input.id) : undefined
    if (existing) {
      const wasCompleted = Boolean(existing.isCompleted)
      Object.assign(existing, {
        ...input,
        id: existing.id,
        title: input.title.trim() || existing.title,
      })
      // Đồng bộ ngược trạng thái hoàn thành sang cờ email gốc nếu có
      if (existing.sourceEmailId) {
        const email = this.data.emails.find((e) => e.id === existing.sourceEmailId)
        if (email) {
          email.flagStatus = existing.isCompleted ? 'completed' : 'flagged'
          email.isStarred = !existing.isCompleted
        }
      }
      // G2: Nếu công việc có lặp lại và vừa chuyển sang hoàn thành -> tự sinh kỳ tiếp theo
      if (!wasCompleted && existing.isCompleted && existing.recurrence && existing.recurrence !== 'none') {
        const nextDue = computeNextTodoRecurrence(existing.dueDateIso, existing.recurrence)
        const nextTodo: TodoItem = {
          id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          accountId: existing.accountId,
          title: existing.title,
          isCompleted: false,
          dueDateIso: nextDue,
          priority: existing.priority,
          category: existing.category,
          recurrence: existing.recurrence,
          subtasks: (existing.subtasks || []).map((st) => ({ ...st, done: false })),
          colorTag: existing.colorTag,
          notes: existing.notes,
          createdAtIso: new Date().toISOString(),
        }
        this.data.todos.unshift(nextTodo)
      }
      this.persist()
      return { ...existing }
    }
    const created: TodoItem = {
      id: input.id || `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId:
        input.accountId && input.accountId !== 'all_accounts'
          ? input.accountId
          : this.data.accounts.find((a) => a.isDefault)?.id || this.data.accounts[0]?.id,
      sourceEmailId: input.sourceEmailId,
      title: input.title.trim(),
      isCompleted: Boolean(input.isCompleted),
      dueDateIso: input.dueDateIso,
      priority: input.priority || 'normal',
      category: input.category || (input.sourceEmailId ? 'email' : 'work'),
      recurrence: input.recurrence || 'none',
      subtasks: input.subtasks || [],
      colorTag: input.colorTag,
      notes: input.notes?.trim() || undefined,
      createdAtIso: input.createdAtIso || new Date().toISOString(),
    }
    this.data.todos.unshift(created)
    this.persist()
    return { ...created }
  }

  deleteTodo(todoId: string): boolean {
    const list = this.data.todos || []
    const idx = list.findIndex((t) => t.id === todoId)
    if (idx < 0) return false
    const [removed] = list.splice(idx, 1)
    if (removed.sourceEmailId) {
      this.data.dismissedFlaggedTodoEmailIds = this.data.dismissedFlaggedTodoEmailIds || []
      if (!this.data.dismissedFlaggedTodoEmailIds.includes(removed.sourceEmailId)) {
        this.data.dismissedFlaggedTodoEmailIds.push(removed.sourceEmailId)
      }
    }
    this.persist()
    return true
  }

  // --- Batch 2.1: FTS5 Full-Text Search, Storage Stats, Repair/Compact, Empty Cache & Work Offline ---

  searchFullText(query: string, accountId?: string, folderId?: string): EmailMessage[] {
    const clean = String(query || '').trim()
    if (!clean) return []

    const resolvedFolderIds =
      folderId && folderId.startsWith('all_')
        ? new Set(
            this.data.folders
              .filter((f) => f.kind === folderId.replace('all_', ''))
              .map((f) => f.id),
          )
        : folderId
          ? new Set([folderId])
          : null

    const ftsIds = this.sqliteEngine.searchFts(clean, accountId, 300)
    if (ftsIds && ftsIds.length > 0) {
      const byId = new Map(this.data.emails.map((e) => [e.id, e]))
      const matched: EmailMessage[] = []
      for (const id of ftsIds) {
        const e = byId.get(id)
        if (!e) continue
        if (resolvedFolderIds && !resolvedFolderIds.has(e.folderId)) continue
        matched.push(e)
      }
      if (matched.length > 0) return matched
    }

    // Fallback không phân biệt dấu (kể cả đ/Đ) và tìm luôn tên tệp đính kèm
    const norm = (s: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'd')
        .toLowerCase()
    const needle = norm(clean)
    return this.data.emails.filter((e) => {
      if (accountId && accountId !== 'all_accounts' && e.accountId !== accountId) return false
      if (resolvedFolderIds && !resolvedFolderIds.has(e.folderId)) return false
      const body = this.data.bodies[e.id]
      const attNames = (e.attachments || []).map((a) => a.filename || '').join(' ')
      const haystack = norm(
        `${e.subject} ${e.senderName} ${e.senderEmail} ${(e.recipientEmails || []).join(' ')} ${(e.ccEmails || []).join(' ')} ${e.snippet} ${attNames} ${body?.plainText || ''}`,
      )
      return haystack.includes(needle)
    })
  }

  getFolderById(folderId: string): MailFolder | undefined {
    return this.data.folders.find((f) => f.id === folderId)
  }

  setFolderRemotePath(folderId: string, remotePath: string): void {
    const folder = this.data.folders.find((f) => f.id === folderId)
    if (!folder || folder.remotePath === remotePath) return
    folder.remotePath = remotePath
    this.persist()
  }

  getStorageStats(): MailStorageStats {
    const diskAtt = this.sqliteEngine.getDiskAttachmentsStats()
    const dbSizeBytes =
      this.sqliteEngine.engine === 'sqlite_wal_fts5'
        ? this.sqliteEngine.getDbSizeBytes()
        : fs.existsSync(this.filePath)
          ? fs.statSync(this.filePath).size
          : 0

    const folderSizes: MailFolderSizeStat[] = this.data.folders.map((folder) => {
      let emailCount = 0
      let sizeBytes = 0
      for (const e of this.data.emails) {
        if (e.folderId !== folder.id) continue
        emailCount++
        const body = this.data.bodies[e.id]
        const attBytes = (e.attachments || []).reduce((sum, a) => sum + (a.sizeBytes || 0), 0)
        const bodyBytes =
          e.sizeBytes ||
          Buffer.byteLength(body?.html || '', 'utf8') +
            Buffer.byteLength(body?.plainText || '', 'utf8') +
            Buffer.byteLength(e.subject || '', 'utf8') +
            attBytes
        sizeBytes += bodyBytes
      }
      return {
        folderId: folder.id,
        accountId: folder.accountId,
        name: folder.name,
        kind: folder.kind,
        emailCount,
        sizeBytes,
      }
    })

    return {
      engine: this.sqliteEngine.engine,
      dbPath:
        this.sqliteEngine.engine === 'sqlite_wal_fts5'
          ? this.sqliteEngine.dbPath
          : this.filePath,
      dbSizeBytes,
      attachmentsDir: this.sqliteEngine.attachmentsDir,
      attachmentsCount: diskAtt.count,
      attachmentsSizeBytes: diskAtt.sizeBytes,
      emailCount: this.data.emails.length,
      ftsIndexedCount: this.sqliteEngine.getFtsIndexedCount(),
      folderSizes: folderSizes.sort((a, b) => b.sizeBytes - a.sizeBytes),
    }
  }

  repairAndCompactDb(): RepairDbResult {
    // Tách thêm các tệp đính kèm lớn còn nằm trong DB trước khi nén
    for (const email of this.data.emails) {
      if (email.attachments && email.attachments.length > 0) {
        email.attachments = this.sqliteEngine.offloadAttachments(email.attachments)
      }
    }
    this.persist()
    return this.sqliteEngine.repairAndCompact(this.data.emails, this.data.bodies)
  }

  emptyLocalCache(accountId?: string): {
    clearedEmails: number
    clearedBodies: number
    freedBytes: number
  } {
    const beforeBytes =
      this.sqliteEngine.getDbSizeBytes() + this.sqliteEngine.getDiskAttachmentsStats().sizeBytes
    const folderKindById = new Map<string, FolderKind>()
    for (const f of this.data.folders) folderKindById.set(f.id, f.kind)

    let clearedEmails = 0
    let clearedBodies = 0
    const keepEmails: EmailMessage[] = []

    for (const email of this.data.emails) {
      const inScope = !accountId || accountId === 'all_accounts' || email.accountId === accountId
      const kind = folderKindById.get(email.folderId)
      // Giữ lại thư nháp và thư đang chờ gửi/hẹn giờ/lỗi trong Outbox để không mất dữ liệu người dùng
      const isProtectedLocal =
        kind === 'drafts' ||
        kind === 'outbox' ||
        email.sendStatus === 'queued' ||
        email.sendStatus === 'scheduled' ||
        email.sendStatus === 'failed'
      if (inScope && !isProtectedLocal) {
        clearedEmails++
        if (this.data.bodies[email.id]) {
          delete this.data.bodies[email.id]
          clearedBodies++
        }
        this.sqliteEngine.deleteFtsEmail(email.id)
      } else {
        keepEmails.push(email)
      }
    }

    this.data.emails = keepEmails
    this.persist()
    const repair = this.sqliteEngine.repairAndCompact(this.data.emails, this.data.bodies)
    const freedBytes = Math.max(0, beforeBytes - repair.sizeAfterBytes)
    return { clearedEmails, clearedBodies, freedBytes }
  }

  setWorkOffline(workOffline: boolean): MailAppSettings {
    return this.updateMailSettings({ workOffline: Boolean(workOffline) })
  }

  // --- Batch 2.3: E1/E2 Recurrence & Reminders, F1/F2 Contact Groups/Merge/History, H2 Unread Badge ---

  getCalendarEventById(eventId: string): CalendarEvent | null {
    const found = (this.data.calendarEvents || []).find((e) => e.id === eventId)
    return found ? { ...found } : null
  }

  updateCalendarEventAttendeeStatus(
    uid: string,
    attendeeEmail: string,
    status: 'accepted' | 'tentative' | 'declined' | 'needs_action',
  ): CalendarEvent | null {
    const target = (this.data.calendarEvents || []).find(
      (e) => e.uid === uid || e.icsUid === uid || e.id === uid,
    )
    if (!target) return null
    target.attendeeStatuses = {
      ...(target.attendeeStatuses || {}),
      [attendeeEmail.trim().toLowerCase()]: status,
    }
    this.persist()
    return { ...target }
  }

  snoozeOrDismissReminder(
    eventId: string,
    action: 'snooze' | 'dismiss',
    snoozeMinutes = 15,
  ): CalendarEvent | null {
    const target = (this.data.calendarEvents || []).find((e) => e.id === eventId)
    if (!target) return null
    if (action === 'dismiss') {
      target.reminderDismissed = true
      target.snoozeUntilIso = undefined
    } else {
      const mins = Math.max(1, Math.min(1440, Math.round(snoozeMinutes || 15)))
      target.reminderDismissed = false
      target.snoozeUntilIso = new Date(Date.now() + mins * 60_000).toISOString()
    }
    this.persist()
    return { ...target }
  }

  getContactGroups(accountId?: string): ContactGroup[] {
    const list = this.data.contactGroups || []
    const scoped =
      accountId && accountId !== 'all_accounts'
        ? list.filter((g) => !g.accountId || g.accountId === accountId)
        : list
    return [...scoped].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }

  upsertContactGroup(
    input: Partial<ContactGroup> & { name: string; members: Array<{ email: string; name?: string }> },
  ): ContactGroup {
    this.data.contactGroups = this.data.contactGroups || []
    const cleanMembers = Array.from(
      new Map(
        (input.members || [])
          .filter((m) => m?.email && m.email.includes('@'))
          .map((m) => [
            m.email.trim().toLowerCase(),
            { email: m.email.trim().toLowerCase(), name: m.name?.trim() || undefined },
          ]),
      ).values(),
    )
    const nowIso = new Date().toISOString()
    const existing = input.id
      ? this.data.contactGroups.find((g) => g.id === input.id)
      : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      existing.description = input.description?.trim() || undefined
      existing.members = cleanMembers
      if (input.accountId && input.accountId !== 'all_accounts') {
        existing.accountId = input.accountId
      }
      existing.updatedAtIso = nowIso
      this.persist()
      return { ...existing, members: [...existing.members] }
    }
    const created: ContactGroup = {
      id: input.id || `cgrp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId:
        input.accountId && input.accountId !== 'all_accounts' ? input.accountId : undefined,
      name: input.name.trim() || 'Nhóm liên hệ',
      description: input.description?.trim() || undefined,
      members: cleanMembers,
      updatedAtIso: nowIso,
    }
    this.data.contactGroups.push(created)
    this.persist()
    return { ...created, members: [...created.members] }
  }

  deleteContactGroup(groupId: string): boolean {
    const list = this.data.contactGroups || []
    const next = list.filter((g) => g.id !== groupId)
    if (next.length === list.length) return false
    this.data.contactGroups = next
    this.persist()
    return true
  }

  mergeDuplicateContacts(keepId: string, mergeIds: string[]): ContactInfo | null {
    const keep = this.data.contacts.find((c) => c.id === keepId)
    if (!keep) return null
    const idSet = new Set(mergeIds.filter((id) => id && id !== keepId))
    if (idSet.size === 0) return { ...keep }
    const extras = this.data.contacts.filter((c) => idSet.has(c.id))
    for (const extra of extras) {
      if (!keep.phone && extra.phone) keep.phone = extra.phone
      if (!keep.company && extra.company) keep.company = extra.company
      if (!keep.jobTitle && extra.jobTitle) keep.jobTitle = extra.jobTitle
      if (!keep.department && extra.department) keep.department = extra.department
      if (extra.isFavorite) keep.isFavorite = true
      keep.emailCount = (keep.emailCount || 0) + (extra.emailCount || 0)
      if (
        extra.lastContactedIso &&
        (!keep.lastContactedIso || extra.lastContactedIso > keep.lastContactedIso)
      ) {
        keep.lastContactedIso = extra.lastContactedIso
      }
      if (extra.notes && extra.notes !== keep.notes) {
        keep.notes = keep.notes ? `${keep.notes}\n---\n${extra.notes}` : extra.notes
      }
    }
    this.data.contacts = this.data.contacts.filter((c) => !idSet.has(c.id))
    this.persist()
    return { ...keep }
  }

  getContactHistory(email: string): ContactInteractionHistory {
    const needle = email.trim().toLowerCase()
    if (!needle) return { email: '', emails: [], meetings: [] }
    const emails = this.data.emails
      .filter((e) => {
        if ((e.senderEmail || '').toLowerCase() === needle) return true
        if ((e.recipientEmails || []).some((r) => r.toLowerCase() === needle)) return true
        if ((e.ccEmails || []).some((r) => r.toLowerCase() === needle)) return true
        return false
      })
      .sort((a, b) => Date.parse(b.dateIso) - Date.parse(a.dateIso))
      .slice(0, 50)
    const meetings = (this.data.calendarEvents || [])
      .filter((ev) => {
        if ((ev.organizer || '').toLowerCase() === needle) return true
        if ((ev.attendees || []).some((a) => a.toLowerCase() === needle)) return true
        if ((ev.optionalAttendees || []).some((a) => a.toLowerCase() === needle)) return true
        return false
      })
      .sort((a, b) => Date.parse(b.startIso) - Date.parse(a.startIso))
      .slice(0, 30)
    return { email: needle, emails, meetings }
  }

  getTotalUnreadCount(): number {
    const inboxIds = new Set(
      this.data.folders.filter((f) => f.kind === 'inbox').map((f) => f.id),
    )
    let count = 0
    for (const email of this.data.emails) {
      if (!email.isRead && inboxIds.has(email.folderId)) count++
    }
    return count
  }

  // --- Batch 2.4: Smart Folders (D4), Mute/CleanUp/Sweep (D5), Notes (G1) ---

  private computeThreadKey(email: Pick<EmailMessage, 'accountId' | 'threadId' | 'subject'>): string {
    if (email.threadId) return `${email.accountId}::${email.threadId}`
    const normSubj = (email.subject || '')
      .replace(/^(\s*(re|fwd|fw|trả lời|chuyển tiếp)\s*:\s*)+/i, '')
      .trim()
      .toLowerCase()
    return `${email.accountId}::${normSubj || 'no-subject'}`
  }

  getSmartFolders(): SmartSearchFolder[] {
    return [...(this.data.smartFolders || [])].sort((a, b) =>
      a.name.localeCompare(b.name, 'vi'),
    )
  }

  upsertSmartFolder(
    input: Omit<SmartSearchFolder, 'id' | 'updatedAtIso'> & { id?: string },
  ): SmartSearchFolder {
    this.data.smartFolders = this.data.smartFolders || []
    const nowIso = new Date().toISOString()
    const existing = input.id ? this.data.smartFolders.find((f) => f.id === input.id) : undefined
    if (existing) {
      existing.name = input.name.trim() || existing.name
      existing.accountId = input.accountId
      existing.criteria = input.criteria || []
      existing.queryText = input.queryText || ''
      existing.updatedAtIso = nowIso
      this.persist()
      return { ...existing, criteria: [...existing.criteria] }
    }
    const created: SmartSearchFolder = {
      id: input.id || `sf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim() || 'Thư mục thông minh',
      accountId: input.accountId,
      criteria: input.criteria || [],
      queryText: input.queryText || '',
      updatedAtIso: nowIso,
    }
    this.data.smartFolders.push(created)
    this.persist()
    return { ...created, criteria: [...created.criteria] }
  }

  deleteSmartFolder(folderId: string): boolean {
    const list = this.data.smartFolders || []
    const next = list.filter((f) => f.id !== folderId)
    if (next.length === list.length) return false
    this.data.smartFolders = next
    this.persist()
    return true
  }

  muteThread(emailId: string, muted: boolean): { ok: boolean; affectedCount: number } {
    const target = this.data.emails.find((e) => e.id === emailId)
    if (!target) return { ok: false, affectedCount: 0 }
    const key = this.computeThreadKey(target)
    this.data.mutedThreadKeys = this.data.mutedThreadKeys || []
    if (muted) {
      if (!this.data.mutedThreadKeys.includes(key)) {
        this.data.mutedThreadKeys.push(key)
      }
    } else {
      this.data.mutedThreadKeys = this.data.mutedThreadKeys.filter((k) => k !== key)
    }

    let affectedCount = 0
    for (const email of this.data.emails) {
      if (this.computeThreadKey(email) !== key) continue
      email.isMuted = muted
      if (muted) {
        const kind = this.data.folders.find((f) => f.id === email.folderId)?.kind
        if (kind !== 'trash' && kind !== 'sent' && kind !== 'drafts') {
          email.previousFolderId = email.folderId
          email.folderId = this.resolveFolderId(email.accountId, 'trash')
          email.isRead = true
        }
      }
      affectedCount++
    }
    this.persist()
    return { ok: true, affectedCount }
  }

  cleanUpThread(emailId: string): { ok: boolean; removedCount: number; removedIds: string[] } {
    const target = this.data.emails.find((e) => e.id === emailId)
    if (!target) return { ok: false, removedCount: 0, removedIds: [] }
    const key = this.computeThreadKey(target)
    const threadEmails = this.data.emails.filter((e) => {
      if (this.computeThreadKey(e) !== key) return false
      const kind = this.data.folders.find((f) => f.id === e.folderId)?.kind
      return kind !== 'trash'
    })
    const items = threadEmails.map((email) => ({
      email,
      plainText: this.data.bodies[email.id]?.plainText || email.snippet || '',
    }))
    const redundantIds = findRedundantEmailsInThread(items)
    if (redundantIds.length === 0) {
      return { ok: true, removedCount: 0, removedIds: [] }
    }
    const idSet = new Set(redundantIds)
    for (const email of this.data.emails) {
      if (!idSet.has(email.id)) continue
      email.previousFolderId = email.folderId
      email.folderId = this.resolveFolderId(email.accountId, 'trash')
    }
    this.persist()
    return { ok: true, removedCount: redundantIds.length, removedIds: redundantIds }
  }

  sweepSender(
    senderEmail: string,
    mode: 'move_all' | 'keep_latest' | 'delete_older_10d' | 'delete_all',
    targetFolderIdOrAccountId?: string,
  ): { ok: boolean; affectedCount: number } {
    const needle = (senderEmail || '').trim().toLowerCase()
    if (!needle) return { ok: false, affectedCount: 0 }

    const explicitDestFolder = targetFolderIdOrAccountId
      ? this.data.folders.find((f) => f.id === targetFolderIdOrAccountId)
      : undefined
    const scopeAccountId =
      explicitDestFolder ? undefined : targetFolderIdOrAccountId

    const matching = this.data.emails
      .filter((e) => {
        if (scopeAccountId && scopeAccountId !== 'all_accounts' && e.accountId !== scopeAccountId) {
          return false
        }
        if ((e.senderEmail || '').toLowerCase() !== needle) return false
        const kind = this.data.folders.find((f) => f.id === e.folderId)?.kind
        return kind === 'inbox' || kind === 'custom'
      })
      .sort((a, b) => Date.parse(b.dateIso) - Date.parse(a.dateIso))

    const cutoff10d = Date.now() - 10 * 24 * 60 * 60 * 1000
    const targets =
      mode === 'keep_latest'
        ? matching.slice(1)
        : mode === 'delete_older_10d'
          ? matching.filter((e) => Date.parse(e.dateIso) < cutoff10d)
          : matching

    for (const email of targets) {
      email.previousFolderId = email.folderId
      if (explicitDestFolder && mode === 'move_all') {
        email.folderId = explicitDestFolder.id
      } else {
        const destKind = mode === 'move_all' ? 'archive' : 'trash'
        email.folderId = this.resolveFolderId(email.accountId, destKind)
      }
    }
    if (targets.length > 0) this.persist()
    return { ok: true, affectedCount: targets.length }
  }

  getNotes(accountId?: string): MailNote[] {
    const list = this.data.notes || []
    const scoped =
      accountId && accountId !== 'all_accounts'
        ? list.filter((n) => !n.accountId || n.accountId === accountId)
        : list
    return [...scoped].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1
      return (b.updatedAtIso || '').localeCompare(a.updatedAtIso || '')
    })
  }

  upsertNote(input: Partial<MailNote> & { title: string; content: string }): MailNote {
    this.data.notes = this.data.notes || []
    const nowIso = new Date().toISOString()
    const existing = input.id ? this.data.notes.find((n) => n.id === input.id) : undefined
    if (existing) {
      existing.title = input.title.trim() || existing.title
      existing.content = input.content
      if (input.color !== undefined) existing.color = input.color
      if (input.isPinned !== undefined) existing.isPinned = Boolean(input.isPinned)
      if (input.tags !== undefined) existing.tags = input.tags
      existing.updatedAtIso = nowIso
      this.persist()
      return { ...existing }
    }
    const created: MailNote = {
      id: input.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      accountId:
        input.accountId && input.accountId !== 'all_accounts' ? input.accountId : undefined,
      sourceEmailId: input.sourceEmailId,
      title: input.title.trim() || 'Ghi chú mới',
      content: input.content || '',
      color: input.color || 'default',
      isPinned: Boolean(input.isPinned),
      tags: input.tags || [],
      updatedAtIso: nowIso,
    }
    this.data.notes.unshift(created)
    this.persist()
    return { ...created }
  }

  deleteNote(noteId: string): boolean {
    const list = this.data.notes || []
    const next = list.filter((n) => n.id !== noteId)
    if (next.length === list.length) return false
    this.data.notes = next
    this.persist()
    return true
  }
}
