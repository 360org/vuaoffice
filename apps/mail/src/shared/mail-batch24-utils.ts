/**
 * Tiện ích thuần túy (pure functions) cho Backlog Đợt 2 — Batch 2.4 (15 hạng mục P2/P3):
 * B5 (Find/Zoom), B6 (SPF/DKIM/DMARC & Sensitivity), B7 (S/MIME inspect),
 * C3 (Redirect headers), C4 (MailTips), C5 (AutoCorrect, Text Prediction, Accessibility),
 * C6 (Sensitivity & DSN), D4 (Smart Folders & Query Builder), D5 (Clean Up Thread),
 * D6 (Follow-Up dates & Custom Categories), E3 (Dual Timezone & Free/Busy),
 * G2 (Todo Recurrence), H3 (Autodiscover XML & Focus Profiles).
 */

import {
  MAIL_COLOR_CATEGORIES,
  type CalendarEvent,
  type CustomMailCategory,
  type EmailAccount,
  type EmailAttachment,
  type EmailMessage,
  type EmailSensitivity,
  type FocusProfile,
  type MailAutoCorrectRule,
  type MailColorCategoryDef,
  type MailFolder,
  type SmartSearchCriterion,
  type SmartSearchFolder,
  type TodoRecurrence,
} from './types'

// ============================================================================
// B5 — Tìm kiếm từ khóa trong thân thư HTML (an toàn không phá thẻ/attribute)
// ============================================================================

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function countTextMatches(text: string, query: string): number {
  const q = query.trim()
  if (!text || !q) return 0
  const re = new RegExp(escapeRegex(q), 'gi')
  let count = 0
  while (re.exec(text) !== null) {
    count += 1
  }
  return count
}

export interface ThreadFindItemInput {
  id: string
  html?: string | null
  plainText?: string | null
  snippet?: string | null
}

export interface ThreadFindSummary {
  totalMatches: number
  matchingMessageIds: string[]
  perMessageCounts: Record<string, number>
  perMessageOffsets: Record<string, number>
}

/**
 * Đếm chính xác kết quả tìm kiếm trên toàn bộ chuỗi hội thoại (kể cả thư đang đóng
 * hoặc đang ẩn trong lịch sử thu gọn), đồng bộ 1:1 với số `<mark>` trong EmailHtmlFrame.
 */
export function computeThreadFindSummary(
  items: ThreadFindItemInput[],
  query: string,
): ThreadFindSummary {
  const q = query.trim()
  const perMessageCounts: Record<string, number> = {}
  const perMessageOffsets: Record<string, number> = {}
  const matchingMessageIds: string[] = []
  if (!q || items.length === 0) {
    return { totalMatches: 0, matchingMessageIds, perMessageCounts, perMessageOffsets }
  }

  let runningOffset = 0
  for (const item of items) {
    const count =
      item.html && item.html.trim().length > 0
        ? highlightTextInHtml(item.html, q, -1).matchCount
        : countTextMatches(item.plainText || item.snippet || '', q)
    perMessageCounts[item.id] = count
    perMessageOffsets[item.id] = runningOffset
    if (count > 0) {
      matchingMessageIds.push(item.id)
      runningOffset += count
    }
  }

  return {
    totalMatches: runningOffset,
    matchingMessageIds,
    perMessageCounts,
    perMessageOffsets,
  }
}

export function highlightTextInHtml(
  html: string,
  query: string,
  activeIndex = 0,
): { html: string; matchCount: number } {
  const q = query.trim()
  if (!html || !q) return { html, matchCount: 0 }

  const re = new RegExp(escapeRegex(q), 'gi')
  let matchCount = 0
  let inStyleOrScript = false

  // Tách thành token thẻ HTML và phần text; chỉ tô sáng text bên ngoài thẻ & không nằm trong <style>
  const tokens = html.split(/(<[^>]+>)/g)
  const out = tokens.map((tok) => {
    if (tok.startsWith('<') && tok.endsWith('>')) {
      const lower = tok.toLowerCase()
      if (/^<(style|script|title)\b/.test(lower)) inStyleOrScript = true
      else if (/^<\/(style|script|title)\b/.test(lower)) inStyleOrScript = false
      return tok
    }
    if (inStyleOrScript || !tok) return tok
    return tok.replace(re, (m) => {
      const idx = matchCount++
      const isActive = activeIndex >= 0 && idx === activeIndex
      const bg = isActive ? '#f59e0b' : '#fef08a'
      const fg = '#111827'
      return `<mark data-vua-find="${idx}" style="background:${bg};color:${fg};padding:0 2px;border-radius:2px;">${m}</mark>`
    })
  })

  return { html: out.join(''), matchCount }
}

