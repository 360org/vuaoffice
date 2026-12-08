import { inflateRawSync } from 'node:zlib'
import { buildEml } from '../eml/builder'
import { parseEml } from '../eml/parser'
import type { MailAddress, ParsedEmail } from '../types'

/**
 * H1: Bộ đọc & xuất chuẩn cho .mbox (RFC 4155), .olm (Outlook for Mac ZIP Archive)
 * và mẫu thư .emltpl (VuaOffice / RFC 822 template).
 * ponytail: không dùng thư viện ZIP ngoài — giải nén trực tiếp EOCD + Central Directory bằng node:zlib.
 */

export interface MboxEmailInput {
  from: string | MailAddress
  to?: Array<string | MailAddress>
  cc?: Array<string | MailAddress>
  bcc?: Array<string | MailAddress>
  subject?: string
  date?: Date | string
  bodyHtml?: string
  bodyText?: string
  messageId?: string
}

function toMailAddress(raw: string | MailAddress): MailAddress {
  if (typeof raw !== 'string') {
    return {
      name: raw.name || '',
      address: (raw.address || 'unknown@vuaoffice.local').trim(),
    }
  }
  const trimmed = raw.trim()
  const bracket = trimmed.match(/^(.*?)<([^>]+)>$/)
  if (bracket) {
    return {
      name: bracket[1].replace(/^["'\s]+|["'\s]+$/g, ''),
      address: bracket[2].trim(),
    }
  }
  return { name: '', address: trimmed || 'unknown@vuaoffice.local' }
}

export interface MboxImportResult {
  format: 'mbox'
  messages: ParsedEmail[]
  skippedCount: number
}

export interface OlmImportResult {
  format: 'olm'
  folders: string[]
  messages: ParsedEmail[]
}

export interface EmlTemplateData {
  name: string
  subject: string
  to: string[]
  cc: string[]
  bodyHtml: string
  bodyText: string
}

/**
 * Tách một tệp .mbox (RFC 4155) thành từng thư RFC 822 và parse bằng parseEml.
 * Hỗ trợ bỏ escape dòng `>From ` (mboxrd/mboxo).
 */
export function parseMbox(rawMbox: string): MboxImportResult {
  const normalized = rawMbox.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const chunks: string[] = []
  let current: string[] = []
  let started = false

  for (const line of lines) {
    // Dòng phân tách RFC 4155: "From <sender> <date>" (không bắt đầu bằng >From)
    if (/^From\s+\S+/.test(line) && (!started || current.length > 0)) {
      if (started && current.length > 0) {
        chunks.push(current.join('\n'))
      }
      current = []
      started = true
      continue
    }
    if (started) {
      // Unescape ">From " thành "From "
      current.push(line.startsWith('>From ') ? line.slice(1) : line)
    } else if (line.trim()) {
      // Trường hợp tệp mbox thiếu dòng "From " đầu tiên (single RFC 822)
      started = true
      current.push(line)
    }
  }
  if (started && current.length > 0) {
    chunks.push(current.join('\n'))
  }

  const messages: ParsedEmail[] = []
  let skippedCount = 0
  for (const raw of chunks) {
    const trimmed = raw.trim()
    if (!trimmed) {
      skippedCount++
      continue
    }
    try {
      messages.push(parseEml(trimmed))
    } catch {
      skippedCount++
    }
  }
  return { format: 'mbox', messages, skippedCount }
}

/**
 * Xuất danh sách email ra chuỗi .mbox chuẩn RFC 4155 (escape dòng "From " thành ">From ").
 */
export function buildMbox(emails: MboxEmailInput[]): string {
  const blocks: string[] = []
  for (const email of emails) {
    const fromAddr = toMailAddress(email.from || 'MAILER-DAEMON')
    const sender = fromAddr.address || 'MAILER-DAEMON'
    const d = email.date instanceof Date ? email.date : email.date ? new Date(email.date) : new Date()
    const mboxDate = Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString()
    const eml = buildEml({
      from: fromAddr,
      to: (email.to || []).map(toMailAddress),
      cc: (email.cc || []).map(toMailAddress),
      bcc: (email.bcc || []).map(toMailAddress),
      subject: email.subject || '',
      bodyText: email.bodyText || '',
      bodyHtml: email.bodyHtml || undefined,
    })
    const escapedBody = eml
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => (line.startsWith('From ') ? `>${line}` : line))
      .join('\n')
    blocks.push(`From ${sender} ${mboxDate}\n${escapedBody}\n`)
  }
  return blocks.join('\n')
}

interface ZipEntryRaw {
  name: string
  data: Buffer
}

/**
 * Giải nén nhanh Central Directory của tệp ZIP (dùng cho .olm của Outlook for Mac).
 */
export function extractZipEntries(zipBuffer: Buffer): ZipEntryRaw[] {
  const entries: ZipEntryRaw[] = []
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06])
  const eocdPos = zipBuffer.lastIndexOf(eocdSig)
  if (eocdPos < 0 || eocdPos + 22 > zipBuffer.length) return entries

  const totalEntries = zipBuffer.readUInt16LE(eocdPos + 10)
  const cdOffset = zipBuffer.readUInt32LE(eocdPos + 16)
  let pos = cdOffset

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > zipBuffer.length) break
    if (zipBuffer.readUInt32LE(pos) !== 0x02014b50) break

    const method = zipBuffer.readUInt16LE(pos + 10)
    const compSize = zipBuffer.readUInt32LE(pos + 20)
    const nameLen = zipBuffer.readUInt16LE(pos + 28)
    const extraLen = zipBuffer.readUInt16LE(pos + 30)
    const commentLen = zipBuffer.readUInt16LE(pos + 32)
    const localHeaderOffset = zipBuffer.readUInt32LE(pos + 42)
    const name = zipBuffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf-8')
    pos += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (localHeaderOffset + 30 > zipBuffer.length) continue
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue

    const lhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26)
    const lhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen
    const dataEnd = dataStart + compSize
    if (dataEnd > zipBuffer.length) continue

    const rawSlice = zipBuffer.subarray(dataStart, dataEnd)
    try {
      const data =
        method === 8 ? inflateRawSync(rawSlice) : method === 0 ? Buffer.from(rawSlice) : null
      if (data) entries.push({ name, data })
    } catch {
      // Bỏ qua entry lỗi nén
    }
  }
  return entries
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function extractXmlTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i')
  const match = xml.match(re)
  return match ? decodeXmlEntities(match[1].trim()) : ''
}

