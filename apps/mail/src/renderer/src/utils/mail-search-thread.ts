import {
  buildSmtpResolver,
  resolveInlineCidImages,
  sanitizeAddressList,
  sanitizeSingleAddress,
} from '@genoffice/mail-engine'
import {
  MAIL_COLOR_CATEGORIES,
  type CalendarEvent,
  type ContactInfo,
  type EmailBody,
  type EmailMessage,
  type MailFolder,
  type MailNote,
  type MailSortDir,
  type MailSortField,
  type MeetingInviteSummary,
  type TodoItem,
} from '../../../shared/types'

const COMMON_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  aacute: 'á',
  agrave: 'à',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  euml: 'ë',
  iacute: 'í',
  igrave: 'ì',
  icirc: 'î',
  iuml: 'ï',
  oacute: 'ó',
  ograve: 'ò',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  uacute: 'ú',
  ugrave: 'ù',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  yuml: 'ÿ',
  Aacute: 'Á',
  Agrave: 'À',
  Acirc: 'Â',
  Atilde: 'Ã',
  Eacute: 'É',
  Egrave: 'È',
  Ecirc: 'Ê',
  Iacute: 'Í',
  Igrave: 'Ì',
  Icirc: 'Î',
  Oacute: 'Ó',
  Ograve: 'Ò',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Uacute: 'Ú',
  Ugrave: 'Ù',
  Ucirc: 'Û',
  Yacute: 'Ý',
}

/** Giải mã HTML entities (kể cả &iacute;, &yacute;, &#225;, &#x1EA1;...) cho snippet email. */
export function decodeHtmlEntities(raw: string): string {
  if (!raw || !raw.includes('&')) return raw || ''
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full
    }
    return COMMON_HTML_ENTITIES[entity] ?? full
  })
}

/** Chuẩn hoá chuỗi tìm kiếm không phân biệt hoa/thường và không dấu tiếng Việt (kể cả đ/Đ). */
export function normalizeSearchText(raw: string): string {
  return decodeHtmlEntities(raw || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
}

export interface SmartSearchAttachmentHit {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
  email: EmailMessage
}

export interface SmartSearchActionHit {
  id: string
  label: string
  description: string
  shortcut?: string
  keywords: string
}

export interface SmartSearchAnythingResult {
  emails: EmailMessage[]
  attachments: SmartSearchAttachmentHit[]
  contacts: ContactInfo[]
  events: CalendarEvent[]
  todos: TodoItem[]
  notes: MailNote[]
  actions: SmartSearchActionHit[]
  totalCount: number
}

export const SMART_SEARCH_QUICK_ACTIONS: SmartSearchActionHit[] = [
  {
    id: 'compose',
    label: 'Soạn thư mới',
    description: 'Mở cửa sổ soạn email mới',
    shortcut: '⌘N',
    keywords: 'soan thu moi compose new mail write email gui thu',
  },
  {
    id: 'sync',
    label: 'Đồng bộ & Gửi/Nhận thư ngay',
    description: 'Kiểm tra thư mới từ tất cả tài khoản',
    shortcut: 'F9',
    keywords: 'dong bo sync refresh gui nhan cap nhat thu moi',
  },
  {
    id: 'new_meeting',
    label: 'Tạo lịch hẹn / cuộc họp mới',
    description: 'Thêm sự kiện vào Lịch VuaOffice',
    keywords: 'tao lich hen cuoc hop meeting calendar event',
  },
  {
    id: 'open_people',
    label: 'Mở Danh bạ (People)',
    description: 'Xem và quản lý danh sách liên hệ',
    keywords: 'danh ba lien he people contacts address book',
  },
  {
    id: 'open_calendar',
    label: 'Mở Lịch (Calendar)',
    description: 'Chuyển sang lịch làm việc',
    keywords: 'lich lam viec calendar schedule',
  },
  {
    id: 'open_todo',
    label: 'Mở Công việc (To-Do)',
    description: 'Quản lý danh sách việc cần làm',
    keywords: 'cong viec nhiem vu todo tasks',
  },
  {
    id: 'open_notes',
    label: 'Mở Ghi chú (Notes)',
    description: 'Xem và tạo ghi chú nhanh',
    keywords: 'ghi chu notes sticky note',
  },
  {
    id: 'open_ai',
    label: 'Bật / Tắt trợ lý VuaAI Pro',
    description: 'Tóm tắt, soạn thảo và phân tích hộp thư bằng AI',
    keywords: 'ai vuaai tro ly tom tat smart assistant',
  },
  {
    id: 'open_settings',
    label: 'Mở Cài đặt & Tài khoản',
    description: 'Cấu hình IMAP/SMTP, chữ ký, quy tắc, giao diện',
    keywords: 'cai dat settings tai khoan account config imap smtp signature',
  },
  {
    id: 'toggle_offline',
    label: 'Chuyển chế độ Trực tuyến / Ngoại tuyến',
    description: 'Bật hoặc tắt Work Offline',
    keywords: 'ngoai tuyen truc tuyen offline online ket noi',
  },
]

const SEARCH_OPERATOR_RE =
  /\b(from|to|subject|has|is|category|cat|priority|mentions|mention|file|attachment|in|folder|before|after):/i

export function hasStructuredSearchOperators(rawQuery: string): boolean {
  return SEARCH_OPERATOR_RE.test(rawQuery || '')
}

/** Tách riêng các từ khóa tự do (bỏ qua toán tử key:value) để highlight và gửi FTS5. */
export function extractFreeSearchTerms(rawQuery: string): string[] {
  const trimmed = (rawQuery || '').trim()
  if (!trimmed) return []
  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g) || []
  const terms: string[] = []
  for (const rawToken of tokens) {
    const colonIdx = rawToken.indexOf(':')
    if (colonIdx > 0) {
      const key = rawToken.slice(0, colonIdx).toLowerCase()
      if (
        [
          'from',
          'to',
          'subject',
          'has',
          'is',
          'category',
          'cat',
          'priority',
          'mentions',
          'mention',
          'file',
          'attachment',
          'in',
          'folder',
          'before',
          'after',
        ].includes(key)
      ) {
        continue
      }
    }
    const clean = rawToken.replace(/^"|"$/g, '').trim()
    if (clean) terms.push(clean)
  }
  return terms
}

