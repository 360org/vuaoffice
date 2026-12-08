import type {
  BrainFact,
  BrainProfile,
  CalendarEvent,
  EmailAccount,
  EmailMessage,
  ListUnsubscribeInfo,
  MailRule,
} from '../../shared/types'

/**
 * Unfold RFC 5545 folded lines (CRLF + single space/tab).
 */
function unfoldIcs(raw: string): string[] {
  return raw.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

function escapeIcsText(val: string): string {
  return (val || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function parseIcsDate(rawVal: string): { iso: string; isAllDay: boolean } | null {
  const val = rawVal.trim()
  // YYYYMMDD (All-day)
  const allDay = /^(\d{4})(\d{2})(\d{2})$/.exec(val)
  if (allDay) {
    const [, y, m, d] = allDay
    return { iso: new Date(Number(y), Number(m) - 1, Number(d), 0, 0, 0).toISOString(), isAllDay: true }
  }
  // YYYYMMDDTHHMMSSZ?
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(val)
  if (dt) {
    const [, y, m, d, hh, mm, ss, z] = dt
    const date = z
      ? new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)))
      : new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss))
    if (!Number.isNaN(date.getTime())) {
      return { iso: date.toISOString(), isAllDay: false }
    }
  }
  const fallback = new Date(val)
  if (!Number.isNaN(fallback.getTime())) {
    return { iso: fallback.toISOString(), isAllDay: false }
  }
  return null
}

