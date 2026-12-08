import type { MailAddress, MailAttachment, ParsedEmail } from '../types'
import {
  buildSmtpResolver,
  isExchangeLegacyAddress,
  sanitizeAddressList,
  sanitizeSingleAddress,
  splitAddressHeader,
  type SmtpResolver,
} from '../address/exchange-sanitizer'

export function parseAddress(raw: string, resolver?: SmtpResolver): MailAddress {
  const decoded = decodeRfc2047(raw).trim()
  const sanitized = sanitizeSingleAddress(decoded, resolver)
  if (sanitized.status === 'valid' && sanitized.address) {
    return {
      name: sanitized.address.name || sanitized.address.address,
      address: sanitized.address.address,
    }
  }
  if (sanitized.status === 'unresolved_exchange' && sanitized.unresolved) {
    return {
      name: sanitized.unresolved.displayName || decoded,
      address: sanitized.unresolved.legacyDn,
    }
  }
  const match = /(.*?)\s*<(.+?)>/.exec(decoded)
  if (match) {
    const name = match[1].replace(/^["']|["']$/g, '').trim()
    return { name: name || match[2], address: match[2].toLowerCase() }
  }
  return { name: decoded, address: decoded.toLowerCase() }
}

export function parseAddressList(
  raw: string | string[] | undefined,
  resolver?: SmtpResolver,
): MailAddress[] {
  if (!raw) return []
  const joined = Array.isArray(raw) ? raw.join(', ') : raw
  const decoded = decodeRfc2047(joined)
  const sanitized = sanitizeAddressList(decoded, resolver)
  const result: MailAddress[] = sanitized.addresses.map((a) => ({
    name: a.name || a.address,
    address: a.address,
  }))
  // Preserve unresolved Exchange entries so downstream reply/migration layers can resolve them via Contacts/DB
  for (const unresolved of sanitized.unresolvedExchange) {
    result.push({
      name: unresolved.displayName || unresolved.raw,
      address: unresolved.legacyDn,
    })
  }
  if (result.length > 0) return result
  return splitAddressHeader(decoded).map((token) => parseAddress(token, resolver))
}

export function parseMimeHeaders(headerSection: string): Record<string, string | string[]> {
  const headers: Record<string, string | string[]> = {}
  const unfolded = headerSection.replace(/\r?\n[ \t]+/g, ' ')
  const lines = unfolded.split(/\r?\n/)

  for (const line of lines) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const val = line.slice(idx + 1).trim()
    const existing = headers[key]
    if (existing) {
      if (Array.isArray(existing)) existing.push(val)
      else headers[key] = [existing, val]
    } else {
      headers[key] = val
    }
  }
  return headers
}

const UTF8_STRICT_DECODER = new TextDecoder('utf-8', { fatal: true })
const WIN1252_DECODER = new TextDecoder('windows-1252', { fatal: false })

function normalizeCharsetName(rawCharset: string): string {
  const cs = String(rawCharset || 'utf-8')
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase()
  if (!cs || cs === 'utf8' || cs === 'utf-8' || cs === 'us-ascii' || cs === 'ascii') {
    return 'utf-8'
  }
  if (cs === 'cp1252' || cs === 'ansi' || cs === 'latin1' || cs === 'latin-1') {
    return 'windows-1252'
  }
  if (cs === 'cp1258') return 'windows-1258'
  return cs
}

/**
 * Giải mã mảng byte UTF-8 có lẫn byte legacy (bệnh kinh điển của Microsoft Outlook 16.0:
 * văn bản tiếng Việt UTF-8 hợp lệ nhưng dòng trống `<o:p>&nbsp;</o:p>` xuất byte đơn lẻ `0xA0`).
 * Giữ nguyên mọi chuỗi UTF-8 hợp lệ theo RFC 3629 và giải mã từng byte lẻ bằng Windows-1252
 * thay vì biến chúng thành ký tự lỗi U+FFFD (``).
 */
function decodeMixedUtf8OrWin1252(bytes: Uint8Array): string {
  try {
    return UTF8_STRICT_DECODER.decode(bytes)
  } catch {
    // Fallback byte-by-byte: ưu tiên chuỗi UTF-8 đa byte hợp lệ, byte lạc giải mã qua Windows-1252
  }
  let out = ''
  let chunkStart = 0
  let i = 0
  const len = bytes.length
  const flushValid = (end: number) => {
    if (end > chunkStart) {
      out += UTF8_STRICT_DECODER.decode(bytes.subarray(chunkStart, end))
    }
  }
  while (i < len) {
    const b0 = bytes[i]
    if (b0 < 0x80) {
      i++
      continue
    }
    let seqLen = 0
    if (b0 >= 0xc2 && b0 <= 0xdf && i + 1 < len) {
      const b1 = bytes[i + 1]
      if ((b1 & 0xc0) === 0x80) seqLen = 2
    } else if (b0 >= 0xe0 && b0 <= 0xef && i + 2 < len) {
      const b1 = bytes[i + 1]
      const b2 = bytes[i + 2]
      const validSecond =
        (b0 === 0xe0 ? b1 >= 0xa0 && b1 <= 0xbf : b0 === 0xed ? b1 >= 0x80 && b1 <= 0x9f : (b1 & 0xc0) === 0x80)
      if (validSecond && (b2 & 0xc0) === 0x80) seqLen = 3
    } else if (b0 >= 0xf0 && b0 <= 0xf4 && i + 3 < len) {
      const b1 = bytes[i + 1]
      const b2 = bytes[i + 2]
      const b3 = bytes[i + 3]
      const validSecond =
        b0 === 0xf0 ? b1 >= 0x90 && b1 <= 0xbf : b0 === 0xf4 ? b1 >= 0x80 && b1 <= 0x8f : (b1 & 0xc0) === 0x80
      if (validSecond && (b2 & 0xc0) === 0x80 && (b3 & 0xc0) === 0x80) seqLen = 4
    }

    if (seqLen > 0) {
      i += seqLen
    } else {
      flushValid(i)
      out += WIN1252_DECODER.decode(bytes.subarray(i, i + 1))
      i++
      chunkStart = i
    }
  }
  flushValid(len)
  return out
}

function decodeBytesWithCharset(bytes: Uint8Array, rawCharset = 'utf-8'): string {
  const cs = normalizeCharsetName(rawCharset)
  if (cs === 'utf-8') {
    return decodeMixedUtf8OrWin1252(bytes)
  }
  try {
    return new TextDecoder(cs, { fatal: false }).decode(bytes)
  } catch {
    return decodeMixedUtf8OrWin1252(bytes)
  }
}

function isRawLatin1WithHighBytes(input: string): boolean {
  let hasHighByte = false
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code > 0xff) return false
    if (code >= 0x80) hasHighByte = true
  }
  return hasHighByte
}

