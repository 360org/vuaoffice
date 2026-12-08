import type {
  CalendarEvent,
  ContactInfo,
  DuplicateContactCluster,
  MailtoPayload,
} from './types'

/**
 * Pure utilities dùng chung Main + Renderer cho Batch 2.3:
 * - E1: iTIP METHOD:REQUEST / CANCEL builder & REPLY RSVP parser
 * - E2: RFC 5545 RRULE recurrence expander & due reminder detector
 * - F2: RFC 6350 vCard (.vcf) & RFC 4180 CSV parser/serializer + duplicate cluster detector
 * - H2: RFC 6068 mailto: URL parser
 * ponytail: thuần TypeScript, 0 dependency ngoài.
 */

// ── E1: iTIP Meeting Lifecycle ─────────────────────────────────────────────

function toIcsUtc(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '19700101T000000Z'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

export function buildIcsMeetingPayload(
  ev: CalendarEvent,
  method: 'REQUEST' | 'CANCEL',
  comment?: string,
): string {
  const seq = ev.sequence ?? 0
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//360 CORP//VuaOffice Mail//VI',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${ev.uid || ev.icsUid || ev.id}`,
    `SEQUENCE:${seq}`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(ev.startIso)}`,
    `DTEND:${toIcsUtc(ev.endIso)}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
  ]
  if (ev.recurrenceRule) lines.push(`RRULE:${ev.recurrenceRule.replace(/^RRULE:/i, '').trim()}`)
  if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`)
  if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`)
  if (comment?.trim()) lines.push(`COMMENT:${escapeIcsText(comment.trim())}`)
  if (ev.organizer) lines.push(`ORGANIZER:mailto:${ev.organizer}`)
  for (const att of ev.attendees || []) {
    lines.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:${att}`)
  }
  for (const opt of ev.optionalAttendees || []) {
    lines.push(`ATTENDEE;ROLE=OPT-PARTICIPANT;RSVP=TRUE:mailto:${opt}`)
  }
  lines.push('END:VEVENT', 'END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}

export interface ParsedRsvpReply {
  uid: string
  attendeeEmail: string
  status: 'accepted' | 'tentative' | 'declined'
}

export function parseIcsRsvpReply(icsText: string): ParsedRsvpReply | null {
  if (!/METHOD\s*:\s*(REPLY|COUNTER)/i.test(icsText)) return null
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '')
  const uidMatch = unfolded.match(/^UID:(.+)$/im)
  const attMatch = unfolded.match(/^ATTENDEE([^:]*):(?:mailto:)?([^\r\n]+)/im)
  if (!uidMatch || !attMatch) return null
  const params = attMatch[1].toUpperCase()
  const email = attMatch[2].trim().toLowerCase()
  if (!email.includes('@')) return null
  let status: ParsedRsvpReply['status'] = 'tentative'
  if (params.includes('PARTSTAT=ACCEPTED')) status = 'accepted'
  else if (params.includes('PARTSTAT=DECLINED')) status = 'declined'
  else if (params.includes('PARTSTAT=TENTATIVE')) status = 'tentative'
  return { uid: uidMatch[1].trim(), attendeeEmail: email, status }
}

// ── E2: RFC 5545 RRULE Recurrence Expansion & Reminders ────────────────────

export interface ParsedRrule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  count?: number
  untilMs?: number
  byDay?: number[] // 0=SU..6=SA
}

const BYDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
}

export function parseRrule(raw?: string): ParsedRrule | null {
  if (!raw?.trim()) return null
  const clean = raw.replace(/^RRULE:/i, '').trim().toUpperCase()
  const map = new Map<string, string>()
  for (const part of clean.split(';')) {
    const [k, v] = part.split('=')
    if (k && v) map.set(k.trim(), v.trim())
  }
  const freq = map.get('FREQ')
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') return null
  const interval = Math.max(1, Number.parseInt(map.get('INTERVAL') || '1', 10) || 1)
  const countRaw = map.get('COUNT')
  const count = countRaw ? Math.max(1, Number.parseInt(countRaw, 10) || 1) : undefined
  let untilMs: number | undefined
  const untilRaw = map.get('UNTIL')
  if (untilRaw) {
    const m = untilRaw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/)
    if (m) {
      untilMs = Date.UTC(
        Number(m[1]),
        Number(m[2]) - 1,
        Number(m[3]),
        Number(m[4] || 23),
        Number(m[5] || 59),
        Number(m[6] || 59),
      )
    }
  }
  const byDayRaw = map.get('BYDAY')
  const byDay = byDayRaw
    ? byDayRaw
        .split(',')
        .map((tok) => BYDAY_MAP[tok.replace(/[^A-Z]/g, '')])
        .filter((d): d is number => typeof d === 'number')
    : undefined
  return { freq, interval, count, untilMs, byDay: byDay?.length ? byDay : undefined }
}

export interface ExpandedCalendarOccurrence extends CalendarEvent {
  /** ID sự kiện gốc (dùng khi sửa 1 buổi lẻ vs cả chuỗi). */
  seriesEventId: string
  /** Mốc ngày ISO của buổi này (YYYY-MM-DD). */
  occurrenceDateKey: string
  isRecurringInstance: boolean
}

function toDayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * Mở rộng một sự kiện có RRULE trong khoảng `[rangeStart, rangeEnd]` (giới hạn tối đa 250 buổi/lần).
 */
export function expandCalendarEvents(
  events: CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date,
): ExpandedCalendarOccurrence[] {
  const out: ExpandedCalendarOccurrence[] = []
  const rangeStartMs = rangeStart.getTime()
  const rangeEndMs = rangeEnd.getTime()

  for (const ev of events) {
    const start = new Date(ev.startIso)
    const end = new Date(ev.endIso)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue
    const durationMs = Math.max(60_000, end.getTime() - start.getTime())

    const rrule = parseRrule(ev.recurrenceRule)
    if (!rrule) {
      if (end.getTime() >= rangeStartMs && start.getTime() <= rangeEndMs) {
        out.push({
          ...ev,
          seriesEventId: ev.id,
          occurrenceDateKey: toDayKey(start),
          isRecurringInstance: false,
        })
      }
      continue
    }

    const exceptions = new Set((ev.exceptionDates || []).map((d) => d.slice(0, 10)))
    const maxOccurrences = Math.min(rrule.count ?? 250, 250)
    const hardStopMs = Math.min(rrule.untilMs ?? rangeEndMs, rangeEndMs)
    let emittedCount = 0

    const pushIfValid = (occStart: Date): boolean => {
      const occMs = occStart.getTime()
      if (occMs > hardStopMs) return false
      emittedCount++
      if (emittedCount > maxOccurrences) return false
      const key = toDayKey(occStart)
      if (!exceptions.has(key) && occMs + durationMs >= rangeStartMs && occMs <= rangeEndMs) {
        const occEnd = new Date(occMs + durationMs)
        out.push({
          ...ev,
          id: `${ev.id}::${key}`,
          startIso: occStart.toISOString(),
          endIso: occEnd.toISOString(),
          seriesEventId: ev.id,
          occurrenceDateKey: key,
          isRecurringInstance: true,
        })
      }
      return emittedCount < maxOccurrences
    }

    if (rrule.freq === 'WEEKLY' && rrule.byDay && rrule.byDay.length > 0) {
      // Bắt đầu từ đầu tuần (Chủ nhật) của ngày gốc
      const weekCursor = new Date(start)
      weekCursor.setDate(weekCursor.getDate() - weekCursor.getDay())
      const sortedDays = Array.from(new Set(rrule.byDay)).sort((a, b) => a - b)
      outer: for (let w = 0; w < 260; w++) {
        for (const wd of sortedDays) {
          const cand = new Date(weekCursor)
          cand.setDate(weekCursor.getDate() + wd)
          cand.setHours(start.getHours(), start.getMinutes(), start.getSeconds(), 0)
          if (cand.getTime() < start.getTime()) continue
          if (!pushIfValid(cand)) break outer
        }
        weekCursor.setDate(weekCursor.getDate() + 7 * rrule.interval)
        if (weekCursor.getTime() > hardStopMs) break
      }
    } else {
      const cursor = new Date(start)
      for (let step = 0; step < 500; step++) {
        if (!pushIfValid(new Date(cursor))) break
        if (rrule.freq === 'DAILY') cursor.setDate(cursor.getDate() + rrule.interval)
        else if (rrule.freq === 'WEEKLY') cursor.setDate(cursor.getDate() + 7 * rrule.interval)
        else if (rrule.freq === 'MONTHLY') cursor.setMonth(cursor.getMonth() + rrule.interval)
        else if (rrule.freq === 'YEARLY') cursor.setFullYear(cursor.getFullYear() + rrule.interval)
        if (cursor.getTime() > hardStopMs) break
      }
    }
  }

  return out.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso))
}

/**
 * Tìm các sự kiện đang đến hạn nhắc lịch (dùng cho popup Reminder nổi + Snooze/Dismiss).
 */
export function getDueCalendarReminders(
  events: CalendarEvent[],
  nowMs: number = Date.now(),
): CalendarEvent[] {
  const due: CalendarEvent[] = []
  for (const ev of events) {
    if (ev.reminderDismissed || ev.meetingStatus === 'cancelled') continue
    if (typeof ev.reminderMinutes !== 'number' || ev.reminderMinutes < 0) continue
    const startMs = Date.parse(ev.startIso)
    const endMs = Date.parse(ev.endIso)
    if (!Number.isFinite(startMs)) continue
    // Bỏ qua sự kiện đã kết thúc hơn 24h
    if (Number.isFinite(endMs) && nowMs > endMs + 24 * 3600_000) continue

    if (ev.snoozeUntilIso) {
      const snoozeMs = Date.parse(ev.snoozeUntilIso)
      if (Number.isFinite(snoozeMs)) {
        if (nowMs >= snoozeMs) due.push(ev)
        continue
      }
    }
    const triggerAt = startMs - ev.reminderMinutes * 60_000
    if (nowMs >= triggerAt) {
      due.push(ev)
    }
  }
  return due.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso))
}

// ── F2: vCard (.vcf) & CSV Import/Export + Duplicate Detection ─────────────

export function parseVcard(vcfText: string): Array<Partial<ContactInfo> & { name: string; email: string }> {
  const unfolded = vcfText.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '')
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1)
  const results: Array<Partial<ContactInfo> & { name: string; email: string }> = []

  for (const rawCard of cards) {
    const endIdx = rawCard.search(/END:VCARD/i)
    const body = endIdx >= 0 ? rawCard.slice(0, endIdx) : rawCard
    const lines = body.split('\n').map((l) => l.trim()).filter(Boolean)

    let fn = ''
    let nField = ''
    let email = ''
    let phone = ''
    let org = ''
    let title = ''
    let note = ''

    for (const line of lines) {
      const colonIdx = line.indexOf(':')
      if (colonIdx <= 0) continue
      const key = line.slice(0, colonIdx).toUpperCase().split(';')[0]
      const val = line.slice(colonIdx + 1).trim().replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';')
      if (key === 'FN' && !fn) fn = val
      else if (key === 'N' && !nField) {
        const parts = val.split(';').map((s) => s.trim()).filter(Boolean)
        nField = parts.length >= 2 ? `${parts[1]} ${parts[0]}`.trim() : parts[0] || ''
      } else if (key === 'EMAIL' && !email && val.includes('@')) email = val.toLowerCase()
      else if (key === 'TEL' && !phone) phone = val
      else if (key === 'ORG' && !org) org = val.split(';')[0] || val
      else if (key === 'TITLE' && !title) title = val
      else if (key === 'NOTE' && !note) note = val
    }

    if (!email) continue
    results.push({
      name: fn || nField || email.split('@')[0],
      email,
      phone: phone || undefined,
      company: org || undefined,
      jobTitle: title || undefined,
      notes: note || undefined,
      source: 'manual',
    })
  }
  return results
}

export function serializeVcards(contacts: ContactInfo[]): string {
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
  return contacts
    .map((c) => {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${esc(c.name || c.email)}`,
        `EMAIL;TYPE=INTERNET:${c.email}`,
      ]
      if (c.phone) lines.push(`TEL;TYPE=CELL:${esc(c.phone)}`)
      if (c.company) {
        lines.push(`ORG:${esc(c.company)}${c.department ? `;${esc(c.department)}` : ''}`)
      }
      if (c.jobTitle) lines.push(`TITLE:${esc(c.jobTitle)}`)
      if (c.notes) lines.push(`NOTE:${esc(c.notes)}`)
      lines.push('END:VCARD')
      return lines.join('\r\n')
    })
    .join('\r\n')
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

