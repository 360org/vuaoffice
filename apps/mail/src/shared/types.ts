import type { AiChatRequest, AiChatResponse, AiSettings } from '@genoffice/ai-provider'
import type { Lang } from '@genoffice/i18n'
import type { AiPanelPrefs } from '@genoffice/ui'

export type MailSecurityMode = 'ssl_tls' | 'starttls' | 'none'

export interface AutoReplyConfig {
  enabled: boolean
  startIso?: string
  endIso?: string
  message: string
}

export interface EmailAccount {
  id: string
  email: string
  name: string
  /** Tên đăng nhập máy chủ (tuỳ chọn; mặc định dùng email). */
  username?: string
  provider: 'google' | 'microsoft' | 'custom_imap'
  avatarUrl?: string
  isDefault?: boolean
  imapHost?: string
  imapPort?: number
  /** Phương thức mã hoá máy chủ thư đến (SSL/TLS, STARTTLS, hoặc Không mã hoá). */
  incomingSecurity?: MailSecurityMode
  smtpHost?: string
  smtpPort?: number
  /** Phương thức mã hoá máy chủ gửi thư SMTP (SSL/TLS, STARTTLS, hoặc Không mã hoá). */
  smtpSecurity?: MailSecurityMode
  /** Tên đăng nhập SMTP riêng (nếu khác máy chủ nhận). */
  smtpUsername?: string
  /** Cho phép chứng chỉ SSL tự ký / nội bộ (Self-Signed) của mail server doanh nghiệp. */
  allowSelfSignedCert?: boolean
  /** Tiền tố đường dẫn thư mục gốc IMAP (VD: INBOX. trên một số máy chủ cPanel/Dovecot). */
  imapRootPath?: string
  /** POP3: Giữ bản sao thư trên máy chủ sau khi tải về. */
  pop3LeaveOnServer?: boolean
  /** POP3: Tự động xoá bản sao trên máy chủ sau N ngày (0 = không xoá). */
  pop3DeleteAfterDays?: number
  /** Chu kỳ tự động đồng bộ thư (phút). */
  syncIntervalMinutes?: number
  /** Giao thức nhận thư. Mặc định 'imap' khi không khai báo (tài khoản cũ). */
  incomingProtocol?: 'imap' | 'pop3'
  /** Tự động trả lời vắng mặt (Out of Office / Auto-Reply). */
  autoReply?: AutoReplyConfig
}

export interface UpdateAccountInput {
  email?: string
  name?: string
  username?: string
  provider?: 'google' | 'microsoft' | 'custom_imap'
  imapHost?: string
  imapPort?: number
  incomingSecurity?: MailSecurityMode
  smtpHost?: string
  smtpPort?: number
  smtpSecurity?: MailSecurityMode
  smtpUsername?: string
  smtpPassword?: string
  allowSelfSignedCert?: boolean
  imapRootPath?: string
  pop3LeaveOnServer?: boolean
  pop3DeleteAfterDays?: number
  syncIntervalMinutes?: number
  incomingProtocol?: 'imap' | 'pop3'
  password?: string
  autoReply?: AutoReplyConfig
}

export interface TestAccountConnectionInput {
  accountId?: string
  email: string
  username?: string
  provider?: 'google' | 'microsoft' | 'custom_imap'
  incomingProtocol: 'imap' | 'pop3'
  imapHost: string
  imapPort: number
  incomingSecurity?: MailSecurityMode
  smtpHost?: string
  smtpPort?: number
  smtpSecurity?: MailSecurityMode
  smtpUsername?: string
  smtpPassword?: string
  allowSelfSignedCert?: boolean
  password?: string
}

export interface MailDataLocationInfo {
  currentDir: string
  defaultDir: string
  isCustom: boolean
  dbPath: string
  attachmentsDir: string
  configFilePath: string
}

export interface ChangeDataLocationResult {
  ok: boolean
  canceled?: boolean
  location?: MailDataLocationInfo
  migratedFiles?: number
  error?: string
}

export interface TestAccountConnectionResult {
  ok: boolean
  incoming: { ok: boolean; message: string }
  outgoing?: { ok: boolean; message: string }
}

export type FolderKind =
  | 'inbox'
  | 'outbox'
  | 'sent'
  | 'drafts'
  | 'archive'
  | 'trash'
  | 'junk'
  | 'custom'

export const STANDARD_FOLDER_LABELS: Record<string, string> = {
  inbox: 'Hộp thư đến',
  outbox: 'Hộp thư đi',
  drafts: 'Thư nháp',
  sent: 'Thư đã gửi',
  junk: 'Thư rác',
  archive: 'Kho lưu trữ',
  trash: 'Thùng rác',
}

export type EmailFlagStatus = 'none' | 'flagged' | 'completed'
export type EmailPriority = 'high' | 'normal' | 'low'
export type EmailSensitivity = 'normal' | 'personal' | 'private' | 'confidential'
export type EmailSendStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'scheduled'
export type TodoRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface CustomMailCategory {
  id: string
  label: string
  colorVar: string
  softBgVar: string
}

export interface MailAutoCorrectRule {
  trigger: string
  replacement: string
}

export interface FocusProfile {
  id: string
  name: string
  accountIds: string[]
  muteNotifications?: boolean
}

export type SmartSearchField =
  | 'from'
  | 'to'
  | 'subject'
  | 'body'
  | 'has_attachment'
  | 'is_unread'
  | 'is_flagged'
  | 'category'
  | 'after'
  | 'before'

export interface SmartSearchCriterion {
  id: string
  field: SmartSearchField
  value: string
}

export interface SmartSearchFolder {
  id: string
  name: string
  accountId?: string
  criteria: SmartSearchCriterion[]
  queryText: string
  updatedAtIso: string
}

export interface MailNote {
  id: string
  accountId?: string
  sourceEmailId?: string
  title: string
  content: string
  color?: 'default' | 'yellow' | 'blue' | 'green' | 'purple' | 'rose'
  isPinned?: boolean
  tags?: string[]
  updatedAtIso: string
}