function decodeRfc2047(raw: string): string {
  if (!raw) return raw
  const base = isRawLatin1WithHighBytes(raw)
    ? decodeMixedUtf8OrWin1252(Buffer.from(raw, 'latin1'))
    : raw
  if (!base.includes('=?')) return base
  // Collapse adjacent encoded-words separated only by whitespace per RFC 2047 §6.2
  const normalized = base.replace(/\?=\s+=\?/g, '?==?')
  return normalized.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_m, charset, encoding, text) => {
    try {
      let bytes: Buffer
      if (encoding.toUpperCase() === 'B') {
        bytes = Buffer.from(text, 'base64')
      } else {
        const qp = text
          .replace(/_/g, ' ')
          .replace(/=([0-9A-Fa-f]{2})/g, (_h: string, hex: string) =>
            String.fromCharCode(parseInt(hex, 16)),
          )
        bytes = Buffer.from(qp, 'latin1')
      }
      return decodeBytesWithCharset(bytes, String(charset))
    } catch {
      return text
    }
  })
}

function decodeQuotedPrintable(input: string, charset = 'utf-8'): string {
  const cleaned = input.replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < cleaned.length; i++) {
    if (
      cleaned[i] === '=' &&
      i + 2 < cleaned.length &&
      /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      const code = cleaned.charCodeAt(i)
      if (code <= 0xff) {
        bytes.push(code)
      } else {
        // Trường hợp caller truyền chuỗi Unicode đã decode sẵn thay vì raw latin1 bytes
        for (const b of Buffer.from(cleaned[i], 'utf8')) {
          bytes.push(b)
        }
      }
    }
  }
  return decodeBytesWithCharset(Uint8Array.from(bytes), charset)
}