function parseOlmMessageXml(xml: string, index: number): ParsedEmail | null {
  if (!/<email\b/i.test(xml)) return null
  const subject = extractXmlTag(xml, 'OPFMessageCopySubject') || '(Không có tiêu đề)'
  const htmlBody = extractXmlTag(xml, 'OPFMessageCopyHTMLBody')
  const plainBody = extractXmlTag(xml, 'OPFMessageCopyBody')
  const sentStr =
    extractXmlTag(xml, 'OPFMessageCopySentTime') ||
    extractXmlTag(xml, 'OPFMessageCopyReceivedTime')
  const msgId = extractXmlTag(xml, 'OPFMessageCopyMessageID') || `<olm-${index}@local>`

  const parseEmailAddrs = (blockTag: string) => {
    const block = extractXmlTag(xml, blockTag)
    const list: Array<{ name: string; address: string }> = []
    const re = /<emailAddress\b([^>]*)\/?>/gi
    let m: RegExpExecArray | null
    while ((m = re.exec(block)) !== null) {
      const attrs = m[1]
      const addr = /OPFContactEmailAddressAddress="([^"]+)"/i.exec(attrs)?.[1] || ''
      const name = /OPFContactEmailAddressName="([^"]+)"/i.exec(attrs)?.[1] || addr
      if (addr) list.push({ name: decodeXmlEntities(name), address: decodeXmlEntities(addr) })
    }
    return list
  }

  const fromList = (() => {
    const primary = parseEmailAddrs('OPFMessageCopyFromAddresses')
    return primary.length > 0 ? primary : parseEmailAddrs('OPFMessageCopySenderAddress')
  })()
  const toList = parseEmailAddrs('OPFMessageCopyToAddresses')
  const ccList = parseEmailAddrs('OPFMessageCopyCCAddresses')
  const parsedDate = sentStr ? Date.parse(sentStr) : Date.now()
  const bodyText =
    plainBody ||
    htmlBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

  return {
    messageId: msgId,
    threadId: msgId,
    references: [],
    subject,
    from: fromList[0] || { name: 'Người gửi', address: 'unknown@olm.local' },
    to: toList,
    cc: ccList,
    bcc: [],
    date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
    bodyText,
    bodyHtml: htmlBody || undefined,
    snippet: bodyText.slice(0, 160),
    attachments: [],
    headers: {},
    flags: {
      unread: false,
      starred: false,
      draft: false,
      hasAttachments: /<OPFMessageCopyAttachmentList\b/i.test(xml),
    },
  }
}

/**
 * Đọc tệp .olm (Outlook for Mac Archive = ZIP chứa message_*.xml hoặc *.eml).
 */
export function parseOlmArchive(zipBuffer: Buffer): OlmImportResult {
  const entries = extractZipEntries(zipBuffer)
  const foldersSet = new Set<string>()
  const messages: ParsedEmail[] = []

  entries.forEach((entry, idx) => {
    const parts = entry.name.split('/').filter(Boolean)
    if (parts.length > 1) {
      foldersSet.add(parts.slice(0, -1).join('/'))
    }
    const lower = entry.name.toLowerCase()
    if (lower.endsWith('.eml')) {
      try {
        messages.push(parseEml(entry.data.toString('utf-8')))
      } catch {}
    } else if (lower.endsWith('.xml') && lower.includes('message')) {
      const parsed = parseOlmMessageXml(entry.data.toString('utf-8'), idx)
      if (parsed) messages.push(parsed)
    }
  })

  return {
    format: 'olm',
    folders: Array.from(foldersSet),
    messages,
  }
}

/**
 * Xuất & đọc mẫu thư chuẩn .emltpl (RFC 822 mở rộng với header X-VuaOffice-Template-Name).
 */
export function buildEmlTemplate(tpl: Partial<EmlTemplateData> & { name: string }): string {
  const base = buildEml({
    from: { name: 'VuaOffice Template', address: 'template@vuaoffice.local' },
    to: (tpl.to || []).map(toMailAddress),
    cc: (tpl.cc || []).map(toMailAddress),
    subject: tpl.subject || '',
    bodyHtml: tpl.bodyHtml || undefined,
    bodyText: tpl.bodyText || '',
  })
  return `X-VuaOffice-Template-Name: ${tpl.name.replace(/[\r\n]+/g, ' ').trim()}\r\n${base}`
}

export function parseEmlTemplate(raw: string): EmlTemplateData {
  const nameMatch = raw.match(/^X-VuaOffice-Template-Name:\s*(.+)$/im)
  const parsed = parseEml(raw)
  return {
    name: nameMatch?.[1]?.trim() || parsed.subject || 'Mẫu thư nhập',
    subject: parsed.subject || '',
    to: (parsed.to || []).map((a) => a.address).filter(Boolean),
    cc: (parsed.cc || []).map((a) => a.address).filter(Boolean),
    bodyHtml: parsed.bodyHtml || '',
    bodyText: parsed.bodyText || '',
  }
}