function toIcsUtcStamp(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

/**
 * Parse RFC 5545 iCalendar (.ics) VEVENT blocks into CalendarEvent items.
 * ponytail: không xử lý RRULE phức tạp (recurring expansion); nâng cấp khi cần lịch lặp định kỳ.
 */
export function parseIcsEvents(
  icsText: string,
  meta?: {
    accountId?: string
    sourceEmailId?: string
    feedId?: string
    calendarName?: string
    color?: string
  },
): CalendarEvent[] {
  if (!icsText || !icsText.includes('BEGIN:VEVENT')) return []
  const lines = unfoldIcs(icsText)
  const events: CalendarEvent[] = []
  let cur: Record<string, string[]> | null = null

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed === 'BEGIN:VEVENT') {
      cur = {}
      continue
    }
    if (trimmed === 'END:VEVENT' && cur) {
      const summary = unescapeIcsText(cur.SUMMARY?.[0] || '(Sự kiện không tiêu đề)')
      const startParsed = cur.DTSTART?.[0] ? parseIcsDate(cur.DTSTART[0]) : null
      if (startParsed) {
        const endParsed = cur.DTEND?.[0] ? parseIcsDate(cur.DTEND[0]) : null
        const startMs = new Date(startParsed.iso).getTime()
        const endIso =
          endParsed?.iso ||
          new Date(startMs + (startParsed.isAllDay ? 86400000 : 3600000)).toISOString()
        const uid = (cur.UID?.[0] || '').trim()
        const location = cur.LOCATION?.[0] ? unescapeIcsText(cur.LOCATION[0]) : undefined
        const description = cur.DESCRIPTION?.[0] ? unescapeIcsText(cur.DESCRIPTION[0]) : undefined
        const urlMatch = `${location || ''} ${description || ''}`.match(/https?:\/\/[^\s<>"]+/)
        const organizerRaw = cur.ORGANIZER?.[0] || ''
        const organizer = organizerRaw.replace(/^mailto:/i, '').trim() || undefined
        const attendees = (cur.ATTENDEE || [])
          .map((a) => a.replace(/^mailto:/i, '').trim())
          .filter(Boolean)

        events.push({
          id: uid
            ? `cal_ics_${uid.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64)}`
            : `cal_ics_${Date.now()}_${events.length}`,
          uid: uid || undefined,
          accountId: meta?.accountId,
          sourceEmailId: meta?.sourceEmailId,
          feedId: meta?.feedId,
          calendarName: meta?.calendarName || (meta?.feedId ? 'Lịch đăng ký (.ics)' : 'Lời mời email'),
          title: summary,
          startIso: startParsed.iso,
          endIso,
          isAllDay: startParsed.isAllDay,
          location,
          meetingUrl: urlMatch?.[0],
          description,
          organizer,
          attendees,
          color: meta?.color || '#0077cd',
        })
      }
      cur = null
      continue
    }
    if (!cur) continue
    const colonIdx = trimmed.indexOf(':')
    if (colonIdx <= 0) continue
    const rawKey = trimmed.slice(0, colonIdx)
    const keyName = rawKey.split(';')[0].trim().toUpperCase()
    const val = trimmed.slice(colonIdx + 1)
    if (!cur[keyName]) cur[keyName] = []
    cur[keyName].push(val)
  }

  return events
}

/**
 * Generate RFC 5545 .ics invitation attachment string for outgoing calendar invites.
 */
export function buildIcsInvite(event: {
  id?: string
  uid?: string
  title: string
  startIso: string
  endIso: string
  location?: string
  description?: string
  organizerEmail?: string
  attendees?: string[]
}): string {
  const uid = event.uid || `${event.id || Date.now()}@vuaoffice.com`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//360 CORP//GenOffice Mail Calendar//VI',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsUtcStamp(new Date().toISOString())}`,
    `DTSTART:${toIcsUtcStamp(event.startIso)}`,
    `DTEND:${toIcsUtcStamp(event.endIso)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ]
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`)
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`)
  if (event.organizerEmail) lines.push(`ORGANIZER:mailto:${event.organizerEmail.trim()}`)
  for (const att of event.attendees || []) {
    const clean = att.trim()
    if (clean) lines.push(`ATTENDEE;RSVP=TRUE:mailto:${clean}`)
  }
  lines.push('END:VEVENT', 'END:VCALENDAR', '')
  return lines.join('\r\n')
}

/**
 * Sinh chuỗi iCalendar RFC 5545 METHOD:REPLY (hoặc COUNTER khi đề xuất giờ mới) để phản hồi lời mời họp (B1).
 */
export function buildIcsReply(params: {
  uid: string
  title: string
  startIso: string
  endIso: string
  organizerEmail?: string
  attendeeEmail: string
  attendeeName?: string
  action: 'accepted' | 'tentative' | 'declined' | 'proposed'
  proposedStartIso?: string
  proposedEndIso?: string
  comment?: string
}): string {
  const partstatMap: Record<typeof params.action, string> = {
    accepted: 'ACCEPTED',
    tentative: 'TENTATIVE',
    declined: 'DECLINED',
    proposed: 'TENTATIVE',
  }
  const method = params.action === 'proposed' ? 'COUNTER' : 'REPLY'
  const startIso = params.action === 'proposed' && params.proposedStartIso ? params.proposedStartIso : params.startIso
  const endIso = params.action === 'proposed' && params.proposedEndIso ? params.proposedEndIso : params.endIso
  const cleanAttendee = params.attendeeEmail.trim()
  const cnPart = params.attendeeName?.trim()
    ? `;CN=${escapeIcsText(params.attendeeName.trim())}`
    : ''

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//360 CORP//GenOffice Mail Calendar//VI',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${params.uid || `${Date.now()}@vuaoffice.com`}`,
    `DTSTAMP:${toIcsUtcStamp(new Date().toISOString())}`,
    `DTSTART:${toIcsUtcStamp(startIso)}`,
    `DTEND:${toIcsUtcStamp(endIso)}`,
    `SUMMARY:${escapeIcsText(params.title || 'Cuộc họp')}`,
  ]
  if (params.organizerEmail?.trim()) {
    lines.push(`ORGANIZER:mailto:${params.organizerEmail.trim()}`)
  }
  lines.push(`ATTENDEE;PARTSTAT=${partstatMap[params.action]}${cnPart}:mailto:${cleanAttendee}`)
  if (params.comment?.trim()) {
    lines.push(`COMMENT:${escapeIcsText(params.comment.trim())}`)
  }
  lines.push('END:VEVENT', 'END:VCALENDAR', '')
  return lines.join('\r\n')
}