export interface CalDavConfig {
  id: string
  name: string
  url: string
  username: string
  password?: string
  enabled: boolean
  lastSyncedIso?: string
  lastError?: string
}

export interface CardDavConfig {
  id: string
  name: string
  url: string
  username: string
  password?: string
  enabled: boolean
  lastSyncedIso?: string
  lastError?: string
}

export interface OrgDirectoryConfig {
  type: 'odoo_vuahethong' | 'ldap'
  baseUrl: string
  database?: string
  username?: string
  apiKeyOrPassword?: string
  enabled: boolean
}

export interface SmimeVerifyResult {
  ok: boolean
  isSigned: boolean
  isEncrypted: boolean
  validSignatureFormat: boolean
  signerSubject?: string
  issuer?: string
  validFrom?: string
  validTo?: string
  expired?: boolean
  fingerprint256?: string
  error?: string
}

export interface MailColorCategoryDef {
  id: string
  label: string
  colorVar: string
  softBgVar: string
}

export const MAIL_COLOR_CATEGORIES: readonly MailColorCategoryDef[] = [
  { id: 'important', label: 'Quan trọng', colorVar: 'var(--mail-cat-red)', softBgVar: 'var(--mail-cat-red-soft)' },
  { id: 'work', label: 'Công việc', colorVar: 'var(--mail-cat-blue)', softBgVar: 'var(--mail-cat-blue-soft)' },
  { id: 'client', label: 'Khách hàng', colorVar: 'var(--mail-cat-green)', softBgVar: 'var(--mail-cat-green-soft)' },
  { id: 'followup', label: 'Cần theo dõi', colorVar: 'var(--mail-cat-orange)', softBgVar: 'var(--mail-cat-orange-soft)' },
  { id: 'finance', label: 'Tài chính', colorVar: 'var(--mail-cat-purple)', softBgVar: 'var(--mail-cat-purple-soft)' },
  { id: 'personal', label: 'Cá nhân', colorVar: 'var(--mail-cat-teal)', softBgVar: 'var(--mail-cat-teal-soft)' },
] as const

const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  red: 'important',
  blue: 'work',
  green: 'client',
  orange: 'followup',
  purple: 'finance',
  teal: 'personal',
}

export function getMailColorCategory(id: string): MailColorCategoryDef | undefined {
  const canonicalId = LEGACY_CATEGORY_ALIASES[id] ?? id
  return MAIL_COLOR_CATEGORIES.find((c) => c.id === canonicalId)
}

export interface ListUnsubscribeInfo {
  httpUrl?: string
  mailto?: string
  raw?: string
}

export interface EmailMetaPatch {
  flagStatus?: EmailFlagStatus
  categories?: string[]
  priority?: EmailPriority
  sensitivity?: EmailSensitivity
  isPinned?: boolean
  snoozedUntilIso?: string | null
  followUpStartIso?: string | null
  followUpDueIso?: string | null
  followUpReminderIso?: string | null
  isMuted?: boolean
}

export interface MailFolder {
  id: string
  accountId: string
  name: string
  kind: FolderKind
  iconName: string
  unreadCount: number
  totalCount: number
  isFavorite?: boolean
  /** Đường dẫn thư mục gốc trên máy chủ IMAP (VD: "INBOX", "[Gmail]/Sent Mail"). */
  remotePath?: string
  /** Ký tự phân tách phân cấp thư mục IMAP (VD: "/" hoặc "."). */
  delimiter?: string
  /** Thuộc tính RFC 6154 SPECIAL-USE (VD: "\\Sent", "\\Trash"). */
  specialUse?: string
  /** Trạng thái theo dõi thư mục (LSUB / SUBSCRIBE). */
  subscribed?: boolean
  /** Tổng dung lượng ước tính các thư trong thư mục (bytes). */
  sizeBytes?: number
}

export interface EmailAttachment {
  id: string
  filename: string
  sizeBytes: number
  mimeType: string
  url?: string
  contentBase64?: string
  /** Đường dẫn tệp đính kèm đã tách ra đĩa trong thư mục cache cục bộ (A4). */
  diskPath?: string
  contentId?: string
}

