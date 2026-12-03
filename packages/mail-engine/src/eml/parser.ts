import type { MailAddress, MailAttachment, ParsedEmail } from '../types'

export function parseAddress(raw: string): MailAddress {
  const trimmed = raw.trim()
  const match = /(.*?)\s*<(.+?)>/.exec(trimmed)
  if (match) {
    const name = match[1].replace(/^["']|["']$/g, '').trim()
    return { name: name || match[2], address: match[2].toLowerCase() }
  }
  return { name: trimmed, address: trimmed.toLowerCase() }
}

export function parseAddressList(raw: string | string[] | undefined): MailAddress[] {
  if (!raw) return []
  const list = Array.isArray(raw) ? raw.join(',') : raw
  return list
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(parseAddress)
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

function decodeRfc2047(raw: string): string {
  if (!raw || !raw.includes('=?')) return raw
  // Collapse adjacent encoded-words separated only by whitespace per RFC 2047 §6.2
  const normalized = raw.replace(/\?=\s+=\?/g, '?==?')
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
      const cs = String(charset).trim().toLowerCase()
      return new TextDecoder(cs === 'utf8' || cs === 'utf-8' ? 'utf-8' : cs, {
        fatal: false,
      }).decode(bytes)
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
      bytes.push(cleaned.charCodeAt(i) & 0xff)
    }
  }
  try {
    return new TextDecoder(charset, { fatal: false }).decode(Uint8Array.from(bytes))
  } catch {
    return Buffer.from(bytes).toString('utf8')
  }
}

function decodeTextBody(body: string, contentType: string, transferEncoding: string): string {
  const enc = transferEncoding.trim().toLowerCase()
  const csMatch = /charset=["']?([^"';\s]+)["']?/i.exec(contentType)
  const charset = csMatch?.[1]?.trim().toLowerCase() || 'utf-8'

  if (enc === 'base64') {
    const buf = Buffer.from(body.replace(/\s+/g, ''), 'base64')
    try {
      return new TextDecoder(charset === 'utf8' ? 'utf-8' : charset, { fatal: false }).decode(buf)
    } catch {
      return buf.toString('utf8')
    }
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(body, charset === 'utf8' ? 'utf-8' : charset)
  }
  return body
}

export function parseEml(rawEml: string): ParsedEmail {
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
  const attachments: MailAttachment[] = []

  const walkPart = (
    partHeaders: Record<string, string | string[]>,
    partBody: string,
    depth = 0,
  ): void => {
    if (depth > 8) return
    const pTypeRaw = String(partHeaders['content-type'] || 'text/plain')
    const pType = pTypeRaw.toLowerCase()
    const pEnc = String(partHeaders['content-transfer-encoding'] || '')
    const pDisposition = String(partHeaders['content-disposition'] || '')
    const boundaryMatch = /boundary=["']?([^"';\r\n]+)["']?/i.exec(pTypeRaw)

    if (pType.includes('multipart/') && boundaryMatch?.[1]) {
      const escapedBoundary = boundaryMatch[1].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const segments = partBody.split(new RegExp(`--${escapedBoundary}(?:--)?`))
      for (const seg of segments) {
        const s = seg.trim()
        if (!s || s === '--') continue
        const sSplit = s.search(/\r?\n\r?\n/)
        const sHeaders = sSplit >= 0 ? parseMimeHeaders(s.slice(0, sSplit)) : {}
        const sBody = sSplit >= 0 ? s.slice(sSplit).replace(/^(?:\r?\n)+/, '') : s
        walkPart(sHeaders, sBody, depth + 1)
      }
      return
    }

    const filenameMatch =
      /filename\*?=([^;\r\n]+)/i.exec(pDisposition) ||
      /name=["']?([^"';\r\n]+)["']?/i.exec(pTypeRaw)
    const isExplicitAttachment = /\battachment\b/i.test(pDisposition)

    if (
      isExplicitAttachment ||
      (filenameMatch && !pType.includes('text/plain') && !pType.includes('text/html'))
    ) {
      const rawName = (filenameMatch?.[1] || `attachment-${attachments.length + 1}`)
        .replace(/^utf-8''/i, '')
        .replace(/^["']|["']$/g, '')
        .trim()
      attachments.push({
        id: `att-${Date.now()}-${attachments.length}`,
        filename: decodeRfc2047(rawName),
        mimeType: pType.split(';')[0].trim(),
        sizeBytes: partBody.length,
        contentBase64:
          pEnc.trim().toLowerCase() === 'base64'
            ? partBody.replace(/\s+/g, '')
            : Buffer.from(partBody).toString('base64'),
      })
    } else if (pType.includes('text/html')) {
      const decoded = decodeTextBody(partBody, pTypeRaw, pEnc)
      bodyHtml = bodyHtml ? `${bodyHtml}\n${decoded}` : decoded
    } else if (pType.includes('text/plain')) {
      const decoded = decodeTextBody(partBody, pTypeRaw, pEnc)
      bodyText = bodyText ? `${bodyText}\n${decoded}` : decoded
    }
  }

  walkPart(headers, bodyPart)
  if (!bodyText && bodyHtml) {
    bodyText = bodyHtml
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  const snippet = (bodyText || bodyHtml?.replace(/<[^>]*>/g, ' ') || '')
    .slice(0, 160)
    .replace(/\s+/g, ' ')
    .trim()

  return {
    messageId,
    threadId,
    inReplyTo,
    references,
    subject,
    from,
    to,
    cc,
    bcc,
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