/**
 * Phát hiện các sự kiện trùng lịch trong khoảng thời gian [startIso, endIso] (B1).
 */
export function findCalendarConflicts(
  startIso: string,
  endIso: string,
  existingEvents: CalendarEvent[],
  ignoreUid?: string,
): CalendarEvent[] {
  const targetStart = Date.parse(startIso)
  const targetEnd = Date.parse(endIso)
  if (!Number.isFinite(targetStart) || !Number.isFinite(targetEnd) || targetEnd <= targetStart) {
    return []
  }
  return existingEvents.filter((ev) => {
    if (ignoreUid && ev.icsUid && ev.icsUid === ignoreUid) return false
    if (ev.isAllDay) return false
    const evStart = Date.parse(ev.startIso)
    const evEnd = Date.parse(ev.endIso)
    if (!Number.isFinite(evStart) || !Number.isFinite(evEnd) || evEnd <= evStart) return false
    return evStart < targetEnd && evEnd > targetStart
  })
}

/**
 * Trích địa chỉ email nhận Read Receipt từ header RFC 8098 Disposition-Notification-To (B4).
 */
export function parseDispositionNotificationTo(header?: string | string[]): string | undefined {
  if (!header) return undefined
  const raw = Array.isArray(header) ? header.join(', ') : String(header)
  const angle = /<([^>\s]+@[^>\s]+)>/.exec(raw)
  if (angle?.[1]) return angle[1].trim().toLowerCase()
  const plain = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/.exec(raw)
  return plain?.[1]?.trim().toLowerCase()
}

/**
 * Parse RFC 2369 List-Unsubscribe header into clickable HTTP/mailto actions.
 */
export function parseListUnsubscribeHeader(
  header?: string | string[],
): ListUnsubscribeInfo | undefined {
  if (!header) return undefined
  const raw = Array.isArray(header) ? header.join(', ') : String(header)
  if (!raw.trim()) return undefined

  let httpUrl: string | undefined
  let mailto: string | undefined
  const angleMatches = raw.match(/<([^>]+)>/g) || []
  const candidates =
    angleMatches.length > 0
      ? angleMatches.map((m) => m.slice(1, -1).trim())
      : raw.split(',').map((s) => s.trim())

  for (const item of candidates) {
    if (!httpUrl && /^https?:\/\//i.test(item)) {
      httpUrl = item
    } else if (!mailto && /^mailto:/i.test(item)) {
      mailto = item
    }
  }

  if (!httpUrl && !mailto) return undefined
  return { httpUrl, mailto, raw: raw.trim() }
}

/**
 * Check whether sender email matches blocked senders list (exact email or @domain / domain).
 */
export function isSenderBlocked(senderEmail: string, blockedSenders: string[]): boolean {
  const email = (senderEmail || '').trim().toLowerCase()
  if (!email || !blockedSenders || blockedSenders.length === 0) return false
  const atIdx = email.lastIndexOf('@')
  const domain = atIdx >= 0 ? email.slice(atIdx + 1) : ''

  for (const entry of blockedSenders) {
    const rawPattern = (entry || '').trim().toLowerCase()
    if (!rawPattern) continue
    const pattern = rawPattern.startsWith('*@') ? rawPattern.slice(1) : rawPattern
    if (pattern === email) return true
    if (pattern.startsWith('@') && domain && domain === pattern.slice(1)) return true
    if (!pattern.includes('@') && domain && (domain === pattern || domain.endsWith(`.${pattern}`))) {
      return true
    }
  }
  return false
}

/**
 * Evaluate a user-configured MailRule against an incoming or existing email.
 */