// ============================================================================
// B6 — Phân tích SPF/DKIM/DMARC, Chống giả mạo & Nhãn Sensitivity
// ============================================================================

export type AuthCheckVerdict = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'unknown'

export interface EmailSecurityAnalysis {
  spf: AuthCheckVerdict
  dkim: AuthCheckVerdict
  dmarc: AuthCheckVerdict
  sensitivity?: EmailSensitivity
  replyToMismatch?: { fromDomain: string; replyToDomain: string; replyTo: string }
  displayNameSpoof?: { displayEmail: string; actualEmail: string }
  riskLevel: 'safe' | 'warning' | 'danger'
  warnings: string[]
}

function extractDomain(email: string): string {
  const at = email.lastIndexOf('@')
  return at >= 0 ? email.slice(at + 1).trim().toLowerCase().replace(/[>\s'"]+$/g, '') : ''
}

function parseVerdict(raw?: string): AuthCheckVerdict {
  const v = (raw || '').toLowerCase()
  if (v === 'pass') return 'pass'
  if (v === 'fail' || v === 'hardfail' || v === 'permerror') return 'fail'
  if (v === 'softfail' || v === 'temperror') return 'softfail'
  if (v === 'neutral') return 'neutral'
  if (v === 'none') return 'none'
  return 'unknown'
}

export function extractHeaderValue(rawHeaders: string | undefined, headerName: string): string | undefined {
  if (!rawHeaders) return undefined
  // Unfold header lines (RFC 5322)
  const unfolded = rawHeaders.replace(/\r?\n[ \t]+/g, ' ')
  const re = new RegExp(`^${escapeRegex(headerName)}\\s*:\\s*(.+)$`, 'im')
  const match = unfolded.match(re)
  return match?.[1]?.trim()
}

export function parseSensitivityHeader(rawHeaders?: string): EmailSensitivity | undefined {
  const val = extractHeaderValue(rawHeaders, 'Sensitivity')?.toLowerCase()
  if (!val) return undefined
  if (val.includes('confidential')) return 'confidential'
  if (val.includes('private')) return 'private'
  if (val.includes('personal')) return 'personal'
  if (val.includes('normal')) return 'normal'
  return undefined
}

export function analyzeEmailSecurityHeaders(
  rawHeaders: string | undefined,
  senderEmail: string,
  senderName?: string,
): EmailSecurityAnalysis {
  const warnings: string[] = []
  const authHeader = extractHeaderValue(rawHeaders, 'Authentication-Results') || ''
  const receivedSpf = extractHeaderValue(rawHeaders, 'Received-SPF') || ''

  const spfMatch =
    authHeader.match(/\bspf=(pass|fail|softfail|neutral|none|temperror|permerror)/i) ||
    receivedSpf.match(/^(pass|fail|softfail|neutral|none|temperror|permerror)\b/i)
  const dkimMatch = authHeader.match(/\bdkim=(pass|fail|neutral|none|temperror|permerror)/i)
  const dmarcMatch = authHeader.match(/\bdmarc=(pass|fail|bestguesspass|none|temperror|permerror)/i)

  const spf = parseVerdict(spfMatch?.[1])
  const dkim = parseVerdict(dkimMatch?.[1])
  const dmarc = parseVerdict(dmarcMatch?.[1] === 'bestguesspass' ? 'pass' : dmarcMatch?.[1])

  if (spf === 'fail') warnings.push('Xác thực SPF thất bại — máy chủ gửi không thuộc danh sách ủy quyền của tên miền.')
  if (dkim === 'fail') warnings.push('Chữ ký số DKIM không hợp lệ — nội dung thư có thể đã bị chỉnh sửa trên đường truyền.')
  if (dmarc === 'fail') warnings.push('Chính sách DMARC không đạt — nguy cơ giả mạo danh tính người gửi rất cao.')

  // Kiểm tra lệch tên miền Reply-To so với From
  const fromDomain = extractDomain(senderEmail)
  const replyToHeader = extractHeaderValue(rawHeaders, 'Reply-To')
  let replyToMismatch: EmailSecurityAnalysis['replyToMismatch']
  if (replyToHeader && fromDomain) {
    const emailMatch = replyToHeader.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
    if (emailMatch) {
      const replyEmail = emailMatch[0].toLowerCase()
      const replyDomain = extractDomain(replyEmail)
      if (replyDomain && replyDomain !== fromDomain && !replyDomain.endsWith(`.${fromDomain}`)) {
        replyToMismatch = { fromDomain, replyToDomain: replyDomain, replyTo: replyEmail }
        warnings.push(
          `Địa chỉ phản hồi Reply-To (${replyEmail}) khác tên miền người gửi (@${fromDomain}) — hãy kiểm tra kỹ trước khi trả lời.`,
        )
      }
    }
  }

  // Kiểm tra tên hiển thị giả mạo địa chỉ email khác (Display-name spoofing)
  let displayNameSpoof: EmailSecurityAnalysis['displayNameSpoof']
  if (senderName) {
    const embeddedEmail = senderName.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase()
    if (embeddedEmail && embeddedEmail !== senderEmail.toLowerCase()) {
      displayNameSpoof = { displayEmail: embeddedEmail, actualEmail: senderEmail.toLowerCase() }
      warnings.push(
        `Tên hiển thị chứa địa chỉ "${embeddedEmail}" nhưng địa chỉ gửi thật là "${senderEmail}".`,
      )
    }
  }

  const sensitivity = parseSensitivityHeader(rawHeaders)
  let riskLevel: EmailSecurityAnalysis['riskLevel'] = 'safe'
  if (spf === 'fail' || dkim === 'fail' || dmarc === 'fail' || displayNameSpoof) {
    riskLevel = 'danger'
  } else if (spf === 'softfail' || replyToMismatch) {
    riskLevel = 'warning'
  }

  return {
    spf,
    dkim,
    dmarc,
    sensitivity,
    replyToMismatch,
    displayNameSpoof,
    riskLevel,
    warnings,
  }
}

// ============================================================================
// B7 — Nhận diện S/MIME (.p7s ký số & .p7m mã hoá)
// ============================================================================

export interface SmimeDetectionResult {
  isSigned: boolean
  isEncrypted: boolean
  signatureAttachment?: EmailAttachment
  encryptedAttachment?: EmailAttachment
  summary: string
}

export function inspectSmimeAttachments(
  attachments: EmailAttachment[] | undefined,
  rawHeaders?: string,
): SmimeDetectionResult {
  const list = attachments || []
  const contentType = (extractHeaderValue(rawHeaders, 'Content-Type') || '').toLowerCase()

  const sigAtt = list.find(
    (a) =>
      /\.p7s$/i.test(a.filename) ||
      a.mimeType?.toLowerCase().includes('pkcs7-signature') ||
      a.mimeType?.toLowerCase().includes('x-pkcs7-signature'),
  )
  const encAtt = list.find(
    (a) =>
      /\.p7m$/i.test(a.filename) ||
      a.mimeType?.toLowerCase().includes('pkcs7-mime') ||
      a.mimeType?.toLowerCase().includes('x-pkcs7-mime'),
  )

  const isSigned = Boolean(sigAtt) || contentType.includes('multipart/signed') || contentType.includes('pkcs7-signature')
  const isEncrypted =
    Boolean(encAtt) ||
    (contentType.includes('pkcs7-mime') && !contentType.includes('signed-data'))

  let summary = ''
  if (isSigned && isEncrypted) summary = 'Thư được ký số & mã hoá S/MIME'
  else if (isSigned) summary = 'Thư có chữ ký số S/MIME (.p7s)'
  else if (isEncrypted) summary = 'Thư được mã hoá S/MIME (.p7m)'

  return {
    isSigned,
    isEncrypted,
    signatureAttachment: sigAtt,
    encryptedAttachment: encAtt,
    summary,
  }
}

// ============================================================================
// C3 — Chuyển tiếp nguyên gốc (Redirect / Resend RFC 5322 §3.6.6)
// ============================================================================

export function buildRedirectHeaders(
  original: Pick<EmailMessage, 'senderEmail' | 'senderName' | 'subject'>,
  redirectorEmail: string,
  redirectTo: string[],
): Record<string, string> {
  const msgId = `<resent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@vuaoffice.local>`
  return {
    'Resent-From': redirectorEmail,
    'Resent-To': redirectTo.join(', '),
    'Resent-Date': new Date().toUTCString(),
    'Resent-Message-ID': msgId,
    'X-VuaMail-Redirect-Original-From': original.senderEmail,
  }
}

// ============================================================================
// C4 — Dải cảnh báo MailTips trước khi gửi
// ============================================================================

export interface MailTipWarning {
  id: string
  severity: 'info' | 'warning'
  code: 'external_recipients' | 'large_audience' | 'reply_all_from_bcc'
  message: string
  details?: string[]
}

const PUBLIC_CONSUMER_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
])