function parseSearchDateMs(val: string, endOfDay: boolean): number | null {
  const v = val.trim().toLowerCase()
  const now = new Date()
  if (v === 'today' || v === 'homnay') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
    return d.getTime()
  }
  if (v === 'yesterday' || v === 'homqua') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
    return d.getTime()
  }
  const m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
  )
  return Number.isNaN(d.getTime()) ? null : d.getTime()
}

export interface EmailConversationGroup {
  key: string
  subject: string
  latest: EmailMessage
  messages: EmailMessage[]
  unreadCount: number
  hasAttachments: boolean
  isPinned: boolean
}

const SUBJECT_PREFIX_RE =
  /^(?:\s*(?:re|fwd|fw|aw|sv|rv|phản hồi|phan hoi|trả lời|tra loi|chuyển tiếp|chuyen tiep)\s*:\s*)+/i

export function normalizeThreadSubject(subject: string): string {
  const cleaned = (subject || '').replace(SUBJECT_PREFIX_RE, '').replace(/\s+/g, ' ').trim()
  return cleaned || '(Không có chủ đề)'
}

/**
 * Kiểm tra các toán tử có cấu trúc (from:, to:, subject:, has:, is:, file:, in:, before:, after:, category:, priority:, mentions:).
 * Luôn được áp dụng chặt chẽ kể cả khi kết hợp kết quả SQLite FTS5.
 */
export function matchesStructuredSearchOperators(
  email: EmailMessage,
  rawQuery: string,
  folderNameById?: Record<string, string>,
): boolean {
  const trimmed = (rawQuery || '').trim()
  if (!trimmed) return true

  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g) || []
  const haySubject = normalizeSearchText(email.subject || '')
  const haySender = normalizeSearchText(`${email.senderName || ''} ${email.senderEmail || ''}`)
  const hayRecipients = normalizeSearchText(
    [...(email.recipientEmails || []), ...(email.ccEmails || [])].join(' '),
  )
  const haySnippet = normalizeSearchText(email.snippet || '')
  const hayAttachments = normalizeSearchText(
    (email.attachments || []).map((a) => a.filename || '').join(' '),
  )
  const hayFolder = normalizeSearchText(folderNameById?.[email.folderId] || email.folderId || '')

  for (const rawToken of tokens) {
    const colonIdx = rawToken.indexOf(':')
    if (colonIdx <= 0) continue
    const key = rawToken.slice(0, colonIdx).toLowerCase()
    const val = normalizeSearchText(rawToken.slice(colonIdx + 1).replace(/^"|"$/g, '').trim())
    if (!val) continue

    switch (key) {
      case 'from':
        if (!haySender.includes(val)) return false
        break
      case 'to':
        if (!hayRecipients.includes(val)) return false
        break
      case 'subject':
        if (!haySubject.includes(val)) return false
        break
      case 'file':
      case 'attachment':
        if (!hayAttachments.includes(val)) return false
        break
      case 'in':
      case 'folder':
        if (!hayFolder.includes(val)) return false
        break
      case 'before': {
        const limit = parseSearchDateMs(val, true)
        const ts = new Date(email.dateIso).getTime()
        if (limit !== null && Number.isFinite(ts) && ts > limit) return false
        break
      }
      case 'after': {
        const limit = parseSearchDateMs(val, false)
        const ts = new Date(email.dateIso).getTime()
        if (limit !== null && Number.isFinite(ts) && ts < limit) return false
        break
      }
      case 'has':
        if (val === 'attachment' || val === 'attachments') {
          if (!email.hasAttachments && !(email.attachments && email.attachments.length > 0)) {
            return false
          }
        } else if (val === 'flag' || val === 'flagged') {
          const flagged = email.flagStatus === 'flagged' || Boolean(email.isStarred)
          if (!flagged) return false
        }
        break
      case 'is':
        if (val === 'unread' && email.isRead) return false
        if (val === 'read' && !email.isRead) return false
        if (val === 'flagged' || val === 'starred') {
          const flagged = email.flagStatus === 'flagged' || Boolean(email.isStarred)
          if (!flagged) return false
        }
        if (val === 'completed' && email.flagStatus !== 'completed') return false
        if (val === 'pinned' && !email.isPinned) return false
        if (val === 'failed' && email.sendStatus !== 'failed') return false
        if (val === 'scheduled' && email.sendStatus !== 'scheduled') return false
        if (val === 'snoozed' && !email.snoozedUntilIso) return false
        break
      case 'mentions':
      case 'mention': {
        const list = (email.mentions || []).map((m) => normalizeSearchText(m))
        const inList = list.some((m) => m.includes(val))
        const inSnippet = haySnippet.includes(`@${val}`)
        if (!inList && !inSnippet) return false
        break
      }
      case 'category':
      case 'cat': {
        const emailCats = email.categories || []
        const matched = emailCats.some((cid) => {
          const def = MAIL_COLOR_CATEGORIES.find((c) => c.id === cid)
          return (
            normalizeSearchText(cid).includes(val) ||
            (def ? normalizeSearchText(def.label).includes(val) : false)
          )
        })
        if (!matched) return false
        break
      }
      case 'priority': {
        const p = email.priority || (email.isImportant ? 'high' : 'normal')
        if (p !== val) return false
        break
      }
      default:
        break
    }
  }
  return true
}