function decodeTextBody(body: string, contentType: string, transferEncoding: string): string {
  const enc = transferEncoding.trim().toLowerCase()
  const csMatch = /charset=["']?([^"';\s]+)["']?/i.exec(contentType)
  const charset = csMatch?.[1]?.trim().toLowerCase() || 'utf-8'

  if (enc === 'base64') {
    const buf = Buffer.from(body.replace(/\s+/g, ''), 'base64')
    return decodeBytesWithCharset(buf, charset)
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(body, charset)
  }
  if (isRawLatin1WithHighBytes(body)) {
    return decodeBytesWithCharset(Buffer.from(body, 'latin1'), charset)
  }
  return body
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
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
}

export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match
    }
    return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? match
  })
}

export function stripHtmlToText(html: string): string {
  if (!html) return ''
  const withoutBlocks = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script|head|title|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|tr|li|h[1-6]|blockquote|section|article)>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
  return decodeHtmlEntities(withoutBlocks)
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeMimeFilename(raw: string): string {
  const trimmed = raw.replace(/^["']|["']$/g, '').trim()
  // RFC 2231: charset'language'percent-encoded-value (e.g. utf-8''report%20Q4.pdf)
  const rfc2231 = /^([^']*)'[^']*'(.*)$/i.exec(trimmed)
  if (rfc2231) {
    try {
      return decodeURIComponent(rfc2231[2])
    } catch {
      return rfc2231[2]
    }
  }
  return decodeRfc2047(trimmed)
}

function normalizeContentId(raw: string | string[] | undefined): string {
  if (!raw) return ''
  const first = Array.isArray(raw) ? raw[0] : raw
  return String(first).trim().replace(/^<|>$/g, '').trim()
}

function encodePartToBase64(partBody: string, transferEncoding: string): {
  base64: string
  sizeBytes: number
} {
  const enc = transferEncoding.trim().toLowerCase()
  if (enc === 'base64') {
    const clean = partBody.replace(/\s+/g, '')
    return {
      base64: clean,
      sizeBytes: Buffer.from(clean, 'base64').length,
    }
  }
  if (enc === 'quoted-printable') {
    const cleaned = partBody.replace(/=\r?\n/g, '')
    const bytes: number[] = []
    for (let i = 0; i < cleaned.length; i++) {
      if (
        cleaned[i] === '=' &&
        i + 2 < cleaned.length &&
        /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))
      ) {
        bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16))
        i += 2
      } else {
        bytes.push(cleaned.charCodeAt(i) & 0xff)
      }
    }
    const buf = Buffer.from(bytes)
    return { base64: buf.toString('base64'), sizeBytes: buf.length }
  }
  const buf = Buffer.from(partBody, 'latin1')
  return { base64: buf.toString('base64'), sizeBytes: buf.length }
}

/**
 * Thay thế toàn bộ tham chiếu ảnh nội tuyến `cid:...` (trong src/background/CSS url)
 * sang Data URI `data:<mime>;base64,...` để trình đọc email hiển thị trực tiếp mà không
 * cần trình xử lý giao thức `cid:`. Dùng chung cho cả lúc parse EML lẫn sửa dữ liệu cache cũ.
 */
export function resolveInlineCidImages(
  html: string,
  resources: ReadonlyArray<{
    contentId?: string
    contentLocation?: string
    filename?: string
    mimeType: string
    contentBase64?: string
  }>,
  onResolvedKey?: (resourceIndex: number) => void,
): string {
  if (!html || !resources || resources.length === 0) return html
  if (!/cid:/i.test(html) && !resources.some((r) => Boolean(r.contentLocation))) return html

  const byCid = new Map<string, { dataUri: string; index: number }>()
  const byFilename = new Map<string, { dataUri: string; index: number }>()
  const byLocation = new Map<string, { dataUri: string; index: number }>()

  resources.forEach((res, index) => {
    if (!res.contentBase64) return
    const cleanB64 = res.contentBase64.replace(/\s+/g, '')
    if (!cleanB64) return
    const mime = (res.mimeType || 'application/octet-stream').split(';')[0].trim()
    const entry = { dataUri: `data:${mime};base64,${cleanB64}`, index }

    const cid = normalizeContentId(res.contentId).toLowerCase()
    if (cid) {
      byCid.set(cid, entry)
      const beforeAt = cid.split('@')[0]
      if (beforeAt && !byFilename.has(beforeAt)) {
        byFilename.set(beforeAt, entry)
      }
    }
    if (res.filename) {
      const fn = res.filename.trim().toLowerCase()
      if (fn && !byFilename.has(fn)) {
        byFilename.set(fn, entry)
      }
    }
    if (res.contentLocation) {
      const loc = res.contentLocation.trim().toLowerCase()
      if (loc) byLocation.set(loc, entry)
    }
  })

  const lookupCid = (rawCid: string): { dataUri: string; index: number } | undefined => {
    const trimmed = rawCid.trim().replace(/^<|>$/g, '')
    const lower = trimmed.toLowerCase()
    let hit = byCid.get(lower)
    if (!hit) {
      try {
        const decoded = decodeURIComponent(trimmed).toLowerCase()
        hit = byCid.get(decoded) || byFilename.get(decoded)
      } catch {
        // giữ nguyên nếu không phải chuỗi percent-encoded
      }
    }
    if (!hit) {
      const prefix = lower.split('@')[0]
      if (prefix) hit = byFilename.get(prefix)
    }
    return hit
  }

  let updated = html.replace(
    /((?:src|background)\s*=\s*["']?)cid:([^"'\s>)]+)(["']?)/gi,
    (match, prefix: string, rawCid: string, suffix: string) => {
      const hit = lookupCid(rawCid)
      if (!hit) return match
      onResolvedKey?.(hit.index)
      return `${prefix}${hit.dataUri}${suffix}`
    },
  )

  updated = updated.replace(
    /url\(\s*(["']?)cid:([^"'\s)]+)\1\s*\)/gi,
    (match, quote: string, rawCid: string) => {
      const hit = lookupCid(rawCid)
      if (!hit) return match
      onResolvedKey?.(hit.index)
      return `url(${quote}${hit.dataUri}${quote})`
    },
  )

  if (byLocation.size > 0) {
    updated = updated.replace(
      /((?:src|background)\s*=\s*["'])([^"']+)(["'])/gi,
      (match, prefix: string, rawUrl: string, suffix: string) => {
        const hit = byLocation.get(rawUrl.trim().toLowerCase())
        if (!hit) return match
        onResolvedKey?.(hit.index)
        return `${prefix}${hit.dataUri}${suffix}`
      },
    )
  }

  return updated
}

function splitMultipartBody(partBody: string, boundary: string): string[] {
  const escaped = boundary.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(?:^|\\r?\\n)--${escaped}(--)?[ \\t]*(?:\\r?\\n|$)`, 'g')
  const markers: Array<{ start: number; end: number; closing: boolean }> = []
  let m: RegExpExecArray | null
  while ((m = re.exec(partBody)) !== null) {
    markers.push({
      start: m.index,
      end: re.lastIndex,
      closing: Boolean(m[1]),
    })
    if (m[1]) break
  }

  if (markers.length === 0) return []
  const parts: string[] = []
  for (let i = 0; i < markers.length; i++) {
    const cur = markers[i]
    if (cur.closing) break
    const next = markers[i + 1]
    const slice = next ? partBody.slice(cur.end, next.start) : partBody.slice(cur.end)
    if (slice.trim()) {
      parts.push(slice)
    }
  }
  return parts
}

export function parseEml(rawInput: string | Uint8Array): ParsedEmail {
  const rawEml =
    typeof rawInput === 'string' ? rawInput : Buffer.from(rawInput).toString('latin1')
  const splitIdx = rawEml.search(/\r?\n\r?\n/)
  const headerPart = splitIdx >= 0 ? rawEml.slice(0, splitIdx) : rawEml
  const bodyPart = splitIdx >= 0 ? rawEml.slice(splitIdx).replace(/^(?:\r?\n)+/, '') : ''

  const headers = parseMimeHeaders(headerPart)

  const subject = decodeRfc2047(String(headers['subject'] || '(No Subject)'))
  const fromRaw = decodeRfc2047(String(headers['from'] || 'unknown@example.com'))
  const from = parseAddress(fromRaw)
  const to = parseAddressList(headers['to'])
  const cc = parseAddressList(headers['cc'])
  const bcc = parseAddressList(headers['bcc'])
  const messageId = String(
    headers['message-id'] ||
      `<msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@genoffice>`,
  )
  const inReplyTo = headers['in-reply-to'] ? String(headers['in-reply-to']) : undefined
  const references = headers['references']
    ? (Array.isArray(headers['references'])
        ? headers['references'].join(' ')
        : String(headers['references'])
      )
        .split(/\s+/)
        .filter(Boolean)
    : []

  const dateStr = headers['date'] ? String(headers['date']) : ''
  const parsedDate = dateStr ? new Date(dateStr).getTime() : Date.now()
  const date = Number.isNaN(parsedDate) ? Date.now() : parsedDate

  // Clean threading key
  const threadId = inReplyTo || (references.length > 0 ? references[0] : messageId)

  let bodyText = ''
  let bodyHtml: string | undefined
  interface CandidateResource {
    attachment: MailAttachment
    contentLocation?: string
    isExplicitAttachment: boolean
    isInlineImage: boolean
  }
  const resources: CandidateResource[] = []

  const walkPart = (
    partHeaders: Record<string, string | string[]>,
    partBody: string,
    depth = 0,
  ): void => {
    if (depth > 8) return
    const pTypeRaw = String(partHeaders['content-type'] || 'text/plain')
    const pType = pTypeRaw.toLowerCase()
    const mimeType = pType.split(';')[0].trim() || 'text/plain'
    const pEnc = String(partHeaders['content-transfer-encoding'] || '')
    const pDisposition = String(partHeaders['content-disposition'] || '')
    const contentId = normalizeContentId(partHeaders['content-id'])
    const contentLocation = partHeaders['content-location']
      ? String(
          Array.isArray(partHeaders['content-location'])
            ? partHeaders['content-location'][0]
            : partHeaders['content-location'],
        ).trim()
      : undefined
    const boundaryMatch = /boundary=["']?([^"';\r\n]+)["']?/i.exec(pTypeRaw)

    if (pType.includes('multipart/') && boundaryMatch?.[1]) {
      const parts = splitMultipartBody(partBody, boundaryMatch[1])
      for (const seg of parts) {
        const sSplit = seg.search(/\r?\n\r?\n/)
        const sHeaders = sSplit >= 0 ? parseMimeHeaders(seg.slice(0, sSplit)) : {}
        const sBody = sSplit >= 0 ? seg.slice(sSplit).replace(/^(?:\r?\n)+/, '') : seg
        walkPart(sHeaders, sBody, depth + 1)
      }
      return
    }

    const filenameMatch =
      /filename\*?=([^;\r\n]+)/i.exec(pDisposition) ||
      /name\*?=([^;\r\n]+)/i.exec(pTypeRaw)
    const isExplicitAttachment = /\battachment\b/i.test(pDisposition)
    const isTextPart = mimeType === 'text/plain' || mimeType === 'text/html'
    const isImagePart = mimeType.startsWith('image/')
    const isCalendarPart = mimeType === 'text/calendar' || mimeType === 'application/ics'
    const hasInlineResourceKey = Boolean(contentId || contentLocation)

    if (
      isExplicitAttachment ||
      isImagePart ||
      isCalendarPart ||
      (hasInlineResourceKey && !isTextPart) ||
      (filenameMatch && !isTextPart)
    ) {
      const extFromMime = isCalendarPart
        ? 'ics'
        : mimeType.includes('/')
          ? mimeType.split('/')[1].split('+')[0]
          : 'bin'
      const fallbackName = isCalendarPart
        ? `invite${resources.length > 0 ? `-${resources.length + 1}` : ''}.ics`
        : contentId
          ? contentId.split('@')[0] || `inline-${resources.length + 1}.${extFromMime}`
          : `attachment-${resources.length + 1}.${extFromMime}`
      const decodedName = filenameMatch?.[1] ? decodeMimeFilename(filenameMatch[1]) : fallbackName
      const { base64, sizeBytes } = encodePartToBase64(partBody, pEnc)
      resources.push({
        attachment: {
          id: `att-${Date.now()}-${resources.length}`,
          filename: decodedName || fallbackName,
          mimeType,
          sizeBytes,
          contentBase64: base64,
          ...(contentId ? { contentId } : {}),
        },
        contentLocation,
        isExplicitAttachment,
        isInlineImage: isImagePart && (/\binline\b/i.test(pDisposition) || hasInlineResourceKey),
      })
    } else if (mimeType === 'text/html') {
      const decoded = decodeTextBody(partBody, pTypeRaw, pEnc)
      bodyHtml = bodyHtml ? `${bodyHtml}\n${decoded}` : decoded
    } else if (mimeType === 'text/plain') {
      const decoded = decodeTextBody(partBody, pTypeRaw, pEnc)
      bodyText = bodyText ? `${bodyText}\n${decoded}` : decoded
    }
  }

  walkPart(headers, bodyPart)

  const consumedInlineIndices = new Set<number>()
  if (bodyHtml && resources.length > 0) {
    bodyHtml = resolveInlineCidImages(
      bodyHtml,
      resources.map((r) => ({
        contentId: r.attachment.contentId,
        contentLocation: r.contentLocation,
        filename: r.attachment.filename,
        mimeType: r.attachment.mimeType,
        contentBase64: r.attachment.contentBase64,
      })),
      (idx) => consumedInlineIndices.add(idx),
    )
  }

  // Giữ toàn bộ tệp đính kèm thật (và ảnh không được nhúng nội tuyến), ẩn ảnh chữ ký cid: đã hiển thị trực tiếp trong nội dung thư
  const attachments: MailAttachment[] = resources
    .filter((r, idx) => r.isExplicitAttachment || !(r.isInlineImage && consumedInlineIndices.has(idx)))
    .map((r) => r.attachment)

  if (!bodyText && bodyHtml) {
    bodyText = stripHtmlToText(bodyHtml)
  }

  // Zero-touch Exchange resolution: if any parsed header still contains EX:/X.500/IMCEAEX,
  // build an SMTP resolver from quoted body headers and re-resolve automatically.
  const hasUnresolvedExchange =
    isExchangeLegacyAddress(from.address) ||
    to.some((a) => isExchangeLegacyAddress(a.address)) ||
    cc.some((a) => isExchangeLegacyAddress(a.address)) ||
    bcc.some((a) => isExchangeLegacyAddress(a.address))

  let resolvedFrom = from
  let resolvedTo = to
  let resolvedCc = cc
  let resolvedBcc = bcc
  if (hasUnresolvedExchange && (bodyText || bodyHtml)) {
    const bodyResolver = buildSmtpResolver({
      knownAddresses: [from, ...to, ...cc, ...bcc].filter((a) => !isExchangeLegacyAddress(a.address)),
      bodyTexts: [bodyText, bodyHtml || ''].filter(Boolean),
    })
    resolvedFrom = isExchangeLegacyAddress(from.address) ? parseAddress(fromRaw, bodyResolver) : from
    resolvedTo = to.some((a) => isExchangeLegacyAddress(a.address))
      ? parseAddressList(headers['to'], bodyResolver)
      : to
    resolvedCc = cc.some((a) => isExchangeLegacyAddress(a.address))
      ? parseAddressList(headers['cc'], bodyResolver)
      : cc
    resolvedBcc = bcc.some((a) => isExchangeLegacyAddress(a.address))
      ? parseAddressList(headers['bcc'], bodyResolver)
      : bcc
  }

  const cleanSource =
    bodyText && !bodyText.includes('\uFFFD')
      ? decodeHtmlEntities(bodyText).replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
      : bodyHtml
        ? stripHtmlToText(bodyHtml)
        : decodeHtmlEntities(bodyText || '').replace(/[\u00A0\u200B-\u200D\uFEFF\uFFFD]/g, ' ')
  const snippet = cleanSource.replace(/\s+/g, ' ').trim().slice(0, 160).trim()

  return {
    messageId,
    threadId,
    inReplyTo,
    references,
    subject,
    from: resolvedFrom,
    to: resolvedTo,
    cc: resolvedCc,
    bcc: resolvedBcc,
    date,
    bodyText,
    bodyHtml,
    snippet,
    attachments,
    headers,
    flags: {
      unread: true,
      starred: false,
      draft: false,
      hasAttachments: attachments.length > 0,
    },
  }
}