export interface EmailMessage {
  id: string
  accountId: string
  folderId: string
  threadId?: string
  /** UID nguyên bản trên máy chủ IMAP phục vụ đồng bộ 2 chiều (UID STORE/MOVE/EXPUNGE). */
  imapUid?: number
  /** Tên hộp thư IMAP mà thư này đang nằm trên máy chủ. */
  imapMailbox?: string
  /** Kích thước ước tính của thư (bytes) cho sắp xếp & thống kê dung lượng. */
  sizeBytes?: number
  senderName: string
  senderEmail: string
  recipientEmails: string[]
  ccEmails?: string[]
  bccEmails?: string[]
  subject: string
  snippet: string
  dateIso: string
  isRead: boolean
  isStarred: boolean
  /** Cờ theo dõi chuẩn Outlook: none / flagged / completed (đồng bộ ngược với isStarred). */
  flagStatus?: EmailFlagStatus
  /** Danh mục màu (Color Categories) gán cho email. */
  categories?: string[]
  /** Mức độ ưu tiên email. */
  priority?: EmailPriority
  /** Độ nhạy của thư (B6/C6): Bình thường / Cá nhân / Riêng tư / Tuyệt mật. */
  sensitivity?: EmailSensitivity
  /** Yêu cầu xác nhận chuyển phát SMTP (Delivery Receipt / DSN) (C6). */
  requestDeliveryReceipt?: boolean
  /** Địa chỉ Reply-To riêng khi gửi (C3). */
  replyTo?: string
  /** Gửi dưới danh nghĩa Alias (C3). */
  sendAsAlias?: string
  /** Header Resent-From cho thư chuyển tiếp nguyên gốc Redirect (C3). */
  resentFrom?: string
  /** Ngày bắt đầu / hạn chót / nhắc giờ của cờ theo dõi Follow-Up (D6). */
  followUpStartIso?: string
  followUpDueIso?: string
  followUpReminderIso?: string
  /** Chuỗi thư đang bị tắt tiếng (Ignore / Mute Conversation) (D5). */
  isMuted?: boolean
  /** Ghim thư lên đầu danh sách. */
  isPinned?: boolean
  /** Trạng thái gửi SMTP (chủ yếu dùng trong Hộp thư đi / Outbox). */
  sendStatus?: EmailSendStatus
  /** Lý do gửi SMTP thất bại để hiển thị và cho phép Thử lại. */
  sendError?: string
  /** Thời điểm hẹn gửi (Scheduled Send). */
  scheduledAtIso?: string
  /** Thời điểm tạm hoãn thư đến khi nhắc lại (Snooze). */
  snoozedUntilIso?: string
  /** Thông tin hủy đăng ký 1 chạm từ header List-Unsubscribe. */
  listUnsubscribe?: ListUnsubscribeInfo
  /** Danh sách địa chỉ email được nhắc bằng @mention trong thư. */
  mentions?: string[]
  /** Yêu cầu xác nhận đã đọc (Disposition-Notification-To). */
  requestReadReceipt?: boolean
  /** Địa chỉ nhận xác nhận đã đọc trích từ header Disposition-Notification-To của thư đến (B4). */
  readReceiptTo?: string
  /** Thời điểm đã gửi xác nhận đã đọc (MDN) cho thư này (B4). */
  readReceiptSentAtIso?: string
  /** Thời điểm và ID thư bạn đã trả lời cho email này (Infobar B4). */
  repliedAtIso?: string
  repliedEmailId?: string
  /** Thời điểm và ID thư bạn đã chuyển tiếp email này (Infobar B4). */
  forwardedAtIso?: string
  forwardedEmailId?: string
  /** Trạng thái phản hồi lời mời họp .ics (B1). */
  meetingRsvpStatus?: 'accepted' | 'tentative' | 'declined' | 'proposed'
  isImportant?: boolean
  isDraft?: boolean
  previousFolderId?: string
  hasAttachments: boolean
  attachments?: EmailAttachment[]
  category?: 'focused' | 'other'
}

export interface EmailBody {
  emailId: string
  html: string
  plainText: string
  /** Header gốc RFC 5322 để hỗ trợ Xem nguồn thư (View Message Source). */
  rawHeaders?: string
}

export interface MailOp {
  id: string
  opType:
    | 'mark_read'
    | 'mark_unread'
    | 'delete'
    | 'archive'
    | 'move_folder'
    | 'send_draft'
    | 'imap_flags'
    | 'imap_move'
    | 'imap_delete'
    | 'imap_expunge'
    | 'imap_append'
    | 'imap_folder_create'
    | 'imap_folder_rename'
    | 'imap_folder_delete'
    | 'imap_folder_subscribe'
  emailId: string
  payloadJson: string
  createdAt: number
}

export interface ContactInfo {
  id: string
  accountId?: string
  name: string
  email: string
  jobTitle?: string
  department?: string
  company?: string
  phone?: string
  isFavorite?: boolean
  source?: 'synced_email' | 'google' | 'microsoft' | 'manual'
  emailCount?: number
  lastContactedIso?: string
  notes?: string
}

export interface SyncContactsResult {
  syncedCount: number
  contacts: ContactInfo[]
  error?: string
}

export interface ContactGroup {
  id: string
  accountId?: string
  name: string
  description?: string
  /** Danh sách email thành viên trong nhóm phân phối (F1). */
  members: Array<{ email: string; name?: string }>
  updatedAtIso?: string
}

export interface ContactInteractionHistory {
  email: string
  emails: EmailMessage[]
  meetings: CalendarEvent[]
}

export interface DuplicateContactCluster {
  key: string
  reason: 'same_email' | 'same_name' | 'same_phone'
  contacts: ContactInfo[]
}

export interface CalendarEvent {
  id: string
  uid?: string
  accountId?: string
  sourceEmailId?: string
  feedId?: string
  calendarName?: string
  title: string
  startIso: string
  endIso: string
  location?: string
  meetingUrl?: string
  description?: string
  organizer?: string
  attendees?: string[]
  /** Khách mời tuỳ chọn (E1). */
  optionalAttendees?: string[]
  /** Trạng thái RSVP của từng khách mời (email -> accepted/tentative/declined/needs_action) (E1). */
  attendeeStatuses?: Record<string, 'accepted' | 'tentative' | 'declined' | 'needs_action'>
  /** Số phiên bản iTIP SEQUENCE (tăng mỗi lần cập nhật/huỷ họp) (E1). */
  sequence?: number
  /** Trạng thái cuộc họp: CONFIRMED hoặc CANCELLED (E1). */
  meetingStatus?: 'confirmed' | 'cancelled'
  /** Chuỗi lặp RFC 5545 RRULE (VD: FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE;COUNT=10) (E2). */
  recurrenceRule?: string
  /** Danh sách mốc ISO ngày ngoại lệ bị bỏ qua/sửa riêng khỏi chuỗi lặp (E2). */
  exceptionDates?: string[]
  /** Số phút nhắc trước giờ họp (VD: 15, 30, 60; 0 = đúng giờ; undefined = tắt) (E2). */
  reminderMinutes?: number
  /** Mốc ISO tạm hoãn nhắc lịch (Snooze) (E2). */
  snoozeUntilIso?: string
  /** Đã bấm Bỏ qua nhắc lịch cho sự kiện này (E2). */
  reminderDismissed?: boolean
  isAllDay?: boolean
  category?: 'work' | 'personal' | 'important'
  color?: string
  /** UID của lời mời họp .ics để đồng bộ RSVP tránh tạo trùng sự kiện (B1). */
  icsUid?: string
}

export interface MailtoPayload {
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject?: string
  body?: string
}

