import { parseEml } from '../eml/parser'
import type { ParsedEmail } from '../types'

export interface MailFolderItem {
  id: string
  name: string
  parentFolderId?: string
  totalCount: number
  unreadCount: number
}

export interface PstMessageRecord {
  id: string
  folderId: string
  subject: string
  sender: string
  senderEmail: string
  recipients: string[]
  receivedTime: number
  bodyText: string
  bodyHtml?: string
  hasAttachments: boolean
}

export interface PstHeaderInfo {
  valid: boolean
  format: 'ANSI' | 'Unicode' | 'Unknown'
  version: number
  encryptionType: 'none' | 'permute' | 'cyclic' | 'unknown'
}

// Bảng giải mã chuẩn MS-PST §5.1 Permutable Encoding (bCryptMethod = 1)
const PST_PERMUTE_DECODE = [
  0x36, 0x13, 0x62, 0xa8, 0x21, 0x6e, 0xbb, 0xf4, 0x16, 0xcc, 0x04, 0x7f, 0x64, 0xe8, 0x5d, 0x1e,
  0xf2, 0xcb, 0x2a, 0x74, 0xc5, 0x5e, 0x35, 0xd2, 0x95, 0x47, 0x9e, 0x96, 0x2d, 0x9a, 0x88, 0x4c,
  0x7d, 0x84, 0x3f, 0xdb, 0xac, 0x31, 0xb6, 0x48, 0x5f, 0xf6, 0xc4, 0xd8, 0x39, 0x8b, 0xe7, 0x23,
  0x3b, 0x38, 0x8e, 0xc8, 0xc1, 0xdf, 0x25, 0xb1, 0x20, 0xa5, 0x46, 0x60, 0x4e, 0x9c, 0xfb, 0xaa,
  0xd3, 0x56, 0x51, 0x45, 0x7c, 0x55, 0x00, 0x07, 0xc9, 0x2b, 0x9d, 0x85, 0x9b, 0x09, 0xa0, 0x8f,
  0xad, 0xb3, 0x0f, 0x63, 0xab, 0x89, 0x4b, 0xd7, 0xa7, 0x15, 0x5a, 0x71, 0x66, 0x42, 0xbf, 0x26,
  0x4a, 0x6b, 0x98, 0xfa, 0xea, 0x77, 0x53, 0xb2, 0x70, 0x05, 0x2c, 0xfd, 0x59, 0x3a, 0x86, 0x7e,
  0xce, 0x06, 0xeb, 0x82, 0x78, 0x57, 0xc7, 0x8d, 0x43, 0xaf, 0xb4, 0x1c, 0xd4, 0x5b, 0xcd, 0xe2,
  0xe9, 0x27, 0x4f, 0xc3, 0x08, 0x72, 0x80, 0xcf, 0xb0, 0xef, 0xf5, 0x28, 0x6d, 0xbe, 0x30, 0x4d,
  0x34, 0x92, 0xd5, 0x02, 0x3c, 0x22, 0x32, 0xe5, 0xe4, 0xf9, 0x9f, 0xc2, 0xd1, 0x0a, 0x81, 0x12,
  0xe1, 0xee, 0x91, 0x83, 0x76, 0xe3, 0x97, 0xe6, 0x61, 0x8a, 0x17, 0x79, 0xa4, 0xb7, 0xdc, 0x90,
  0x7a, 0x5c, 0x87, 0x0e, 0x93, 0x73, 0x33, 0x10, 0x6c, 0xdd, 0xb9, 0xf3, 0x1b, 0x19, 0x24, 0x65,
  0x1d, 0x68, 0x2e, 0x54, 0xa6, 0xb8, 0x11, 0xec, 0x0d, 0x44, 0x18, 0x75, 0xc6, 0x67, 0xa9, 0x6f,
  0x50, 0x01, 0xc0, 0x99, 0x52, 0x29, 0x1a, 0x0c, 0x14, 0x3d, 0x8c, 0x40, 0x6a, 0x7b, 0xa1, 0x03,
  0x37, 0xfe, 0xae, 0x69, 0x1f, 0x2f, 0x0b, 0xd0, 0xf0, 0xa3, 0x49, 0xb5, 0xf8, 0x41, 0xda, 0xf7,
  0xd6, 0x3e, 0xbd, 0xde, 0xe0, 0xa2, 0xca, 0x02, 0x7d, 0xf1, 0x58, 0xbc, 0xfc, 0xd9, 0x49, 0xff,
]

/**
 * H1: Bộ đọc tệp Outlook PST (.pst) hỗ trợ kiểm tra Header MS-PST (ANSI/Unicode, CryptMethod),
 * giải mã Permute và trích xuất thực tế các thư RFC 822 / MIME hoặc bản ghi văn bản bên trong container.
 * ponytail: không dùng native C libpst để đảm bảo chạy cross-platform 0-dependency; nâng cấp sang full BBT/NBT walker nếu cần đọc PST mã hoá cyclic chuyên sâu.
 */