export function parseContactsCsv(csvText: string): Array<Partial<ContactInfo> & { name: string; email: string }> {
  const lines = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim())
  if (lines.length < 2) return []
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase())
  const findCol = (...names: string[]) =>
    headers.findIndex((h) => names.some((n) => h === n || h.includes(n)))

  const emailIdx = findCol('email', 'e-mail', 'mail')
  const nameIdx = findCol('name', 'full name', 'display name', 'tên', 'họ tên')
  const firstIdx = findCol('first name', 'given name')
  const lastIdx = findCol('last name', 'family name')
  const phoneIdx = findCol('phone', 'mobile', 'tel', 'điện thoại')
  const companyIdx = findCol('company', 'organization', 'org', 'công ty')
  const titleIdx = findCol('title', 'job title', 'chức danh')
  const deptIdx = findCol('department', 'phòng ban')
  const noteIdx = findCol('notes', 'note', 'ghi chú')

  if (emailIdx < 0) return []
  const out: Array<Partial<ContactInfo> & { name: string; email: string }> = []
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i])
    const email = (cols[emailIdx] || '').trim().toLowerCase()
    if (!email || !email.includes('@')) continue
    const combinedName =
      (nameIdx >= 0 ? cols[nameIdx] : '') ||
      [firstIdx >= 0 ? cols[firstIdx] : '', lastIdx >= 0 ? cols[lastIdx] : '']
        .filter(Boolean)
        .join(' ')
    out.push({
      name: combinedName.trim() || email.split('@')[0],
      email,
      phone: phoneIdx >= 0 ? cols[phoneIdx] || undefined : undefined,
      company: companyIdx >= 0 ? cols[companyIdx] || undefined : undefined,
      jobTitle: titleIdx >= 0 ? cols[titleIdx] || undefined : undefined,
      department: deptIdx >= 0 ? cols[deptIdx] || undefined : undefined,
      notes: noteIdx >= 0 ? cols[noteIdx] || undefined : undefined,
      source: 'manual',
    })
  }
  return out
}