export function evaluateMailTips(input: {
  senderEmail: string
  to: string[]
  cc?: string[]
  bcc?: string[]
  isReplyAllFromBcc?: boolean
  largeAudienceThreshold?: number
}): MailTipWarning[] {
  const tips: MailTipWarning[] = []
  const senderDomain = extractDomain(input.senderEmail)
  const allRecipients = Array.from(
    new Set(
      [...(input.to || []), ...(input.cc || []), ...(input.bcc || [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@')),
    ),
  )

  // 1. Cảnh báo người nhận ngoài tổ chức (chỉ kích hoạt với email doanh nghiệp)
  if (senderDomain && !PUBLIC_CONSUMER_DOMAINS.has(senderDomain)) {
    const externals = allRecipients.filter((e) => {
      const d = extractDomain(e)
      return d && d !== senderDomain && !d.endsWith(`.${senderDomain}`)
    })
    if (externals.length > 0) {
      tips.push({
        id: 'tip_external',
        severity: 'warning',
        code: 'external_recipients',
        message: `Có ${externals.length} người nhận bên ngoài tổ chức (@${senderDomain}): ${externals.slice(0, 3).join(', ')}${externals.length > 3 ? ` và ${externals.length - 3} người khác` : ''}.`,
        details: externals,
      })
    }
  }

  // 2. Cảnh báo gửi danh sách lớn
  const threshold = input.largeAudienceThreshold ?? 15
  if (allRecipients.length >= threshold) {
    tips.push({
      id: 'tip_large',
      severity: 'warning',
      code: 'large_audience',
      message: `Thư này sẽ được gửi tới ${allRecipients.length} người nhận — vui lòng kiểm tra lại trước khi gửi.`,
      details: allRecipients,
    })
  }

  // 3. Cảnh báo Trả lời tất cả khi mình nằm trong Bcc
  if (input.isReplyAllFromBcc) {
    tips.push({
      id: 'tip_bcc_reply',
      severity: 'warning',
      code: 'reply_all_from_bcc',
      message: 'Bạn nhận được thư gốc qua Bcc — bấm "Trả lời tất cả" sẽ tiết lộ sự có mặt của bạn cho mọi người.',
    })
  }

  return tips
}

// ============================================================================
// C5 — AutoCorrect, Inline AI Text Prediction & Kiểm tra Trợ năng
// ============================================================================

export const DEFAULT_AUTOCORRECT_RULES: readonly MailAutoCorrectRule[] = [
  { trigger: 'tks', replacement: 'Cảm ơn' },
  { trigger: 'thks', replacement: 'Cảm ơn' },
  { trigger: 'brgds', replacement: 'Trân trọng' },
  { trigger: 'rgds', replacement: 'Trân trọng' },
  { trigger: 'fyi', replacement: 'Để anh/chị nắm thông tin' },
  { trigger: 'asap', replacement: 'càng sớm càng tốt' },
  { trigger: 'teh', replacement: 'the' },
  { trigger: 'recieve', replacement: 'receive' },
  { trigger: 'seperate', replacement: 'separate' },
  { trigger: 'ko', replacement: 'không' },
  { trigger: 'dc', replacement: 'được' },
]

export function applyAutoCorrectToWord(
  word: string,
  customRules?: MailAutoCorrectRule[],
): string | null {
  const clean = word.trim()
  if (!clean) return null
  const lower = clean.toLowerCase()
  const rules = customRules && customRules.length > 0 ? customRules : DEFAULT_AUTOCORRECT_RULES
  const found = rules.find((r) => r.trigger.toLowerCase() === lower)
  return found ? found.replacement : null
}

/** Gợi ý nối câu tức thì không cần gọi mạng (dùng làm gợi ý nhanh hoặc fallback khi AI bận) */
const INLINE_PREDICTION_PATTERNS: Array<{ re: RegExp; suggestion: string }> = [
  { re: /(?:^|\n|\.\s*)xin chào\s*$/i, suggestion: 'anh/chị, em xin gửi thông tin cập nhật như sau:' },
  { re: /(?:^|\n|\.\s*)kính gửi\s*$/i, suggestion: 'Quý Khách hàng / Đối tác,' },
  { re: /(?:^|\n|\.\s*)em xin gửi\s*$/i, suggestion: 'tài liệu đính kèm để anh/chị xem xét và phản hồi.' },
  { re: /(?:^|\n|\.\s*)cảm ơn anh\/chị\s*$/i, suggestion: 'đã dành thời gian trao đổi và hỗ trợ.' },
  { re: /(?:^|\n|\.\s*)vui lòng xem\s*$/i, suggestion: 'tệp đính kèm và phản hồi nếu cần điều chỉnh thêm.' },
  { re: /(?:^|\n|\.\s*)trân trọng\s*$/i, suggestion: 'cảm ơn và mong nhận được phản hồi sớm.' },
  { re: /(?:^|\n|\.\s*)thank you for\s*$/i, suggestion: 'your time and quick response.' },
  { re: /(?:^|\n|\.\s*)please find attached\s*$/i, suggestion: 'the requested document for your review.' },
  { re: /(?:^|\n|\.\s*)best regards\s*$/i, suggestion: ',' },
]

export function predictInlineCompletion(plainText: string): string {
  if (!plainText) return ''
  const tail = plainText.slice(-120)
  for (const p of INLINE_PREDICTION_PATTERNS) {
    if (p.re.test(tail)) return p.suggestion
  }
  return ''
}

export interface AccessibilityIssue {
  id: string
  severity: 'warning' | 'info'
  code: 'missing_alt_text' | 'generic_link_text' | 'table_missing_header' | 'tiny_font'
  message: string
}

export function checkComposeAccessibility(html: string): AccessibilityIssue[] {
  const issues: AccessibilityIssue[] = []
  if (!html) return issues

  // 1. Ảnh thiếu alt hoặc alt rỗng
  const imgMatches = Array.from(html.matchAll(/<img\b([^>]*)>/gi))
  let missingAltCount = 0
  for (const m of imgMatches) {
    const attrs = m[1] || ''
    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
    const altVal = (altMatch?.[1] ?? altMatch?.[2] ?? '').trim()
    if (!altVal) missingAltCount += 1
  }
  if (missingAltCount > 0) {
    issues.push({
      id: 'a11y_alt',
      severity: 'warning',
      code: 'missing_alt_text',
      message: `${missingAltCount} hình ảnh chưa có mô tả thay thế (Alt-text) cho trình đọc màn hình.`,
    })
  }

  // 2. Đường link có nhãn mơ hồ ("click here", "tại đây", "link")
  const linkMatches = Array.from(html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi))
  let genericLinks = 0
  for (const m of linkMatches) {
    const text = (m[1] || '').replace(/<[^>]+>/g, '').trim().toLowerCase()
    if (/^(click here|here|link|tại đây|bấm vào đây|xem thêm)$/.test(text)) {
      genericLinks += 1
    }
  }
  if (genericLinks > 0) {
    issues.push({
      id: 'a11y_link',
      severity: 'info',
      code: 'generic_link_text',
      message: `${genericLinks} liên kết dùng văn bản chung chung ("tại đây" / "click here") — nên đặt tên mô tả rõ đích đến.`,
    })
  }

  // 3. Bảng thiếu thẻ tiêu đề <th>
  const tableMatches = Array.from(html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi))
  const tablesWithoutTh = tableMatches.filter((m) => !/<th\b/i.test(m[1] || '')).length
  if (tablesWithoutTh > 0) {
    issues.push({
      id: 'a11y_table',
      severity: 'info',
      code: 'table_missing_header',
      message: `${tablesWithoutTh} bảng chưa có hàng tiêu đề (<th>).`,
    })
  }

  // 4. Chữ quá nhỏ (< 11px)
  if (/font-size\s*:\s*([1-9]|10)px/i.test(html)) {
    issues.push({
      id: 'a11y_font',
      severity: 'info',
      code: 'tiny_font',
      message: 'Phát hiện đoạn chữ cỡ nhỏ dưới 11px có thể gây khó đọc.',
    })
  }

  return issues
}

// ============================================================================
// C6 — Độ nhạy (Sensitivity) & Delivery Receipt (DSN)
// ============================================================================

export const SENSITIVITY_LABELS: Record<EmailSensitivity, string> = {
  normal: 'Bình thường',
  personal: 'Cá nhân (Personal)',
  private: 'Riêng tư (Private)',
  confidential: 'Tuyệt mật (Confidential)',
}

export function toRfcSensitivityHeader(sensitivity?: EmailSensitivity): string | undefined {
  if (!sensitivity || sensitivity === 'normal') return undefined
  if (sensitivity === 'personal') return 'Personal'
  if (sensitivity === 'private') return 'Private'
  if (sensitivity === 'confidential') return 'Company-Confidential'
  return undefined
}

// ============================================================================
// D4 — Bộ dựng điều kiện tìm kiếm nhiều dòng & Smart Folders
// ============================================================================

export function buildSearchQueryFromCriteria(criteria: SmartSearchCriterion[]): string {
  const parts: string[] = []
  for (const c of criteria) {
    const val = (c.value || '').trim()
    if (c.field === 'has_attachment') {
      if (val !== 'false') parts.push('has:attachment')
      continue
    }
    if (c.field === 'is_unread') {
      if (val !== 'false') parts.push('is:unread')
      continue
    }
    if (c.field === 'is_flagged') {
      if (val !== 'false') parts.push('is:flagged')
      continue
    }
    if (!val) continue
    const quoted = /\s/.test(val) ? `"${val}"` : val
    if (c.field === 'from') parts.push(`from:${quoted}`)
    else if (c.field === 'to') parts.push(`to:${quoted}`)
    else if (c.field === 'subject') parts.push(`subject:${quoted}`)
    else if (c.field === 'category') parts.push(`category:${quoted}`)
    else if (c.field === 'after') parts.push(`after:${val}`)
    else if (c.field === 'before') parts.push(`before:${val}`)
    else parts.push(val)
  }
  return parts.join(' ').trim()
}

export function matchesSmartFolderCriteria(
  email: EmailMessage,
  folder: SmartSearchFolder,
): boolean {
  for (const c of folder.criteria) {
    const val = (c.value || '').trim().toLowerCase()
    switch (c.field) {
      case 'from':
        if (
          val &&
          !email.senderEmail.toLowerCase().includes(val) &&
          !email.senderName.toLowerCase().includes(val)
        ) {
          return false
        }
        break
      case 'to':
        if (
          val &&
          !(email.recipientEmails || []).some((r) => r.toLowerCase().includes(val))
        ) {
          return false
        }
        break
      case 'subject':
        if (val && !email.subject.toLowerCase().includes(val)) return false
        break
      case 'body':
        if (
          val &&
          !email.snippet.toLowerCase().includes(val) &&
          !email.subject.toLowerCase().includes(val)
        ) {
          return false
        }
        break
      case 'has_attachment':
        if (val !== 'false' && !email.hasAttachments) return false
        break
      case 'is_unread':
        if (val !== 'false' && email.isRead) return false
        break
      case 'is_flagged':
        if (val !== 'false' && email.flagStatus !== 'flagged' && !email.isStarred) return false
        break
      case 'category':
        if (val && !(email.categories || []).some((cat) => cat.toLowerCase() === val)) return false
        break
      case 'after': {
        const ts = Date.parse(val)
        if (Number.isFinite(ts) && Date.parse(email.dateIso) < ts) return false
        break
      }
      case 'before': {
        const ts = Date.parse(val)
        if (Number.isFinite(ts) && Date.parse(email.dateIso) > ts + 86_400_000) return false
        break
      }
    }
  }
  return true
}

// ============================================================================
// D5 — Clean Up Thread (tìm thư cũ trùng nội dung trong chuỗi hội thoại)
// ============================================================================

function normalizeTextForCleanup(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/^>+\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Chuẩn Outlook Clean Up Conversation:
 * Trong một chuỗi hội thoại, nếu nội dung của thư cũ (không có đính kèm riêng, chưa ghim)
 * đã xuất hiện trọn vẹn bên trong một thư mới hơn cùng chuỗi → đánh dấu là thư thừa cần dọn.
 */
export function findRedundantEmailsInThread(
  threadItems: Array<{ email: EmailMessage; plainText: string }>,
): string[] {
  if (threadItems.length < 2) return []
  const sorted = [...threadItems].sort(
    (a, b) => Date.parse(a.email.dateIso) - Date.parse(b.email.dateIso),
  )
  const normBodies = sorted.map((item) => normalizeTextForCleanup(item.plainText || item.email.snippet))
  const redundantIds: string[] = []

  for (let i = 0; i < sorted.length - 1; i++) {
    const older = sorted[i]
    if (older.email.hasAttachments || older.email.isPinned) continue
    const olderNorm = normBodies[i]
    if (olderNorm.length < 15) continue
    const sample = olderNorm.slice(0, Math.min(olderNorm.length, 240))
    const coveredByNewer = normBodies.slice(i + 1).some((newerNorm) => newerNorm.includes(sample))
    if (coveredByNewer) {
      redundantIds.push(older.email.id)
    }
  }
  return redundantIds
}

// ============================================================================
// D6 — Follow-Up Reminder & Custom Color Categories
// ============================================================================

export function isFollowUpDue(email: EmailMessage, nowMs = Date.now()): boolean {
  if (email.flagStatus !== 'flagged') return false
  if (!email.followUpReminderIso) return false
  const remindMs = Date.parse(email.followUpReminderIso)
  return Number.isFinite(remindMs) && remindMs <= nowMs
}

export function resolveAllMailCategories(
  customCategories?: CustomMailCategory[],
): MailColorCategoryDef[] {
  const map = new Map<string, MailColorCategoryDef>()
  for (const def of MAIL_COLOR_CATEGORIES) {
    map.set(def.id, def)
  }
  for (const custom of customCategories || []) {
    map.set(custom.id, {
      id: custom.id,
      label: custom.label,
      colorVar: custom.colorVar,
      softBgVar: custom.softBgVar,
    })
  }
  return Array.from(map.values())
}

// ============================================================================
// E3 — Dual Timezone & Trợ lý xếp lịch Rảnh/Bận (Free/Busy)
// ============================================================================

export interface FreeBusySlot {
  startIso: string
  endIso: string
  label: string
  secondaryLabel?: string
  status: 'free' | 'busy'
  conflictTitles: string[]
}

export function formatHourInTimezone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(date)
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  }
}