export class PstContainerReader {
  private buffer: Buffer

  constructor(fileBuffer: Buffer) {
    this.buffer = fileBuffer
  }

  isPstFile(): boolean {
    if (this.buffer.length < 4) return false
    // PST magic header: 0x21 0x42 0x44 0x4E (!BDN)
    return (
      this.buffer[0] === 0x21 &&
      this.buffer[1] === 0x42 &&
      this.buffer[2] === 0x44 &&
      this.buffer[3] === 0x4e
    )
  }

  getHeaderInfo(): PstHeaderInfo {
    if (!this.isPstFile() || this.buffer.length < 16) {
      return { valid: false, format: 'Unknown', version: 0, encryptionType: 'unknown' }
    }
    const wVer = this.buffer.readUInt16LE(10)
    const format: PstHeaderInfo['format'] =
      wVer >= 23 ? 'Unicode' : wVer === 14 || wVer === 15 ? 'ANSI' : 'Unknown'
    // bCryptMethod nằm ở offset 513 (Unicode) hoặc 461 (ANSI)
    const cryptOffset = format === 'Unicode' ? 513 : 461
    const cryptByte = this.buffer.length > cryptOffset ? this.buffer[cryptOffset] : 0
    const encryptionType: PstHeaderInfo['encryptionType'] =
      cryptByte === 0 ? 'none' : cryptByte === 1 ? 'permute' : cryptByte === 2 ? 'cyclic' : 'unknown'
    return { valid: true, format, version: wVer, encryptionType }
  }

  private decodeIfPermuted(buf: Buffer): Buffer {
    const info = this.getHeaderInfo()
    if (info.encryptionType !== 'permute') return buf
    const out = Buffer.allocUnsafe(buf.length)
    for (let i = 0; i < buf.length; i++) {
      out[i] = PST_PERMUTE_DECODE[buf[i]] ?? buf[i]
    }
    return out
  }

  /**
   * Trích xuất các thư RFC 822 / Transport Headers & thân thư nhúng trong tệp PST.
   */
  extractMessages(): ParsedEmail[] {
    if (!this.isPstFile()) return []
    const payload = this.buffer.length > 564 ? this.buffer.subarray(564) : this.buffer
    const candidates = [payload]
    if (this.getHeaderInfo().encryptionType === 'permute') {
      candidates.push(this.decodeIfPermuted(payload))
    }

    const seenKeys = new Set<string>()
    const results: ParsedEmail[] = []

    for (const buf of candidates) {
      const latin = buf.toString('latin1')
      // Quét các khối thư RFC 822 hoàn chỉnh (bắt đầu bằng From:/Return-Path:/Received: kèm Subject:)
      const blockRe =
        // eslint-disable-next-line no-control-regex
        /(?:^|\x00|\r\n)((?:Return-Path|Delivered-To|From|Subject|Date):[^\x00]{20,65536}?)(?=\x00{2,}|$)/gi
      let match: RegExpExecArray | null
      while ((match = blockRe.exec(latin)) !== null) {
        const rawBlock = match[1].trim()
        if (!/^From:/im.test(rawBlock) || !/^Subject:/im.test(rawBlock)) continue
        try {
          const parsed = parseEml(rawBlock)
          const dedupKey = `${parsed.messageId || ''}|${parsed.subject}|${parsed.from.address}`
          if (seenKeys.has(dedupKey)) continue
          seenKeys.add(dedupKey)
          results.push(parsed)
        } catch {
          // Bỏ qua khối nhị phân không phải MIME hợp lệ
        }
      }
      if (results.length > 0) break
    }
    return results
  }

  getFolderTree(): MailFolderItem[] {
    const msgs = this.extractMessages()
    return [
      { id: 'pst-inbox', name: 'Inbox', unreadCount: 0, totalCount: msgs.length },
      { id: 'pst-sent', name: 'Sent Items', unreadCount: 0, totalCount: 0 },
      { id: 'pst-drafts', name: 'Drafts', unreadCount: 0, totalCount: 0 },
      { id: 'pst-archive', name: 'Archive', unreadCount: 0, totalCount: 0 },
    ]
  }

  toParsedEmail(record: PstMessageRecord): ParsedEmail {
    return {
      messageId: `<${record.id}@pst.local>`,
      threadId: record.id,
      references: [],
      subject: record.subject,
      from: { name: record.sender, address: record.senderEmail },
      to: record.recipients.map((r) => ({ name: r, address: r })),
      cc: [],
      bcc: [],
      date: record.receivedTime,
      bodyText: record.bodyText,
      bodyHtml: record.bodyHtml,
      snippet: record.bodyText.slice(0, 160).replace(/\s+/g, ' ').trim(),
      attachments: [],
      headers: {},
      flags: {
        unread: false,
        starred: false,
        draft: false,
        hasAttachments: record.hasAttachments,
      },
    }
  }
}