export interface ExternalMailFilePayload {
  kind: 'ics' | 'vcf' | 'emltpl' | 'mbox' | 'olm' | 'pst'
  filePath: string
  importedCount?: number
  summary?: string
}

export interface CalendarFeed {
  id: string
  accountId?: string
  name: string
  url: string
  color: string
  enabled: boolean
  lastSyncedIso?: string
  lastError?: string
}

export interface TodoSubtask {
  id: string
  title: string
  done: boolean
}

export interface TodoItem {
  id: string
  accountId?: string
  sourceEmailId?: string
  title: string
  isCompleted: boolean
  dueDateIso?: string
  priority?: 'high' | 'normal' | 'low'
  category?: 'work' | 'personal' | 'urgent' | 'email'
  /** Lặp lại công việc định kỳ (G2). */
  recurrence?: TodoRecurrence
  /** Danh sách việc con (Subtasks) (G2). */
  subtasks?: TodoSubtask[]
  /** Nhãn màu tuỳ chỉnh cho công việc (G2). */
  colorTag?: string
  notes?: string
  createdAtIso?: string
}

export type BrainFactCategory = 'relationship' | 'project' | 'rhythm' | 'style' | 'custom'

export interface BrainFact {
  id: string
  category: BrainFactCategory
  text: string
  source: 'auto' | 'ai' | 'manual'
  updatedAtIso: string
}

export interface BrainIdentity {
  name: string
  role: string
  company: string
  languages: string
  workingHours: string
  communicationStyle: string
}

export interface BrainProfile {
  accountId: string
  analyzedEmailCount: number
  updatedAtIso: string
  identity: BrainIdentity
  facts: BrainFact[]
}

export type MailRuleConditionField = 'from' | 'to' | 'subject' | 'body' | 'has_attachment'
export type MailRuleActionType =
  | 'move_folder'
  | 'mark_read'
  | 'flag'
  | 'category'
  | 'archive'
  | 'delete'
  | 'junk'

export interface MailRule {
  id: string
  accountId?: string
  name: string
  enabled: boolean
  conditionField: MailRuleConditionField
  conditionValue: string
  actionType: MailRuleActionType
  actionValue?: string
}

export type QuickStepAction =
  | { type: 'mark_read' }
  | { type: 'mark_unread' }
  | { type: 'flag' }
  | { type: 'archive' }
  | { type: 'delete' }
  | { type: 'junk' }
  | { type: 'move_folder'; folderId: string }
  | { type: 'category'; categoryId: string }

export interface QuickStep {
  id: string
  name: string
  shortcut?: string
  actions: QuickStepAction[]
}

export interface MailSignature {
  id: string
  name: string
  /** Gắn riêng cho 1 tài khoản, hoặc undefined = dùng chung mọi tài khoản. */
  accountId?: string
  html: string
  updatedAtIso: string
}

export interface AccountSignatureAssignment {
  newMailSignatureId?: string
  replyForwardSignatureId?: string
}

export interface MailAppSettings {
  focusedInboxEnabled: boolean
  notificationsEnabled: boolean
  notificationSound: boolean
  autoMarkReadSeconds: number
  undoSendSeconds: number
  aiAutoSummarize: boolean
  aiSmartReplyEnabled: boolean
  attachReminderEnabled: boolean
  /** Chặn ảnh ngoài (http/https) mặc định để chống tracking pixel như Microsoft Outlook. */
  blockExternalImages: boolean
  /** Danh sách email/domain người gửi được phép tự động tải ảnh ngoài. */
  trustedExternalImageSenders: string[]
  /** Gán chữ ký mặc định theo từng accountId (tách riêng Thư mới và Trả lời/Chuyển tiếp). */
  signatureDefaults?: Record<string, AccountSignatureAssignment>
  /** Chế độ làm việc ngoại tuyến chủ động (Work Offline / Go Online). */
  workOffline?: boolean
  /** Vị trí khung đọc thư (D3): Phải / Dưới / Tắt. */
  readingPanePosition?: 'right' | 'bottom' | 'off'
  /** Bảng gõ tắt AutoCorrect tuỳ chỉnh (C5). */
  autoCorrectRules?: MailAutoCorrectRule[]
  /** Danh sách Alias gửi thư theo tài khoản (C3): accountId -> emails[]. */
  sendAsAliases?: Record<string, string[]>
  /** Danh mục màu tuỳ chỉnh CRUD (D6). */
  customCategories?: CustomMailCategory[]
  /** Múi giờ phụ hiển thị song song trong Lịch (E3 Dual Timezone). */
  secondaryTimeZone?: string
  /** Cấu hình đồng bộ CalDAV 2 chiều (E3). */
  calDavConfigs?: CalDavConfig[]
  /** Cấu hình đồng bộ CardDAV 2 chiều (F3). */
  cardDavConfigs?: CardDavConfig[]
  /** Cấu hình tra cứu Danh bạ Tổ chức Odoo / LDAP (F3). */
  orgDirectoryConfig?: OrgDirectoryConfig
  /** Hồ sơ Tập trung (Focus Profiles) (H3). */
  focusProfiles?: FocusProfile[]
  activeFocusProfileId?: string | null
  spamFilterLevel: 'standard' | 'strict' | 'exclusive'
  defaultComposeFont: string
  defaultFontSize: string
}

export type MailSortField =
  | 'date'
  | 'sender'
  | 'subject'
  | 'size'
  | 'flag'
  | 'category'
  | 'attachments'

export type MailSortDir = 'desc' | 'asc'

export type ReadingPanePosition = 'right' | 'bottom' | 'off'

export type MeetingRsvpAction = 'accepted' | 'tentative' | 'declined' | 'proposed'

export interface MeetingInviteSummary {
  uid: string
  title: string
  startIso: string
  endIso: string
  isAllDay?: boolean
  location?: string
  meetingUrl?: string
  description?: string
  organizer?: string
  attendees: string[]
  method?: string
  attachmentId?: string
}

