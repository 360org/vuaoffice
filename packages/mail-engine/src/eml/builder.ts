import type { MailAddress, MailAttachment } from '../types'

export interface ComposeOptions {
  from: MailAddress
  to: MailAddress[]
  cc?: MailAddress[]
  bcc?: MailAddress[]
  subject: string
  bodyText: string
  bodyHtml?: string
  inReplyTo?: string
  references?: string[]
  attachments?: MailAttachment[]
  priority?: 'high' | 'normal' | 'low'
  sensitivity?: 'normal' | 'personal' | 'private' | 'confidential'
  replyTo?: string
  readReceiptTo?: string
  deliveryReceiptTo?: string
  extraHeaders?: Record<string, string>
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function encodeRfc2047(text: string): string {
  const clean = sanitizeHeaderValue(text)
  if (!clean || !/[^\x20-\x7E]/.test(clean)) return clean

  // Chunk by Unicode code points so multi-byte UTF-8 sequences are never split mid-character.
  const chunks: string[] = []
  let current = ''
  for (const ch of clean) {
    const next = current + ch
    if (Buffer.byteLength(next, 'utf8') > 45 && current) {
      chunks.push(`=?UTF-8?B?${Buffer.from(current, 'utf8').toString('base64')}?=`)
      current = ch
    } else {
      current = next
    }
  }
  if (current) {
    chunks.push(`=?UTF-8?B?${Buffer.from(current, 'utf8').toString('base64')}?=`)
  }
  return chunks.join(' ')
}

function wrapBase64(b64: string): string {
  const clean = b64.replace(/\s+/g, '')
  if (!clean) return ''
  return clean.match(/.{1,76}/g)?.join('\r\n') || ''
}

function formatAddress(addr: MailAddress): string {
  const email = sanitizeHeaderValue(addr.address)
  if (!addr.name) return email
  const cleanName = sanitizeHeaderValue(addr.name)
  if (!cleanName || cleanName === email) return email
  if (/[^\x20-\x7E]/.test(cleanName)) {
    return `${encodeRfc2047(cleanName)} <${email}>`
  }
  return `"${cleanName.replace(/"/g, '\\"')}" <${email}>`
}

export function buildEml(opts: ComposeOptions): string {
  const boundary = `----=_Part_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  const lines: string[] = []
  const msgDomain = sanitizeHeaderValue(opts.from.address.split('@')[1] || '360.org.vn')

  lines.push(`From: ${formatAddress(opts.from)}`)
  lines.push(`To: ${opts.to.map(formatAddress).join(', ')}`)
  if (opts.cc && opts.cc.length > 0) lines.push(`Cc: ${opts.cc.map(formatAddress).join(', ')}`)
  if (opts.bcc && opts.bcc.length > 0) lines.push(`Bcc: ${opts.bcc.map(formatAddress).join(', ')}`)
  lines.push(`Subject: ${encodeRfc2047(opts.subject)}`)
  lines.push(`Date: ${new Date().toUTCString()}`)
  lines.push(`Message-ID: <msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@${msgDomain}>`)

  if (opts.inReplyTo) lines.push(`In-Reply-To: ${sanitizeHeaderValue(opts.inReplyTo)}`)
  if (opts.references && opts.references.length > 0) {
    lines.push(`References: ${opts.references.map(sanitizeHeaderValue).join(' ')}`)
  }
  if (opts.priority === 'high') {
    lines.push('X-Priority: 1 (Highest)')
    lines.push('Importance: High')
  } else if (opts.priority === 'low') {
    lines.push('X-Priority: 5 (Lowest)')
    lines.push('Importance: Low')
  }
  if (opts.replyTo) {
    lines.push(`Reply-To: ${sanitizeHeaderValue(opts.replyTo)}`)
  }
  if (opts.sensitivity && opts.sensitivity !== 'normal') {
    const map: Record<string, string> = {
      personal: 'Personal',
      private: 'Private',
      confidential: 'Company-Confidential',
    }
    if (map[opts.sensitivity]) lines.push(`Sensitivity: ${map[opts.sensitivity]}`)
  }
  if (opts.readReceiptTo) {
    lines.push(`Disposition-Notification-To: ${sanitizeHeaderValue(opts.readReceiptTo)}`)
  }
  if (opts.deliveryReceiptTo) {
    lines.push(`Return-Receipt-To: ${sanitizeHeaderValue(opts.deliveryReceiptTo)}`)
  }
  if (opts.extraHeaders) {
    for (const [k, v] of Object.entries(opts.extraHeaders)) {
      if (k && v) lines.push(`${sanitizeHeaderValue(k)}: ${sanitizeHeaderValue(v)}`)
    }
  }

  lines.push('MIME-Version: 1.0')

  const hasAttachments = opts.attachments && opts.attachments.length > 0
  const bodyContent = opts.bodyHtml || opts.bodyText || ''
  const bodyMime = opts.bodyHtml ? 'text/html' : 'text/plain'
  const encodedBody = wrapBase64(Buffer.from(bodyContent, 'utf8').toString('base64'))

  if (hasAttachments) {
    lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`)
    lines.push('')
    lines.push(`--${boundary}`)
    lines.push(`Content-Type: ${bodyMime}; charset=utf-8`)
    lines.push('Content-Transfer-Encoding: base64')
    lines.push('')
    lines.push(encodedBody)

    for (const att of opts.attachments || []) {
      const safeName = encodeRfc2047(att.filename || 'attachment.bin').replace(/"/g, '\\"')
      lines.push(`--${boundary}`)
      lines.push(`Content-Type: ${sanitizeHeaderValue(att.mimeType || 'application/octet-stream')}; name="${safeName}"`)
      lines.push(`Content-Disposition: attachment; filename="${safeName}"`)
      lines.push('Content-Transfer-Encoding: base64')
      lines.push('')
      lines.push(wrapBase64(att.contentBase64 || ''))
    }
    lines.push(`--${boundary}--`)
  } else {
    lines.push(`Content-Type: ${bodyMime}; charset=utf-8`)
    lines.push('Content-Transfer-Encoding: base64')
    lines.push('')
    lines.push(encodedBody)
  }

  return lines.join('\r\n')
}