export function computeFreeBusySlots(
  events: CalendarEvent[],
  dateYmd: string,
  options?: {
    startHour?: number
    endHour?: number
    slotMinutes?: number
    secondaryTimeZone?: string
    attendeeFilter?: string[]
  },
): FreeBusySlot[] {
  const startHour = options?.startHour ?? 8
  const endHour = options?.endHour ?? 18
  const slotMinutes = options?.slotMinutes ?? 30
  const filterSet =
    options?.attendeeFilter && options.attendeeFilter.length > 0
      ? new Set(options.attendeeFilter.map((e) => e.toLowerCase()))
      : null

  const relevantEvents = events.filter((ev) => {
    if (ev.meetingStatus === 'cancelled') return false
    if (!filterSet) return true
    const participants = [
      ev.organizer || '',
      ...(ev.attendees || []),
      ...(ev.optionalAttendees || []),
    ].map((x) => x.toLowerCase())
    return participants.some((p) => filterSet.has(p))
  })

  const slots: FreeBusySlot[] = []
  const [y, m, d] = dateYmd.split('-').map(Number)
  if (!y || !m || !d) return slots

  for (let mins = startHour * 60; mins < endHour * 60; mins += slotMinutes) {
    const start = new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0, 0)
    const end = new Date(start.getTime() + slotMinutes * 60_000)
    const conflicts = relevantEvents.filter((ev) => {
      const evStart = Date.parse(ev.startIso)
      const evEnd = Date.parse(ev.endIso)
      return Number.isFinite(evStart) && Number.isFinite(evEnd) && evStart < end.getTime() && evEnd > start.getTime()
    })

    const label = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
    slots.push({
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      label,
      secondaryLabel: options?.secondaryTimeZone
        ? formatHourInTimezone(start, options.secondaryTimeZone)
        : undefined,
      status: conflicts.length > 0 ? 'busy' : 'free',
      conflictTitles: conflicts.map((c) => c.title),
    })
  }
  return slots
}