export function serializeContactsCsv(contacts: ContactInfo[]): string {
  const esc = (v?: string) => {
    const s = (v || '').replace(/"/g, '""')
    return /[",\r\n]/.test(s) ? `"${s}"` : s
  }
  const header = 'Name,Email,Phone,Company,Job Title,Department,Notes'
  const rows = contacts.map((c) =>
    [c.name, c.email, c.phone, c.company, c.jobTitle, c.department, c.notes].map(esc).join(','),
  )
  return `${header}\r\n${rows.join('\r\n')}\r\n`
}

export function findDuplicateContactClusters(contacts: ContactInfo[]): DuplicateContactCluster[] {
  const clusters: DuplicateContactCluster[] = []
  const byEmail = new Map<string, ContactInfo[]>()
  const byName = new Map<string, ContactInfo[]>()
  const byPhone = new Map<string, ContactInfo[]>()

  for (const c of contacts) {
    const emailKey = c.email.trim().toLowerCase()
    if (emailKey) {
      byEmail.set(emailKey, [...(byEmail.get(emailKey) || []), c])
    }
    const nameKey = c.name.trim().toLowerCase().replace(/\s+/g, ' ')
    if (nameKey && nameKey.length >= 3) {
      byName.set(nameKey, [...(byName.get(nameKey) || []), c])
    }
    const phoneKey = (c.phone || '').replace(/\D/g, '')
    if (phoneKey.length >= 8) {
      byPhone.set(phoneKey, [...(byPhone.get(phoneKey) || []), c])
    }
  }

  const seenClusterIds = new Set<string>()
  const pushClusters = (map: Map<string, ContactInfo[]>, reason: DuplicateContactCluster['reason']) => {
    for (const [key, list] of map.entries()) {
      if (list.length < 2) continue
      const sig = list.map((c) => c.id).sort().join('|')
      if (seenClusterIds.has(sig)) continue
      seenClusterIds.add(sig)
      clusters.push({ key, reason, contacts: list })
    }
  }
  pushClusters(byEmail, 'same_email')
  pushClusters(byPhone, 'same_phone')
  pushClusters(byName, 'same_name')
  return clusters
}

// ── H2: RFC 6068 mailto: URL Parser ────────────────────────────────────────

export function parseMailtoUrl(rawUrl: string): MailtoPayload | null {
  if (!rawUrl || !/^mailto:/i.test(rawUrl.trim())) return null
  const withoutScheme = rawUrl.trim().replace(/^mailto:/i, '')
  const qIdx = withoutScheme.indexOf('?')
  const pathPart = qIdx >= 0 ? withoutScheme.slice(0, qIdx) : withoutScheme
  const queryPart = qIdx >= 0 ? withoutScheme.slice(qIdx + 1) : ''

  const splitAddrs = (raw: string): string[] =>
    decodeURIComponent(raw || '')
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'))

  const to = splitAddrs(pathPart)
  const cc: string[] = []
  const bcc: string[] = []
  let subject: string | undefined
  let body: string | undefined

  if (queryPart) {
    const params = new URLSearchParams(queryPart)
    for (const [k, v] of params.entries()) {
      const key = k.toLowerCase()
      if (key === 'to') to.push(...splitAddrs(v))
      else if (key === 'cc') cc.push(...splitAddrs(v))
      else if (key === 'bcc') bcc.push(...splitAddrs(v))
      else if (key === 'subject') subject = v
      else if (key === 'body') body = v
    }
  }

  return {
    to: Array.from(new Set(to)),
    cc: cc.length ? Array.from(new Set(cc)) : undefined,
    bcc: bcc.length ? Array.from(new Set(bcc)) : undefined,
    subject,
    body,
  }
}