export function evaluateMailRule(rule: MailRule, email: EmailMessage, bodyText = ''): boolean {
  if (!rule.enabled) return false
  if (rule.accountId && rule.accountId !== 'all_accounts' && rule.accountId !== email.accountId) {
    return false
  }
  const needle = (rule.conditionValue || '').trim().toLowerCase()
  switch (rule.conditionField) {
    case 'from': {
      const hay = `${email.senderName || ''} ${email.senderEmail || ''}`.toLowerCase()
      return Boolean(needle) && hay.includes(needle)
    }
    case 'to': {
      const hay = [...(email.recipientEmails || []), ...(email.ccEmails || [])]
        .join(' ')
        .toLowerCase()
      return Boolean(needle) && hay.includes(needle)
    }
    case 'subject': {
      const hay = (email.subject || '').toLowerCase()
      return Boolean(needle) && hay.includes(needle)
    }
    case 'body': {
      const hay = `${email.snippet || ''} ${bodyText || ''}`.toLowerCase()
      return Boolean(needle) && hay.includes(needle)
    }
    case 'has_attachment':
      return Boolean(email.hasAttachments)
    default:
      return false
  }
}

const STOP_WORDS = new Set([
  're',
  'fw',
  'fwd',
  'the',
  'and',
  'for',
  'with',
  'from',
  'your',
  'this',
  'that',
  'have',
  'about',
  'những',
  'của',
  'cho',
  'với',
  'trong',
  'được',
  'không',
  'các',
  'một',
  'này',
  'khi',
  'gửi',
  'anh',
  'chị',
  'em',
  'bạn',
  'email',
  'mail',
  'thư',
  'báo',
  'cáo',
  'cập',
  'nhật',
  'thông',
  'tin',
])

const VIETNAMESE_CHAR_RE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i

/**
 * Extract real, deterministic Email Brain profile directly from an account's synced emails.
 * Preserves manually added/edited facts from existingProfile.
 */