/**
 * Tìm kiếm nâng cao chuẩn Outlook + không dấu tiếng Việt:
 * Hỗ trợ: from:, to:, subject:, file:/attachment:, in:/folder:, before:, after:,
 * has:attachment, is:unread, is:read, has:flag / is:flagged, is:pinned,
 * category:<id|tên>, priority:high|low|normal kết hợp từ khóa tự do.
 */
export function matchesAdvancedSearch(
  email: EmailMessage,
  rawQuery: string,
  folderNameById?: Record<string, string>,
): boolean {
  const trimmed = (rawQuery || '').trim()
  if (!trimmed) return true
  if (!matchesStructuredSearchOperators(email, trimmed, folderNameById)) return false

  const freeTerms = extractFreeSearchTerms(trimmed)
  if (freeTerms.length === 0) return true

  const haySubject = normalizeSearchText(email.subject || '')
  const haySender = normalizeSearchText(`${email.senderName || ''} ${email.senderEmail || ''}`)
  const hayRecipients = normalizeSearchText(
    [...(email.recipientEmails || []), ...(email.ccEmails || [])].join(' '),
  )
  const haySnippet = normalizeSearchText(email.snippet || '')
  const hayAttachments = normalizeSearchText(
    (email.attachments || []).map((a) => a.filename || '').join(' '),
  )

  for (const term of freeTerms) {
    const needle = normalizeSearchText(term)
    if (!needle) continue
    const matchesAny =
      haySubject.includes(needle) ||
      haySender.includes(needle) ||
      hayRecipients.includes(needle) ||
      haySnippet.includes(needle) ||
      hayAttachments.includes(needle)
    if (!matchesAny) return false
  }

  return true
}

/** Trả về danh sách vị trí khớp của 1 email để người dùng biết rõ vì sao email xuất hiện trong kết quả. */
export function getEmailSearchMatchBadges(
  email: EmailMessage,
  rawQuery: string,
  matchedByFts = false,
): string[] {
  const freeTerms = extractFreeSearchTerms(rawQuery).map((t) => normalizeSearchText(t)).filter(Boolean)
  if (freeTerms.length === 0) return []

  const haySubject = normalizeSearchText(email.subject || '')
  const haySender = normalizeSearchText(`${email.senderName || ''} ${email.senderEmail || ''}`)
  const hayRecipients = normalizeSearchText(
    [...(email.recipientEmails || []), ...(email.ccEmails || [])].join(' '),
  )
  const haySnippet = normalizeSearchText(email.snippet || '')
  const hayAttachments = normalizeSearchText(
    (email.attachments || []).map((a) => a.filename || '').join(' '),
  )

  const badges: string[] = []
  if (freeTerms.every((t) => haySender.includes(t))) badges.push('Người gửi')
  if (freeTerms.every((t) => haySubject.includes(t))) badges.push('Tiêu đề')
  if (freeTerms.every((t) => hayAttachments.includes(t))) badges.push('Tệp đính kèm')
  if (badges.length === 0 && freeTerms.every((t) => hayRecipients.includes(t))) {
    badges.push('Người nhận')
  }
  if (badges.length === 0 && (freeTerms.every((t) => haySnippet.includes(t)) || matchedByFts)) {
    badges.push('Nội dung')
  }
  return badges.slice(0, 2)
}

/**
 * Smart Search — Search Anything: tìm đồng thời xuyên suốt
 * Emails (all folders + FTS5) + Tệp đính kèm + Danh bạ + Lịch hẹn + Công việc + Ghi chú + Lệnh nhanh.
 */