// ============================================================================
// G2 — Tính kỳ lặp kế tiếp cho Công việc To-Do
// ============================================================================

export function computeNextTodoRecurrence(
  currentDueIso: string | undefined,
  recurrence: TodoRecurrence | undefined,
): string | undefined {
  if (!recurrence || recurrence === 'none') return undefined
  const base = currentDueIso ? new Date(currentDueIso) : new Date()
  if (Number.isNaN(base.getTime())) return undefined
  const next = new Date(base.getTime())
  if (recurrence === 'daily') next.setDate(next.getDate() + 1)
  else if (recurrence === 'weekly') next.setDate(next.getDate() + 7)
  else if (recurrence === 'monthly') next.setMonth(next.getMonth() + 1)
  else if (recurrence === 'yearly') next.setFullYear(next.getFullYear() + 1)
  return next.toISOString().split('T')[0]
}

// ============================================================================
// H3 — Phân tích Mozilla ISPDB / Autoconfig XML & Lọc Focus Profile
// ============================================================================

export interface AutodiscoverServerResult {
  found: boolean
  source: 'ispdb' | 'domain_autoconfig' | 'dns_srv' | 'known_provider' | 'heuristic'
  displayName?: string
  imapHost: string
  imapPort: number
  incomingSecurity: 'ssl_tls' | 'starttls' | 'none'
  smtpHost: string
  smtpPort: number
  smtpSecurity: 'ssl_tls' | 'starttls' | 'none'
  note?: string
}