export interface MeetingRsvpRequest {
  emailId: string
  accountId: string
  action: MeetingRsvpAction
  invite: MeetingInviteSummary
  note?: string
  proposedStartIso?: string
  proposedEndIso?: string
}

export interface MeetingRsvpResult {
  ok: boolean
  status: MeetingRsvpAction
  eventId?: string
  replySent?: boolean
  error?: string
}

export interface SaveAllAttachmentsResult {
  saved: boolean
  canceled?: boolean
  filePath?: string
  count?: number
  error?: string
}

export interface ImapQuotaInfo {
  accountId: string
  mailbox: string
  usedBytes: number
  limitBytes: number
  percent: number
  source: 'imap_quota' | 'local_estimate'
  updatedAtIso: string
}

export interface MailFolderSizeStat {
  folderId: string
  accountId: string
  name: string
  kind: FolderKind
  emailCount: number
  sizeBytes: number
}

export interface MailStorageStats {
  engine: 'sqlite_wal_fts5' | 'json_fallback'
  dbPath: string
  dbSizeBytes: number
  attachmentsDir: string
  attachmentsCount: number
  attachmentsSizeBytes: number
  emailCount: number
  ftsIndexedCount: number
  folderSizes: MailFolderSizeStat[]
}

export interface RepairDbResult {
  ok: boolean
  integrity: string
  reindexedCount: number
  removedOrphanAttachments: number
  sizeBeforeBytes: number
  sizeAfterBytes: number
  error?: string
}

export interface LoadOlderMessagesResult {
  loadedCount: number
  hasMore: boolean
  oldestUid?: number
  error?: string
}

// =========================================================================
// Native Exchange → IMAP Mailbox Migration & Zero-Touch Address Sanitizer
// =========================================================================

export interface MailboxSanitizeReport {
  accountId?: string
  scannedEmails: number
  cleanedEmails: number
  resolvedExchangeAddresses: number
  cleanedQuotedAddresses: number
  dedupedRecipients: number
  cleanedContacts: number
  removedInvalidContacts: number
  unresolvedExchangeCount: number
  unresolvedSamples: string[]
}

export type ExchangeMigrationSourceMode =
  | 'exchange_server_to_imap'
  | 'local_mailbox_to_imap'
  | 'files_to_imap'

export interface ImapEndpointConfig {
  host: string
  port: number
  tls: boolean
  user: string
  pass?: string
  accessToken?: string
  authType?: 'password' | 'app_password' | 'oauth2'
}

export interface ExchangeMigrationFolderOption {
  remotePath: string
  name: string
  kind: FolderKind
  noSelect?: boolean
}

export interface ExchangeMigrationConfig {
  mode: ExchangeMigrationSourceMode
  /** Mode `exchange_server_to_imap`: nguồn IMAP/Exchange server (hoặc dùng accountId nguồn đã lưu) */
  sourceAccountId?: string
  sourceServer?: ImapEndpointConfig
  /** Mode `files_to_imap`: danh sách file `.eml` / `.mbox` từ máy tính */
  sourceFilePaths?: string[]
  /** Đích IMAP: chọn tài khoản IMAP có sẵn trong VuaOffice HOẶC nhập máy chủ IMAP trực tiếp */
  targetAccountId?: string
  targetServer?: ImapEndpointConfig
  /** Tên thư mục đích cho chế độ `files_to_imap` (mặc định `INBOX`) */
  targetFolderForFiles?: string
  /** Danh sách đường dẫn thư mục nguồn cần chuyển (rỗng = toàn bộ) */
  selectedFolders?: string[]
  /** Bỏ qua thư đã có cùng Message-ID trên IMAP đích (mặc định true) */
  skipDuplicates?: boolean
  /** Tự động chuẩn hóa header EX:/X.500/IMCEAEX và dấu nháy Exchange trước khi APPEND (mặc định true) */
  sanitizeExchangeHeaders?: boolean
  /** Tự động đồng bộ & làm sạch lại hộp thư cục bộ sau khi migrate xong (mặc định true) */
  autoResyncAfter?: boolean
  /** Domain dự phòng khi giải mã LegacyExchangeDN có alias rõ ràng (tùy chọn) */
  fallbackDomain?: string
  /** Bảng ánh xạ thủ công (mỗi mục: LegacyDN/Tên hiển thị → email SMTP) */
  explicitAddressMap?: Record<string, string>
}

export interface ExchangeMigrationProgress {
  jobId: string
  phase:
    | 'connecting'
    | 'scanning'
    | 'sanitizing'
    | 'migrating'
    | 'finalizing'
    | 'completed'
    | 'cancelled'
    | 'error'
  currentFolder?: string
  completedFolders: number
  totalFolders: number
  migratedMessages: number
  skippedDuplicates: number
  sanitizedAddresses: number
  failedMessages: number
  totalMessages: number
  percent: number
  message: string
}

export interface ExchangeMigrationResult {
  ok: boolean
  jobId: string
  cancelled?: boolean
  foldersCreated: number
  migratedMessages: number
  skippedDuplicates: number
  sanitizedAddresses: number
  resolvedExchangeCount: number
  failedMessages: number
  unresolvedExchange: string[]
  errors: string[]
  durationMs: number
  localSanitizeReport?: MailboxSanitizeReport
}

export interface SyncStatus {
  isSyncing: boolean
  workOffline?: boolean
  idleActiveAccounts?: string[]
  lastSyncTimeIso: string | null
  syncedCount: number
  pendingOpsCount: number
  error: string | null
}

export interface SyncProgressEvent {
  phase: 'sending' | 'receiving' | 'completed' | 'error'
  message: string
  accountEmail?: string
  accountState?: 'running' | 'completed' | 'error'
  completed?: number
  total?: number
  pendingOpsCount?: number
}

export interface SaveAttachmentResult {
  saved: boolean
  canceled?: boolean
  filePath?: string
  error?: string
}

export interface AttachmentMeta {
  path: string
  name: string
  ext: string
  sizeBytes: number
}