export function searchAnything(params: {
  query: string
  emails: EmailMessage[]
  ftsMatchedIds?: Set<string> | null
  folderNameById?: Record<string, string>
  contacts: ContactInfo[]
  events: CalendarEvent[]
  todos: TodoItem[]
  notes: MailNote[]
  folders?: MailFolder[]
}): SmartSearchAnythingResult {
  const trimmed = (params.query || '').trim()
  if (!trimmed) {
    return {
      emails: [],
      attachments: [],
      contacts: [],
      events: [],
      todos: [],
      notes: [],
      actions: [],
      totalCount: 0,
    }
  }

  const freeTerms = extractFreeSearchTerms(trimmed).map((t) => normalizeSearchText(t)).filter(Boolean)
  const normalizedAll = normalizeSearchText(trimmed)
  const hasOperators = hasStructuredSearchOperators(trimmed)
  const termMatchAll = (haystack: string): boolean => {
    const h = normalizeSearchText(haystack)
    if (freeTerms.length > 0) return freeTerms.every((t) => h.includes(t))
    return h.includes(normalizedAll)
  }

  // 1. Emails — xếp hạng ưu tiên: khớp Tiêu đề/Người gửi lên trước khớp nội dung FTS
  const seenEmailIds = new Set<string>()
  const scoredEmails: Array<{ email: EmailMessage; score: number }> = []
  for (const email of params.emails) {
    if (seenEmailIds.has(email.id)) continue
    seenEmailIds.add(email.id)
    if (!matchesStructuredSearchOperators(email, trimmed, params.folderNameById)) continue
    const advMatch = matchesAdvancedSearch(email, trimmed, params.folderNameById)
    const ftsMatch = Boolean(params.ftsMatchedIds && params.ftsMatchedIds.has(email.id))
    if (!advMatch && !ftsMatch) continue

    let score = 10
    if (freeTerms.length > 0) {
      const sSubj = normalizeSearchText(email.subject || '')
      const sSend = normalizeSearchText(`${email.senderName || ''} ${email.senderEmail || ''}`)
      const sAtt = normalizeSearchText((email.attachments || []).map((a) => a.filename || '').join(' '))
      if (freeTerms.every((t) => sSend.includes(t))) score += 50
      if (freeTerms.every((t) => sSubj.includes(t))) score += 40
      if (freeTerms.every((t) => sAtt.includes(t))) score += 30
    }
    scoredEmails.push({ email, score })
  }
  scoredEmails.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return new Date(b.email.dateIso).getTime() - new Date(a.email.dateIso).getTime()
  })
  const matchedEmails = scoredEmails.map((x) => x.email)

  // 2. Attachments across all searchable emails
  const attachments: SmartSearchAttachmentHit[] = []
  const attNeedleTerms = (() => {
    const fileOps = trimmed.match(/\b(?:file|attachment):(?:"([^"]+)"|([^\s]+))/gi) || []
    if (fileOps.length > 0) {
      return fileOps
        .map((m) => normalizeSearchText(m.replace(/^[^:]+:/, '').replace(/^"|"$/g, '')))
        .filter(Boolean)
    }
    return freeTerms
  })()
  if (attNeedleTerms.length > 0) {
    const seenAttKey = new Set<string>()
    for (const email of params.emails) {
      for (const att of email.attachments || []) {
        const fname = att.filename || ''
        if (!fname) continue
        const normName = normalizeSearchText(`${fname} ${att.mimeType || ''}`)
        if (!attNeedleTerms.every((t) => normName.includes(t))) continue
        const key = `${email.id}::${att.id || fname}`
        if (seenAttKey.has(key)) continue
        seenAttKey.add(key)
        attachments.push({
          id: key,
          filename: fname,
          contentType: att.mimeType || 'application/octet-stream',
          sizeBytes: att.sizeBytes || 0,
          email,
        })
      }
    }
  }

  // 3-7. Cross-entity hits (chỉ lọc theo từ khóa tự do khi có freeTerms hoặc không phải thuần operator mail)
  const allowCrossEntity = freeTerms.length > 0 || !hasOperators
  const contacts = allowCrossEntity
    ? params.contacts.filter((c) =>
        termMatchAll(
          `${c.name || ''} ${c.email || ''} ${c.company || ''} ${c.jobTitle || ''} ${c.phone || ''} ${c.notes || ''}`,
        ),
      )
    : []

  const events = allowCrossEntity
    ? params.events.filter((ev) =>
        termMatchAll(
          `${ev.title || ''} ${ev.location || ''} ${ev.description || ''} ${(ev.attendees || []).join(' ')}`,
        ),
      )
    : []

  const todos = allowCrossEntity
    ? params.todos.filter((t) =>
        termMatchAll(`${t.title || ''} ${t.notes || ''} ${t.category || ''}`),
      )
    : []

  const notes = allowCrossEntity
    ? params.notes.filter((n) =>
        termMatchAll(`${n.title || ''} ${n.content || ''} ${(n.tags || []).join(' ')}`),
      )
    : []

  const actions = allowCrossEntity
    ? SMART_SEARCH_QUICK_ACTIONS.filter((a) =>
        termMatchAll(`${a.label} ${a.description} ${a.keywords}`),
      )
    : []

  return {
    emails: matchedEmails,
    attachments,
    contacts,
    events,
    todos,
    notes,
    actions,
    totalCount:
      matchedEmails.length +
      attachments.length +
      contacts.length +
      events.length +
      todos.length +
      notes.length +
      actions.length,
  }
}

export function sortEmailsPinnedFirst(emails: EmailMessage[]): EmailMessage[] {
  return [...emails].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
    if (pinDiff !== 0) return pinDiff
    return new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime()
  })
}

