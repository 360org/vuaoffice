import type { MailAppSettings, MailSignature } from '../../../shared/types'

const SIGNATURE_BLOCK_RE = /<div\b[^>]*data-vua-signature=["'](?:true|1)["'][^>]*>[\s\S]*?<\/div>\s*(?:<!--\s*\/vua-sig\s*-->)?/gi
const SIGNATURE_SENTINEL_RE = /<!--\s*vua-sig-start\s*-->[\s\S]*?<!--\s*vua-sig-end\s*-->/gi
const QUOTE_START_RE = /(?:<div\b[^>]*data-mail-quote=["']1["'][^>]*>|<blockquote\b[^>]*class=["'][^"']*gmail_quote[^"']*["'][^>]*>)/i

export function wrapSignatureHtml(sig: MailSignature): string {
  const safeId = (sig.id || '').replace(/"/g, '&quot;')
  return (
    `<!--vua-sig-start-->` +
    `<div data-vua-signature="true" data-sig-id="${safeId}" style="margin-top:14px;padding-top:10px;border-top:1px solid #e2e8f0;">` +
    `${sig.html}` +
    `</div>` +
    `<!--vua-sig-end-->`
  )
}

/**
 * Thay thế chữ ký cũ tại chỗ (hoặc gỡ bỏ khi `sig === null`) mà KHÔNG nhân đôi
 * và luôn đặt chữ ký phía trên phần nội dung trích dẫn (Reply/Forward quote).
 */
export function replaceOrInsertSignatureHtml(
  currentHtml: string,
  sig: MailSignature | null,
): string {
  const base = (currentHtml || '')
    .replace(SIGNATURE_SENTINEL_RE, '')
    .replace(SIGNATURE_BLOCK_RE, '')

  if (!sig) {
    return base.trim() || '<p><br/></p>'
  }

  const block = wrapSignatureHtml(sig)
  const quoteMatch = QUOTE_START_RE.exec(base)
  if (quoteMatch && quoteMatch.index >= 0) {
    const before = base.slice(0, quoteMatch.index)
    const after = base.slice(quoteMatch.index)
    return `${before}${block}<p><br/></p>${after}`
  }

  const trimmed = base.trim()
  if (!trimmed || trimmed === '<p></p>' || trimmed === '<p><br/></p>') {
    return `<p><br/></p><p><br/></p>${block}`
  }
  return `${trimmed}${block}`
}

/**
 * Chọn chữ ký mặc định theo tài khoản và ngữ cảnh (Thư mới vs Trả lời/Chuyển tiếp).
 */
export function resolveDefaultSignatureForAccount(
  signatures: MailSignature[],
  signatureDefaults: MailAppSettings['signatureDefaults'] | undefined,
  accountId: string,
  isReplyOrForward: boolean,
): MailSignature | null {
  if (!signatures || signatures.length === 0) return null
  const accMap = signatureDefaults?.[accountId]
  const preferredId = isReplyOrForward
    ? accMap?.replyForwardSignatureId
    : accMap?.newMailSignatureId

  if (preferredId === '') return null // Người dùng chọn tường minh "Không dùng chữ ký"
  if (preferredId) {
    const found = signatures.find((s) => s.id === preferredId)
    if (found) return found
  }

  // Fallback: chữ ký gắn riêng cho tài khoản này hoặc chữ ký đầu tiên (chỉ tự chèn cho thư mới)
  const scoped = signatures.find((s) => s.accountId === accountId)
  if (scoped) return scoped
  if (!isReplyOrForward) {
    return signatures[0] || null
  }
  return null
}

const ATTACHMENT_HINT_RE =
  /(?:(?:^|[\s,.;:!?(["'])(?:xin|em|anh|tôi|chúng\s*tôi|mình|nhờ|vui\s*lòng|bên\s*dưới|dưới\s*đây)\s+(?:có\s+|đã\s+|gửi\s+|xin\s+)?đính\s*kèm|đính\s*kèm\s+(?:file|tệp|tài\s*liệu|báo\s*giá|hợp\s*đồng|hóa\s*đơn|ảnh|bản\s*sao|bên\s*dưới|dưới\s*đây|trong\s*thư|theo\s*email)|gửi\s*kèm|kèm\s*theo\s+(?:file|tệp|báo\s*giá|hợp\s*đồng|tài\s*liệu|ảnh)|file\s*đính\s*kèm|see\s*attached|find\s*attached|please\s*find\s*attached|\bi(?:'ve|\s+have)?\s+attached\b|\battached\s+(?:file|document|invoice|pdf|report|is|are|herewith)\b|\battachment\s+(?:below|included|enclosed)\b|\benclosed\b)/i

/**
 * Phát hiện người dùng nhắc tới tệp đính kèm trong tiêu đề hoặc phần nội dung mới viết
 * (bỏ qua phần chữ ký và phần thư trích dẫn) nhưng chưa đính tệp nào.
 */
export function detectForgottenAttachment(
  subject: string,
  bodyHtml: string,
  attachmentCount: number,
): boolean {
  if (attachmentCount > 0) return false
  let freshHtml = (bodyHtml || '')
    .replace(SIGNATURE_SENTINEL_RE, '')
    .replace(SIGNATURE_BLOCK_RE, '')
  const quoteMatch = QUOTE_START_RE.exec(freshHtml)
  if (quoteMatch && quoteMatch.index >= 0) {
    freshHtml = freshHtml.slice(0, quoteMatch.index)
  }
  const plain = `${subject || ''} ${freshHtml.replace(/<[^>]+>/g, ' ')}`
  return ATTACHMENT_HINT_RE.test(plain)
}

export function buildHtmlTable(rows: number, cols: number): string {
  const safeRows = Math.max(1, Math.min(10, Math.floor(rows)))
  const safeCols = Math.max(1, Math.min(8, Math.floor(cols)))
  const headCells = Array.from(
    { length: safeCols },
    (_, c) =>
      `<th style="border:1px solid #cbd5e1;padding:6px 10px;text-align:left;background:#f8fafc;font-weight:600;">Cột ${c + 1}</th>`,
  ).join('')
  const bodyRows = Array.from({ length: Math.max(1, safeRows - 1) }, () => {
    const cells = Array.from(
      { length: safeCols },
      () => `<td style="border:1px solid #cbd5e1;padding:6px 10px;">&nbsp;</td>`,
    ).join('')
    return `<tr>${cells}</tr>`
  }).join('')
  return (
    `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:13px;">` +
    `<thead><tr>${headCells}</tr></thead>` +
    `<tbody>${bodyRows}</tbody>` +
    `</table><p><br/></p>`
  )
}

export function extractMentionsFromHtml(bodyHtml: string): string[] {
  if (!bodyHtml) return []
  const matches = bodyHtml.matchAll(/data-mention-email=["']([^"']+)["']/gi)
  const set = new Set<string>()
  for (const m of matches) {
    if (m[1]) set.add(m[1].trim().toLowerCase())
  }
  return Array.from(set)
}