export interface AttachmentAddResult {
  accepted: AttachmentMeta[]
  rejected: string[]
}

export interface AttachmentReadResult {
  ok: boolean
  error?: string
  name?: string
  totalChars?: number
  text?: string
  offset?: number
}

export interface AttachmentImageResult {
  ok: boolean
  base64?: string
  mime?: string
  error?: string
}

export interface ThreadEmailItem {
  email: EmailMessage
  folderKind?: FolderKind
  body: EmailBody | null
}

export interface VuaMailApi {
  getAccounts: () => Promise<EmailAccount[]>
  addAccount: (account: {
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
    smtpPassword?: string
    allowSelfSignedCert?: boolean
    imapRootPath?: string
    pop3LeaveOnServer?: boolean
    pop3DeleteAfterDays?: number
    syncIntervalMinutes?: number
    incomingProtocol?: 'imap' | 'pop3'
    password?: string
  }) => Promise<EmailAccount>
  updateAccount: (accountId: string, patch: UpdateAccountInput) => Promise<EmailAccount | null>
  testAccountConnection: (input: TestAccountConnectionInput) => Promise<TestAccountConnectionResult>
  removeAccount: (accountId: string) => Promise<boolean>
  setPrimaryAccount: (accountId: string) => Promise<boolean>
  getFolders: (accountId: string) => Promise<MailFolder[]>
  getEmails: (folderId: string, category?: 'focused' | 'other') => Promise<EmailMessage[]>
  getEmailById?: (emailId: string) => Promise<EmailMessage | null>
  getEmailBody: (emailId: string) => Promise<EmailBody | null>
  getThreadEmails?: (emailId: string) => Promise<ThreadEmailItem[]>
  markRead: (emailId: string, isRead: boolean) => Promise<void>
  toggleStarred: (emailId: string) => Promise<boolean>
  deleteEmail: (emailId: string) => Promise<void>
  archiveEmail: (emailId: string) => Promise<void>
  moveEmail: (emailId: string, targetFolderId: string, targetAccountId?: string) => Promise<boolean>
  restoreEmail: (emailId: string) => Promise<{ success: boolean; restoredFolderId?: string }>
  sendEmail: (draft: {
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
    /** Đánh dấu email nguồn để cập nhật Infobar "Bạn đã trả lời / chuyển tiếp lúc..." (B4). */
    sourceEmailId?: string
    sourceAction?: 'reply' | 'replyAll' | 'forward' | 'redirect'
  }) => Promise<{ success: boolean; emailId?: string; smtpSent?: boolean; scheduled?: boolean; error?: string }>
  saveDraft?: (draft: {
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
  }) => Promise<EmailMessage>
  deleteDraft?: (draftId: string) => Promise<boolean>
  cancelScheduledSend?: (emailId: string) => Promise<{ success: boolean; draftHtml?: string; email?: EmailMessage }>
  snoozeEmail?: (emailId: string, snoozeUntilIso: string | null) => Promise<EmailMessage | null>
  unsubscribeEmail?: (emailId: string) => Promise<{ ok: boolean; method?: 'http' | 'mailto'; message?: string; error?: string }>
  getEmailSource?: (emailId: string) => Promise<{ headers: string; bodyPreview: string; rawEml: string } | null>
  // Folder CRUD & Bulk Actions
  createFolder?: (accountId: string, name: string) => Promise<MailFolder>
  renameFolder?: (folderId: string, name: string) => Promise<MailFolder | null>
  deleteFolder?: (folderId: string) => Promise<boolean>
  markAllRead?: (folderId: string) => Promise<number>
  emptyFolder?: (folderId: string) => Promise<number>
  // Settings, Signatures, Blocked Senders, Rules & Quick Steps
  getMailSettings?: () => Promise<MailAppSettings>
  updateMailSettings?: (patch: Partial<MailAppSettings>) => Promise<MailAppSettings>
  getSignatures?: () => Promise<MailSignature[]>
  upsertSignature?: (sig: { id?: string; name: string; accountId?: string; html: string }) => Promise<MailSignature>
  deleteSignature?: (signatureId: string) => Promise<boolean>
  getBlockedSenders?: () => Promise<string[]>
  addBlockedSender?: (pattern: string) => Promise<string[]>
  removeBlockedSender?: (pattern: string) => Promise<string[]>
  getMailRules?: () => Promise<MailRule[]>
  upsertMailRule?: (rule: Omit<MailRule, 'id'> & { id?: string }) => Promise<MailRule>
  deleteMailRule?: (ruleId: string) => Promise<boolean>
  runMailRules?: (accountId?: string) => Promise<{ matchedCount: number }>
  getQuickSteps?: () => Promise<QuickStep[]>
  upsertQuickStep?: (step: Omit<QuickStep, 'id'> & { id?: string }) => Promise<QuickStep>
  deleteQuickStep?: (stepId: string) => Promise<boolean>
  runQuickStep?: (stepId: string, emailId: string) => Promise<{ ok: boolean; email?: EmailMessage | null }>
  // Email Brain
  getBrainProfile?: (accountId: string) => Promise<BrainProfile | null>
  analyzeBrain?: (accountId: string) => Promise<BrainProfile | null>
  upsertBrainFact?: (
    accountId: string,
    fact: { id?: string; category: BrainFactCategory; text: string; source?: 'manual' | 'ai' | 'auto' },
  ) => Promise<BrainProfile | null>
  deleteBrainFact?: (accountId: string, factId: string) => Promise<BrainProfile | null>
  updateBrainIdentity?: (accountId: string, patch: Partial<BrainIdentity>) => Promise<BrainProfile | null>
  // Calendar & iCal
  getCalendarEvents?: (accountId?: string) => Promise<CalendarEvent[]>
  upsertCalendarEvent?: (event: Partial<CalendarEvent> & { title: string; startIso: string; endIso: string }) => Promise<CalendarEvent>
  deleteCalendarEvent?: (eventId: string) => Promise<boolean>
  getCalendarFeeds?: () => Promise<CalendarFeed[]>
  addCalendarFeed?: (feed: { name: string; url: string; color?: string; accountId?: string }) => Promise<{ feed: CalendarFeed; importedCount: number; error?: string }>
  removeCalendarFeed?: (feedId: string) => Promise<boolean>
  syncCalendarFeeds?: () => Promise<{ syncedCount: number; errors: string[] }>
  importIcsText?: (icsText: string, meta?: { accountId?: string; calendarName?: string }) => Promise<CalendarEvent[]>
  // To-Do
  getTodos?: (accountId?: string) => Promise<TodoItem[]>
  upsertTodo?: (todo: Partial<TodoItem> & { title: string }) => Promise<TodoItem>
  deleteTodo?: (todoId: string) => Promise<boolean>
  // Batch 2.1: Offline mode, IMAP Pagination, SQLite FTS5, Quota & DB Maintenance
  setWorkOffline?: (offline: boolean) => Promise<SyncStatus>
  loadOlderMessages?: (folderId: string, limit?: number) => Promise<LoadOlderMessagesResult>
  searchFullText?: (query: string, accountId?: string) => Promise<EmailMessage[]>
  getStorageStats?: () => Promise<MailStorageStats>
  getAccountQuota?: (accountId: string) => Promise<ImapQuotaInfo | null>
  repairAndCompactDb?: () => Promise<RepairDbResult>
  emptyLocalCache?: (accountId?: string) => Promise<{ clearedEmails: number; freedBytes: number }>
  subscribeFolder?: (folderId: string, subscribed: boolean) => Promise<boolean>
  // Data File Location Mapping (Outlook-style Data Files)
  getDataLocation?: () => Promise<MailDataLocationInfo>
  pickDataLocation?: () => Promise<string | null>
  changeDataLocation?: (
    targetDir: string,
    mode?: 'migrate' | 'attach',
  ) => Promise<ChangeDataLocationResult>
  resetDataLocation?: (mode?: 'migrate' | 'attach') => Promise<ChangeDataLocationResult>
  openDataFolder?: () => Promise<boolean>
  // Exchange → IMAP Native Migration & Zero-Touch Sanitizer
  sanitizeMailboxExchange?: (accountId?: string) => Promise<MailboxSanitizeReport>
  migrateExchangeTestConn?: (
    cfg: ImapEndpointConfig,
  ) => Promise<{ ok: boolean; protocol: string; message: string }>
  migrateExchangeListFolders?: (input: {
    sourceAccountId?: string
    sourceServer?: ImapEndpointConfig
  }) => Promise<ExchangeMigrationFolderOption[]>
  migrateExchangePickFiles?: () => Promise<string[]>
  migrateExchangeStart?: (config: ExchangeMigrationConfig) => Promise<ExchangeMigrationResult>
  migrateExchangeCancel?: (jobId: string) => Promise<boolean>
  onMigrateExchangeProgress?: (
    handler: (progress: ExchangeMigrationProgress) => void,
  ) => () => void
  retrySendEmail?: (emailId: string) => Promise<{ sent: boolean; error?: string }>
  updateEmailMeta?: (emailId: string, patch: EmailMetaPatch) => Promise<EmailMessage | null>
  pickMailAttachments?: () => Promise<EmailAttachment[]>
  openAttachment: (attachment: EmailAttachment, emailId?: string) => Promise<boolean>
  saveAttachment?: (attachment: EmailAttachment, emailId?: string) => Promise<SaveAttachmentResult>
  saveAllAttachmentsZip?: (
    emailId: string,
    attachments?: EmailAttachment[],
  ) => Promise<SaveAllAttachmentsResult>
  startAttachmentDrag?: (attachment: EmailAttachment, emailId?: string) => void
  removeAttachment?: (emailId: string, attachmentId: string) => Promise<EmailMessage | null>
  // Batch 2.2: Favorite Folder Toggle, ICS Meeting RSVP & Read Receipt MDN
  toggleFolderFavorite?: (folderId: string, isFavorite: boolean) => Promise<MailFolder | null>
  respondMeetingInvite?: (req: MeetingRsvpRequest) => Promise<MeetingRsvpResult>
  sendReadReceipt?: (emailId: string) => Promise<{ ok: boolean; error?: string }>
  // Batch 2.3: E1/E2 Meeting Lifecycle & Recurrence, F1/F2 Contact Groups/VCF/CSV/History, H1/H2 Import/Export & OS Mailto/Badge
  sendMeetingAction?: (req: {
    eventId: string
    action: 'request' | 'cancel'
    comment?: string
  }) => Promise<{ ok: boolean; sentCount: number; error?: string }>
  snoozeOrDismissReminder?: (req: {
    eventId: string
    action: 'snooze' | 'dismiss'
    snoozeMinutes?: number
  }) => Promise<CalendarEvent | null>
  getContactGroups?: (accountId?: string) => Promise<ContactGroup[]>
  upsertContactGroup?: (group: Partial<ContactGroup> & { name: string; members: Array<{ email: string; name?: string }> }) => Promise<ContactGroup>
  deleteContactGroup?: (groupId: string) => Promise<boolean>
  importContactsFile?: (
    format?: 'vcf' | 'csv',
    content?: string,
    accountId?: string,
  ) => Promise<{ importedCount: number; contacts: ContactInfo[]; canceled?: boolean; error?: string }>
  exportContactsFile?: (
    format: 'vcf' | 'csv',
    accountId?: string,
  ) => Promise<{ saved: boolean; canceled?: boolean; filePath?: string; content?: string; count: number; error?: string }>
  mergeDuplicateContacts?: (keepId: string, mergeIds: string[]) => Promise<ContactInfo | null>
  getContactHistory?: (email: string) => Promise<ContactInteractionHistory>
  importMailboxArchive?: (req: {
    format?: 'mbox' | 'olm' | 'pst' | 'emltpl'
    filePath?: string
    rawBase64?: string
    accountId?: string
    folderId?: string
  }) => Promise<{
    ok: boolean
    canceled?: boolean
    importedCount: number
    format: string
    template?: { name: string; subject: string; bodyHtml: string; to: string[]; cc: string[] }
    error?: string
  }>
  exportFolderMbox?: (
    folderIdOrAccountId: string,
    scope?: 'inbox' | 'sent' | 'all',
  ) => Promise<{ saved: boolean; canceled?: boolean; filePath?: string; count: number; error?: string }>
  updateUnreadBadge?: (unreadCount?: number) => Promise<number>
  onMailtoReceived?: (handler: (payload: MailtoPayload) => void) => () => void
  onExternalFileOpened?: (handler: (payload: ExternalMailFilePayload) => void) => () => void
  // Batch 2.4: B5-H3
  verifySmime?: (emailId: string) => Promise<SmimeVerifyResult>
  getSmartFolders?: () => Promise<SmartSearchFolder[]>
  upsertSmartFolder?: (
    folder: Omit<SmartSearchFolder, 'id' | 'updatedAtIso'> & { id?: string },
  ) => Promise<SmartSearchFolder>
  deleteSmartFolder?: (folderId: string) => Promise<boolean>
  muteThread?: (emailId: string, muted: boolean) => Promise<{ ok: boolean; affectedCount: number }>
  cleanUpThread?: (emailId: string) => Promise<{ ok: boolean; removedCount: number; removedIds: string[] }>
  sweepSender?: (
    senderEmail: string,
    mode: 'move_all' | 'keep_latest' | 'delete_all',
    accountId?: string,
  ) => Promise<{ ok: boolean; affectedCount: number }>
  getNotes?: (accountId?: string) => Promise<MailNote[]>
  upsertNote?: (
    note: Partial<MailNote> & { title: string; content: string },
  ) => Promise<MailNote>
  deleteNote?: (noteId: string) => Promise<boolean>
  syncCalDav?: (configId?: string) => Promise<{ ok: boolean; pulled: number; pushed: number; errors: string[] }>
  syncCardDav?: (configId?: string) => Promise<{ ok: boolean; pulled: number; pushed: number; errors: string[] }>
  searchOrgDirectory?: (query: string) => Promise<{ ok: boolean; contacts: ContactInfo[]; source: string; error?: string }>
  autodiscoverAccount?: (email: string) => Promise<{
    found: boolean
    source: string
    displayName?: string
    imapHost: string
    imapPort: number
    incomingSecurity: MailSecurityMode
    smtpHost: string
    smtpPort: number
    smtpSecurity: MailSecurityMode
    note?: string
  }>
  syncNow: () => Promise<SyncStatus>
  getSyncStatus: () => Promise<SyncStatus>
  onSyncProgress?: (handler: (progress: SyncProgressEvent) => void) => () => void
  onSyncCompleted?: (handler: (status: SyncStatus) => void) => () => void
  startOAuthFlow: (
    provider:
      | 'google'
      | 'microsoft'
      | 'microsoft_personal'
      | '360'
      | 'icloud'
      | 'yahoo'
      | 'exchange'
      | 'auto',
    emailHint?: string,
  ) => Promise<{
    success: boolean
    account?: EmailAccount
    error?: string
  }>
  reopenOAuthBrowser?: () => Promise<boolean>
  cancelOAuthFlow: () => Promise<boolean>
  getAppVersion?: () => Promise<string>
  openEmailPopup?: (emailId: string) => Promise<boolean>
  printEmail?: (emailId: string) => Promise<boolean>
  saveEmailEml?: (emailId: string) => Promise<boolean>
  getContacts?: (accountId?: string) => Promise<ContactInfo[]>
  syncContacts?: (accountId?: string) => Promise<SyncContactsResult>
  upsertContact?: (contact: Partial<ContactInfo> & { email: string; name: string }) => Promise<ContactInfo>
  deleteContact?: (contactId: string) => Promise<boolean>
  getAiSettings?: () => Promise<AiSettings>
  setAiSettings?: (settings: AiSettings) => Promise<void>
  onAiSettingsChanged?: (handler: () => void) => () => void
  openAiModelSettings?: () => Promise<void>
  openSkillsSettings?: () => Promise<void>
  skillsList?: () => Promise<Array<{ name: string; description: string; relevant?: boolean }>>
  skillText?: (name: string) => Promise<string>
  gskStatus?: () => Promise<{ loggedIn: boolean }>
  aiChat?: (request: AiChatRequest) => Promise<AiChatResponse>
  aiStream?: (request: any) => Promise<void>
  aiStreamCancel?: (requestId: string) => Promise<void>
  onAiStream?: (handler: (chunk: any) => void) => () => void
  openSourcePath?: (path: string) => Promise<void>
  pickAttachments?: () => Promise<AttachmentAddResult | null>
  addAttachmentPaths?: (paths: string[]) => Promise<AttachmentAddResult>
  addPastedImage?: (data: ArrayBuffer, ext: string) => Promise<AttachmentAddResult>
  readAttachment?: (path: string, offset: number, maxChars: number) => Promise<AttachmentReadResult>
  readAttachmentImage?: (path: string) => Promise<AttachmentImageResult>
  getPathForFile?: (file: File) => string
  getLanguage?: () => Promise<Lang>
  onLanguageChanged?: (handler: (lang: Lang) => void) => () => void
  getAiPanelPrefs?: () => Promise<AiPanelPrefs>
  setAiPanelPrefs?: (patch: Partial<AiPanelPrefs>) => Promise<AiPanelPrefs>
  onAiPanelPrefsChanged?: (handler: (prefs: AiPanelPrefs) => void) => () => void
  getTheme?: () => Promise<'light' | 'dark' | 'system'>
  onThemeChanged?: (handler: (theme: 'light' | 'dark' | 'system') => void) => () => void
}

declare global {
  interface Window {
    vuaMail?: VuaMailApi
  }
}