export function analyzeAccountBrain(
  account: EmailAccount,
  accountEmails: EmailMessage[],
  existingProfile?: BrainProfile | null,
): BrainProfile {
  const nowIso = new Date().toISOString()
  const selfEmail = account.email.toLowerCase()
  const domain = selfEmail.split('@')[1] || ''
  const isPersonalDomain = /^(gmail\.com|outlook\.com|hotmail\.com|icloud\.com|yahoo\.com|live\.com)$/i.test(
    domain,
  )

  const partnerCounts = new Map<string, { name: string; email: string; count: number }>()
  const domainCounts = new Map<string, number>()
  const topicCounts = new Map<string, number>()
  const hourBuckets = { morning: 0, afternoon: 0, evening: 0 }
  let viCount = 0
  let enCount = 0
  let sentCount = 0
  let receivedCount = 0
  let attachmentCount = 0

  for (const msg of accountEmails) {
    const senderLower = (msg.senderEmail || '').toLowerCase()
    const isSentBySelf = senderLower === selfEmail
    if (isSentBySelf) {
      sentCount++
    } else {
      receivedCount++
      if (senderLower && senderLower.includes('@') && !/^no-?reply@/i.test(senderLower)) {
        const prev = partnerCounts.get(senderLower)
        if (prev) {
          prev.count++
          if (msg.senderName && msg.senderName !== senderLower) prev.name = msg.senderName
        } else {
          partnerCounts.set(senderLower, {
            name: msg.senderName || senderLower.split('@')[0],
            email: senderLower,
            count: 1,
          })
        }
        const d = senderLower.split('@')[1]
        if (d && d !== domain) {
          domainCounts.set(d, (domainCounts.get(d) || 0) + 1)
        }
      }
    }

    if (msg.hasAttachments) attachmentCount++

    const dt = new Date(msg.dateIso)
    if (!Number.isNaN(dt.getTime())) {
      const h = dt.getHours()
      if (h >= 5 && h < 12) hourBuckets.morning++
      else if (h >= 12 && h < 18) hourBuckets.afternoon++
      else hourBuckets.evening++
    }

    const textSample = `${msg.subject || ''} ${msg.snippet || ''}`
    if (VIETNAMESE_CHAR_RE.test(textSample)) viCount++
    else if (/[a-z]{4,}/i.test(textSample)) enCount++

    const cleanedSubj = (msg.subject || '')
      .replace(/^(?:re|fw|fwd)\s*:\s*/gi, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    for (const rawWord of cleanedSubj.split(/\s+/)) {
      const w = rawWord.trim()
      const lower = w.toLowerCase()
      if (w.length < 3 || /^\d+$/.test(w) || STOP_WORDS.has(lower)) continue
      topicCounts.set(w, (topicCounts.get(w) || 0) + 1)
    }
  }

  const topPartners = Array.from(partnerCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)

  const topTopics = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word)

  const topExternalDomains = Array.from(domainCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([d]) => d)

  const peakWindow =
    hourBuckets.morning >= hourBuckets.afternoon && hourBuckets.morning >= hourBuckets.evening
      ? 'Buổi sáng (05:00 – 12:00)'
      : hourBuckets.afternoon >= hourBuckets.evening
        ? 'Buổi chiều (12:00 – 18:00)'
        : 'Buổi tối (18:00 – 05:00)'

  const languageSummary =
    viCount > 0 && enCount > 0
      ? `Song ngữ Tiếng Việt (${viCount}) & Tiếng Anh (${enCount})`
      : viCount > 0
        ? 'Chủ yếu Tiếng Việt'
        : enCount > 0
          ? 'Chủ yếu Tiếng Anh'
          : 'Chưa đủ dữ liệu ngôn ngữ'

  const autoFacts: BrainFact[] = []

  if (accountEmails.length > 0) {
    autoFacts.push({
      id: `auto_summary_${account.id}`,
      category: 'style',
      text: `Đã phân tích ${accountEmails.length} email (${receivedCount} thư đến, ${sentCount} thư gửi, ${attachmentCount} thư có tệp đính kèm).`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
    autoFacts.push({
      id: `auto_rhythm_${account.id}`,
      category: 'rhythm',
      text: `Khung giờ trao đổi email cao điểm nhất: ${peakWindow}.`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
    autoFacts.push({
      id: `auto_lang_${account.id}`,
      category: 'style',
      text: `Ngôn ngữ giao tiếp chính trong hộp thư: ${languageSummary}.`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
  }

  for (const p of topPartners) {
    autoFacts.push({
      id: `auto_partner_${p.email}`,
      category: 'relationship',
      text: `Thường xuyên trao đổi với ${p.name} (${p.email}) — ${p.count} thư.`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
  }

  if (topTopics.length > 0) {
    autoFacts.push({
      id: `auto_topics_${account.id}`,
      category: 'project',
      text: `Chủ đề / từ khóa xuất hiện nhiều nhất: ${topTopics.join(', ')}.`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
  }

  if (topExternalDomains.length > 0) {
    autoFacts.push({
      id: `auto_domains_${account.id}`,
      category: 'relationship',
      text: `Tổ chức / đối tác trao đổi thường xuyên: ${topExternalDomains.join(', ')}.`,
      source: 'auto',
      updatedAtIso: nowIso,
    })
  }

  // Bảo toàn các facts do người dùng thêm tay hoặc VuaAI Pro trích xuất trước đó
  const preservedFacts = (existingProfile?.facts || []).filter(
    (f) => f.source === 'manual' || f.source === 'ai',
  )

  const existingIdentity = existingProfile?.identity
  return {
    accountId: account.id,
    analyzedEmailCount: accountEmails.length,
    updatedAtIso: nowIso,
    identity: {
      name: existingIdentity?.name || account.name || account.email.split('@')[0],
      role: existingIdentity?.role || (isPersonalDomain ? 'Cá nhân' : `Thành viên ${domain}`),
      company: existingIdentity?.company || (isPersonalDomain ? '' : domain),
      languages: existingIdentity?.languages || languageSummary,
      workingHours: existingIdentity?.workingHours || peakWindow,
      communicationStyle: existingIdentity?.communicationStyle || 'Chuyên nghiệp, ngắn gọn',
    },
    facts: [...preservedFacts, ...autoFacts],
  }
}