export function groupEmailsIntoConversations(
  emails: EmailMessage[],
  extraPool: EmailMessage[] = [],
): EmailConversationGroup[] {
  const sorted = [...emails].sort(
    (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime(),
  )
  const map = new Map<string, EmailMessage[]>()
  const seenIds = new Set<string>()

  const getGroupKey = (msg: EmailMessage): string => {
    const norm = normalizeThreadSubject(msg.subject).toLowerCase()
    return `${msg.accountId}::${norm}`
  }

  for (const msg of sorted) {
    seenIds.add(msg.id)
    const key = getGroupKey(msg)
    const bucket = map.get(key)
    if (bucket) {
      bucket.push(msg)
    } else {
      map.set(key, [msg])
    }
  }

  // Ghép thêm thư trả lời từ Sent / thư mục liên quan vào đúng hội thoại hiện có
  // để người dùng thấy toàn bộ luồng trao đổi (Inbox + Sent) gom thành 1 cụm như Outlook.
  if (extraPool.length > 0) {
    const threadIdToKey = new Map<string, string>()
    for (const [key, bucket] of map.entries()) {
      for (const m of bucket) {
        if (m.threadId) threadIdToKey.set(`${m.accountId}::${m.threadId}`, key)
      }
    }
    for (const extra of extraPool) {
      if (seenIds.has(extra.id)) continue
      const bySubject = getGroupKey(extra)
      const byThread = extra.threadId ? threadIdToKey.get(`${extra.accountId}::${extra.threadId}`) : undefined
      const matchedKey = map.has(bySubject) ? bySubject : byThread
      if (!matchedKey) continue
      seenIds.add(extra.id)
      map.get(matchedKey)!.push(extra)
    }
  }

  const groups: EmailConversationGroup[] = []
  for (const [key, rawMessages] of map.entries()) {
    const messages = [...rawMessages].sort(
      (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime(),
    )
    const latest = messages[0]
    groups.push({
      key,
      subject: normalizeThreadSubject(latest.subject),
      latest,
      messages,
      unreadCount: messages.filter((m) => !m.isRead).length,
      hasAttachments: messages.some((m) => m.hasAttachments),
      isPinned: messages.some((m) => Boolean(m.isPinned)),
    })
  }

  return groups.sort((a, b) => {
    const pinDiff = Number(b.isPinned) - Number(a.isPinned)
    if (pinDiff !== 0) return pinDiff
    return new Date(b.latest.dateIso).getTime() - new Date(a.latest.dateIso).getTime()
  })
}

export function extractFullPlainTextFromBody(body: EmailBody | null | undefined, fallbackSnippet: string): string {
  if (body?.plainText && body.plainText.trim().length > 0) {
    return body.plainText.trim()
  }
  if (body?.html && body.html.trim().length > 0) {
    const text = body.html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (text) return text
  }
  return (fallbackSnippet || '').trim()
}

function escapeHtmlBasic(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Làm sạch HTML email gốc để hiển thị an toàn trong trình soạn thảo Reply/Forward:
 * - Giải ảnh inline cid: sang data URL
 * - Gỡ thẻ nguy hiểm (<script>, <iframe>, <style>, <object>, <embed>, <meta>, <link>)
 * - Gỡ event handler inline (on*=) và URL javascript:
 */
export function sanitizeQuotedHtml(
  rawHtml: string,
  attachments?: EmailMessage['attachments'],
): string {
  if (!rawHtml || !rawHtml.trim()) return ''
  let html = rawHtml
  if (/cid:/i.test(html) && attachments && attachments.length > 0) {
    html = resolveInlineCidImages(html, attachments)
  }
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)
  if (bodyMatch) {
    html = bodyMatch[1]
  }
  return html
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(?:object|embed|meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .trim()
}

export function buildReplyOrForwardDraft(
  email: EmailMessage,
  body: EmailBody | null | undefined,
  mode: 'reply' | 'replyAll' | 'forward',
  selfEmail?: string,
  prefixText?: string,
  contacts?: ReadonlyArray<Pick<ContactInfo, 'name' | 'email'>>,
): {
  accountId: string
  to: string
  cc?: string
  subject: string
  body: string
  bodyHtml: string
  sanitizedExchangeCount?: number
  unresolvedExchange?: string[]
} {
  const fullText = extractFullPlainTextFromBody(body, email.snippet)
  const dateStr = new Date(email.dateIso).toLocaleString('vi-VN')
  const lead = prefixText ? `${prefixText}\n\n` : '\n\n'
  const leadHtml = prefixText
    ? `<p>${escapeHtmlBasic(prefixText).replace(/\n/g, '<br/>')}</p><p><br/></p>`
    : '<p><br/></p><p><br/></p>'

  // Zero-touch Exchange address sanitizer: resolve EX:/X.500/IMCEAEX & strip Outlook `'email' <email>` quotes
  const resolver = buildSmtpResolver({
    contacts,
    knownAddresses: [
      email.senderName ? `${email.senderName} <${email.senderEmail}>` : email.senderEmail,
      ...(email.recipientEmails || []),
      ...(email.ccEmails || []),
    ],
    bodyTexts: [fullText, body?.html || ''].filter(Boolean),
  })
  const senderCombined =
    email.senderName && email.senderName !== email.senderEmail
      ? `${email.senderName} <${email.senderEmail}>`
      : email.senderEmail
  const cleanSender = sanitizeSingleAddress(senderCombined, resolver)
  const resolvedSenderEmail =
    cleanSender.status === 'valid' && cleanSender.address
      ? cleanSender.address.address
      : email.senderEmail
  const resolvedSenderName =
    (cleanSender.status === 'valid' && cleanSender.address?.name) ||
    email.senderName ||
    resolvedSenderEmail

  const safeOriginalHtml = body?.html
    ? sanitizeQuotedHtml(body.html, email.attachments)
    : ''
  const quotedBodyHtml =
    safeOriginalHtml ||
    `<div style="white-space:pre-wrap;font-family:inherit;">${escapeHtmlBasic(fullText).replace(/\n/g, '<br/>')}</div>`

  if (mode === 'forward') {
    const subject = /^fwd:/i.test(email.subject) ? email.subject : `Fwd: ${email.subject}`
    const cleanRecips = sanitizeAddressList(email.recipientEmails || [], resolver)
    const displayTo =
      cleanRecips.formattedList.length > 0
        ? cleanRecips.formattedList.join(', ')
        : (email.recipientEmails || []).join(', ')
    const headerHtml =
      `<div style="font-size:12px;color:#555;margin-bottom:8px;">` +
      `<strong>---------- Thư chuyển tiếp ----------</strong><br/>` +
      `<strong>Từ:</strong> ${escapeHtmlBasic(resolvedSenderName)} &lt;${escapeHtmlBasic(resolvedSenderEmail)}&gt;<br/>` +
      `<strong>Ngày:</strong> ${escapeHtmlBasic(dateStr)}<br/>` +
      `<strong>Tiêu đề:</strong> ${escapeHtmlBasic(email.subject)}<br/>` +
      `<strong>Đến:</strong> ${escapeHtmlBasic(displayTo)}` +
      `</div>`
    return {
      accountId: email.accountId,
      to: '',
      subject,
      body: `${lead}---------- Thư chuyển tiếp ----------\nTừ: ${resolvedSenderName} <${resolvedSenderEmail}>\nNgày: ${dateStr}\nTiêu đề: ${email.subject}\n\n${fullText}`,
      bodyHtml:
        `${leadHtml}` +
        `<div class="mail-quoted-thread" data-mail-quote="1" style="margin-top:12px;padding-top:10px;border-top:1px solid #d0d7de;">` +
        `${headerHtml}` +
        `<blockquote style="margin:6px 0 0 0;padding-left:12px;border-left:2px solid #cbd5e1;">${quotedBodyHtml}</blockquote>` +
        `</div>`,
    }
  }

  const subject = /^re:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`
  const quoted = fullText
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')

  const unresolvedExchange: string[] = []
  let sanitizedExchangeCount =
    cleanSender.wasExchange || cleanSender.changed ? 1 : 0
  if (cleanSender.status === 'unresolved_exchange' && cleanSender.unresolved) {
    unresolvedExchange.push(cleanSender.unresolved.displayName || cleanSender.unresolved.raw)
  }

  let cc: string | undefined
  if (mode === 'replyAll') {
    const cleanSelf = selfEmail ? sanitizeSingleAddress(selfEmail) : null
    const selfBare =
      cleanSelf?.status === 'valid' && cleanSelf.address
        ? cleanSelf.address.address.toLowerCase()
        : (selfEmail || '').trim().toLowerCase()
    const exclude = new Set(
      [resolvedSenderEmail.toLowerCase(), selfBare].filter(Boolean),
    )

    const sanitizedAll = sanitizeAddressList(
      [...(email.recipientEmails || []), ...(email.ccEmails || [])],
      resolver,
    )
    sanitizedExchangeCount +=
      sanitizedAll.cleanedCount +
      sanitizedAll.resolvedExchangeCount +
      sanitizedAll.dedupedCount
    for (const u of sanitizedAll.unresolvedExchange) {
      unresolvedExchange.push(u.displayName || u.raw)
    }

    const uniqueCc = sanitizedAll.bareEmails.filter((addr) => !exclude.has(addr.toLowerCase()))
    if (uniqueCc.length > 0) cc = uniqueCc.join(', ')
  }

  const replyHeaderHtml =
    `<div style="font-size:12px;color:#555;margin-bottom:8px;">` +
    `Vào ${escapeHtmlBasic(dateStr)}, <strong>${escapeHtmlBasic(resolvedSenderName)}</strong> &lt;${escapeHtmlBasic(resolvedSenderEmail)}&gt; đã viết:` +
    `</div>`

  return {
    accountId: email.accountId,
    to: cleanSender.status === 'valid' ? resolvedSenderEmail : '',
    cc,
    subject,
    body: `${lead}---\nVào ${dateStr}, ${resolvedSenderName} <${resolvedSenderEmail}> đã viết:\n${quoted}`,
    bodyHtml:
      `${leadHtml}` +
      `<div class="mail-quoted-thread" data-mail-quote="1" style="margin-top:12px;padding-top:10px;border-top:1px solid #d0d7de;">` +
      `${replyHeaderHtml}` +
      `<blockquote style="margin:6px 0 0 0;padding-left:12px;border-left:2px solid #cbd5e1;">${quotedBodyHtml}</blockquote>` +
      `</div>`,
    ...(sanitizedExchangeCount > 0 ? { sanitizedExchangeCount } : {}),
    ...(unresolvedExchange.length > 0 ? { unresolvedExchange } : {}),
  }
}

/**
 * Sắp xếp danh sách email theo đa tiêu chí (D2): Ngày, Người gửi, Tiêu đề, Dung lượng, Cờ, Danh mục màu, Đính kèm.
 */
export function sortEmailsByCriteria(
  emails: EmailMessage[],
  sortBy: MailSortField = 'date',
  sortDir: MailSortDir = 'desc',
): EmailMessage[] {
  const dir = sortDir === 'asc' ? 1 : -1
  const estimateSize = (e: EmailMessage): number => {
    if (typeof e.sizeBytes === 'number' && e.sizeBytes > 0) return e.sizeBytes
    const attBytes = (e.attachments || []).reduce((sum, a) => sum + (a.sizeBytes || 0), 0)
    return attBytes + (e.subject?.length || 0) + (e.snippet?.length || 0)
  }
  const flagRank = (e: EmailMessage): number => {
    if (e.flagStatus === 'flagged' || e.isStarred) return 2
    if (e.flagStatus === 'completed') return 1
    return 0
  }
  const categoryKey = (e: EmailMessage): string => {
    const first = e.categories?.[0]
    if (!first) return ''
    return MAIL_COLOR_CATEGORIES.find((c) => c.id === first)?.label || first
  }

  return [...emails].sort((a, b) => {
    // Thư đã ghim luôn nổi lên đầu khi đang sắp xếp theo ngày mặc định
    if (sortBy === 'date' && Boolean(a.isPinned) !== Boolean(b.isPinned)) {
      return a.isPinned ? -1 : 1
    }
    let cmp: number
    switch (sortBy) {
      case 'sender':
        cmp = (a.senderName || a.senderEmail || '').localeCompare(
          b.senderName || b.senderEmail || '',
          'vi',
          { sensitivity: 'base' },
        )
        break
      case 'subject':
        cmp = normalizeThreadSubject(a.subject || '').localeCompare(
          normalizeThreadSubject(b.subject || ''),
          'vi',
          { sensitivity: 'base' },
        )
        break
      case 'size':
        cmp = estimateSize(a) - estimateSize(b)
        break
      case 'flag':
        cmp = flagRank(a) - flagRank(b)
        break
      case 'category': {
        const ca = categoryKey(a)
        const cb = categoryKey(b)
        if (!ca && cb) cmp = -1
        else if (ca && !cb) cmp = 1
        else cmp = ca.localeCompare(cb, 'vi', { sensitivity: 'base' })
        break
      }
      case 'attachments':
        cmp = (a.hasAttachments ? 1 : 0) - (b.hasAttachments ? 1 : 0)
        break
      case 'date':
      default:
        cmp = Date.parse(a.dateIso || '') - Date.parse(b.dateIso || '')
        break
    }
    if (cmp !== 0) return cmp * dir
    return Date.parse(b.dateIso || '') - Date.parse(a.dateIso || '')
  })
}

export type DateBucketKey =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'older'

export interface DateBucketGroup<T> {
  key: DateBucketKey
  label: string
  items: T[]
}

const DATE_BUCKET_LABELS: Record<DateBucketKey, string> = {
  today: 'Hôm nay',
  yesterday: 'Hôm qua',
  this_week: 'Tuần này',
  last_week: 'Tuần trước',
  this_month: 'Tháng này',
  older: 'Cũ hơn',
}

/**
 * Xác định nhóm thời gian chuẩn Outlook cho một mốc dateIso (D2).
 */
export function resolveDateBucketKey(dateIso: string, nowMs = Date.now()): DateBucketKey {
  const ts = Date.parse(dateIso)
  if (!Number.isFinite(ts)) return 'older'
  const now = new Date(nowMs)
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000
  // Thứ Hai làm đầu tuần (chuẩn Việt Nam / ISO-8601)
  const dayOfWeek = (now.getDay() + 6) % 7
  const startOfThisWeek = startOfToday - dayOfWeek * 24 * 60 * 60 * 1000
  const startOfLastWeek = startOfThisWeek - 7 * 24 * 60 * 60 * 1000
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime()

  if (ts >= startOfToday) return 'today'
  if (ts >= startOfYesterday) return 'yesterday'
  if (ts >= startOfThisWeek) return 'this_week'
  if (ts >= startOfLastWeek) return 'last_week'
  if (ts >= startOfThisMonth) return 'this_month'
  return 'older'
}

/**
 * Gom danh sách thư/hội thoại thành các nhóm ngày theo thứ tự hiện tại của danh sách (D2).
 */
export function groupItemsByDateBucket<T>(
  items: T[],
  getDateIso: (item: T) => string,
  nowMs = Date.now(),
): DateBucketGroup<T>[] {
  const order: DateBucketKey[] = [
    'today',
    'yesterday',
    'this_week',
    'last_week',
    'this_month',
    'older',
  ]
  const map = new Map<DateBucketKey, T[]>()
  for (const item of items) {
    const key = resolveDateBucketKey(getDateIso(item), nowMs)
    const list = map.get(key)
    if (list) list.push(item)
    else map.set(key, [item])
  }
  const result: DateBucketGroup<T>[] = []
  for (const key of order) {
    const list = map.get(key)
    if (list && list.length > 0) {
      result.push({ key, label: DATE_BUCKET_LABELS[key], items: list })
    }
  }
  return result
}

function decodeBase64Utf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '')
  if (!clean) return ''
  try {
    const binary = atob(clean)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  } catch {
    return ''
  }
}

function parseIcsDateLite(raw: string): { iso: string; isAllDay: boolean } | null {
  const v = raw.trim()
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v)
  if (dateOnly) {
    const dt = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 0, 0, 0)
    return { iso: dt.toISOString(), isAllDay: true }
  }
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(v)
  if (dtMatch) {
    const [, y, m, d, hh, mm, ss, z] = dtMatch
    const dt = z
      ? new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)))
      : new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss))
    return { iso: dt.toISOString(), isAllDay: false }
  }
  const parsed = Date.parse(v)
  return Number.isFinite(parsed) ? { iso: new Date(parsed).toISOString(), isAllDay: false } : null
}

/**
 * Trích xuất lời mời họp RFC 5545 từ các tệp đính kèm `.ics` / `text/calendar` của email (B1).
 */
export function extractIcsInvitesFromEmail(email: EmailMessage | null): MeetingInviteSummary[] {
  if (!email || !Array.isArray(email.attachments) || email.attachments.length === 0) return []
  const invites: MeetingInviteSummary[] = []
  for (const att of email.attachments) {
    const isIcs =
      att.filename?.toLowerCase().endsWith('.ics') ||
      att.mimeType?.toLowerCase().includes('text/calendar') ||
      att.mimeType?.toLowerCase().includes('application/ics')
    if (!isIcs || !att.contentBase64) continue
    const raw = decodeBase64Utf8(att.contentBase64)
    if (!raw || !raw.includes('BEGIN:VEVENT')) continue

    const lines = raw.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')
    let method: string | undefined
    let inEvent = false
    let cur: Partial<MeetingInviteSummary> & { attendees: string[] } = { attendees: [] }

    const unescapeText = (s: string) =>
      s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim()

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      if (trimmed.toUpperCase().startsWith('METHOD:')) {
        method = trimmed.slice(7).trim().toUpperCase()
        continue
      }
      if (trimmed === 'BEGIN:VEVENT') {
        inEvent = true
        cur = { attendees: [], method, attachmentId: att.id }
        continue
      }
      if (trimmed === 'END:VEVENT') {
        inEvent = false
        if (cur.startIso) {
          const endIso =
            cur.endIso || new Date(Date.parse(cur.startIso) + 60 * 60 * 1000).toISOString()
          invites.push({
            uid: cur.uid || `${email.id}_${att.id}`,
            title: cur.title || email.subject || 'Lời mời họp',
            startIso: cur.startIso,
            endIso,
            isAllDay: cur.isAllDay,
            location: cur.location,
            meetingUrl: cur.meetingUrl,
            description: cur.description,
            organizer: cur.organizer || email.senderEmail,
            attendees: cur.attendees,
            method: cur.method,
            attachmentId: att.id,
          })
        }
        continue
      }
      if (!inEvent) continue
      const colonIdx = trimmed.indexOf(':')
      if (colonIdx < 0) continue
      const key = trimmed.slice(0, colonIdx).split(';')[0].toUpperCase()
      const val = trimmed.slice(colonIdx + 1)
      if (key === 'UID') cur.uid = val.trim()
      else if (key === 'SUMMARY') cur.title = unescapeText(val)
      else if (key === 'LOCATION') cur.location = unescapeText(val)
      else if (key === 'DESCRIPTION') {
        cur.description = unescapeText(val)
        const urlMatch = cur.description.match(/https?:\/\/[^\s<>")]+/i)
        if (urlMatch && !cur.meetingUrl) cur.meetingUrl = urlMatch[0]
      } else if (key === 'URL') cur.meetingUrl = val.trim()
      else if (key === 'ORGANIZER') cur.organizer = val.replace(/^mailto:/i, '').trim()
      else if (key === 'ATTENDEE') {
        const addr = val.replace(/^mailto:/i, '').trim()
        if (addr && !cur.attendees.includes(addr)) cur.attendees.push(addr)
      } else if (key === 'DTSTART') {
        const parsed = parseIcsDateLite(val)
        if (parsed) {
          cur.startIso = parsed.iso
          cur.isAllDay = parsed.isAllDay
        }
      } else if (key === 'DTEND') {
        const parsed = parseIcsDateLite(val)
        if (parsed) cur.endIso = parsed.iso
      }
    }
  }
  return invites
}

/**
 * Kiểm tra trùng lịch cục bộ trên Renderer cho thẻ RSVP lời mời họp (B1).
 */
export function findLocalCalendarConflicts(
  startIso: string,
  endIso: string,
  events: CalendarEvent[],
  ignoreUid?: string,
): CalendarEvent[] {
  const s = Date.parse(startIso)
  const e = Date.parse(endIso)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return []
  return events.filter((ev) => {
    if (ignoreUid && ev.icsUid === ignoreUid) return false
    if (ev.isAllDay) return false
    const evS = Date.parse(ev.startIso)
    const evE = Date.parse(ev.endIso)
    if (!Number.isFinite(evS) || !Number.isFinite(evE) || evE <= evS) return false
    return evS < e && evE > s
  })
}