function mapAutoconfigSocketType(raw?: string): 'ssl_tls' | 'starttls' | 'none' {
  const s = (raw || '').toUpperCase()
  if (s === 'SSL' || s === 'TLS') return 'ssl_tls'
  if (s === 'STARTTLS') return 'starttls'
  return 'none'
}

export function parseAutoconfigXml(
  xml: string,
  source: AutodiscoverServerResult['source'] = 'domain_autoconfig',
): AutodiscoverServerResult | null {
  if (!xml || !/<clientConfig/i.test(xml)) return null

  const displayName = xml.match(/<displayName>([\s\S]*?)<\/displayName>/i)?.[1]?.trim()

  // Tìm incomingServer type="imap"
  const incomingBlocks = Array.from(xml.matchAll(/<incomingServer\b([^>]*)>([\s\S]*?)<\/incomingServer>/gi))
  const imapBlock =
    incomingBlocks.find((b) => /type=["']imap["']/i.test(b[1] || '')) || incomingBlocks[0]

  const outgoingBlock = xml.match(/<outgoingServer\b[^>]*>([\s\S]*?)<\/outgoingServer>/i)
  if (!imapBlock || !outgoingBlock) return null

  const imapBody = imapBlock[2]
  const smtpBody = outgoingBlock[1]
  const imapHost = imapBody.match(/<hostname>([^<]+)<\/hostname>/i)?.[1]?.trim()
  const imapPort = Number(imapBody.match(/<port>(\d+)<\/port>/i)?.[1] || 993)
  const imapSocket = imapBody.match(/<socketType>([^<]+)<\/socketType>/i)?.[1]?.trim()

  const smtpHost = smtpBody.match(/<hostname>([^<]+)<\/hostname>/i)?.[1]?.trim()
  const smtpPort = Number(smtpBody.match(/<port>(\d+)<\/port>/i)?.[1] || 465)
  const smtpSocket = smtpBody.match(/<socketType>([^<]+)<\/socketType>/i)?.[1]?.trim()

  if (!imapHost || !smtpHost) return null

  return {
    found: true,
    source,
    displayName,
    imapHost,
    imapPort,
    incomingSecurity: mapAutoconfigSocketType(imapSocket),
    smtpHost,
    smtpPort,
    smtpSecurity: mapAutoconfigSocketType(smtpSocket),
  }
}

export function filterAccountsByFocusProfile(
  accounts: EmailAccount[],
  folders: MailFolder[],
  profile: FocusProfile | null | undefined,
): { accounts: EmailAccount[]; folders: MailFolder[] } {
  if (!profile || !profile.accountIds || profile.accountIds.length === 0) {
    return { accounts, folders }
  }
  const allowed = new Set(profile.accountIds)
  return {
    accounts: accounts.filter((a) => allowed.has(a.id)),
    folders: folders.filter((f) => allowed.has(f.accountId)),
  }
}
