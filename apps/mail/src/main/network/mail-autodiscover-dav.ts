/**
 * Dịch vụ mạng & mật mã thuần Node stdlib cho Batch 2.4:
 * - B7: Xác thực chứng thư X.509 nhúng trong chữ ký S/MIME (.p7s / .p7m) bằng node:crypto.X509Certificate
 * - E3: Đồng bộ CalDAV 2 chiều (REPORT tải về + PUT đẩy lên)
 * - F3: Đồng bộ CardDAV 2 chiều + Tra cứu Danh bạ Tổ chức Odoo res.partner / LDAP
 * - H3: Autodiscover / Autoconfig máy chủ IMAP/SMTP (Known providers → DNS SRV → ISPDB → Heuristic)
 */

import * as crypto from 'node:crypto'
import * as dns from 'node:dns/promises'
import type {
  CalDavConfig,
  CalendarEvent,
  CardDavConfig,
  ContactInfo,
  OrgDirectoryConfig,
  SmimeVerifyResult,
} from '../../shared/types'
import {
  parseAutoconfigXml,
  type AutodiscoverServerResult,
} from '../../shared/mail-batch24-utils'
import {
  buildIcsMeetingPayload,
  parseVcard,
  serializeVcards,
} from '../../shared/mail-batch23-utils'
import { parseIcsEvents } from '../utils/mail-intelligence'

// ============================================================================
// B7 — Xác thực chữ ký số S/MIME (.p7s / .p7m) thuần Node.js crypto.X509Certificate
// ============================================================================

/**
 * Quét chuỗi DER PKCS#7/CMS (.p7s / .p7m) để trích xuất chứng thư X.509 nhúng.
 * ponytail: không dùng openssl CLI hay thư viện ASN.1 ngoài; quét khung SEQUENCE DER hợp lệ
 * rồi xác thực cấu trúc X.509 bằng `new crypto.X509Certificate(slice)`.
 * Nâng cấp: nếu cần giải mã nội dung mã hoá RSA/CMS bằng private key người dùng, nối `node-forge` hoặc OpenSSL PKCS#12 sau.
 */
export function extractEmbeddedX509FromDer(der: Buffer): crypto.X509Certificate | null {
  if (!der || der.length < 32) return null

  // Thử trực tiếp trường hợp bản thân buffer đã là 1 X.509 DER/PEM
  try {
    return new crypto.X509Certificate(der)
  } catch {
    // tiếp tục quét bên trong container PKCS#7
  }

  // Quét các thẻ SEQUENCE (0x30) có độ dài 2-byte (0x82 hi lo) nằm trong phạm vi buffer
  for (let i = 0; i < der.length - 6; i++) {
    if (der[i] === 0x30 && der[i + 1] === 0x82) {
      const bodyLen = (der[i + 2] << 8) | der[i + 3]
      const totalLen = 4 + bodyLen
      if (totalLen >= 180 && i + totalLen <= der.length) {
        const candidate = der.subarray(i, i + totalLen)
        try {
          return new crypto.X509Certificate(candidate)
        } catch {
          // Không phải X.509, quét tiếp
        }
      }
    }
  }
  return null
}

export function verifySmimeAttachmentNode(input: {
  contentBase64?: string
  filename?: string
  isSigned: boolean
  isEncrypted: boolean
}): SmimeVerifyResult {
  if (!input.isSigned && !input.isEncrypted) {
    return {
      ok: false,
      isSigned: false,
      isEncrypted: false,
      validSignatureFormat: false,
      error: 'Thư không chứa phần ký số hoặc mã hoá S/MIME.',
    }
  }

  if (!input.contentBase64) {
    return {
      ok: true,
      isSigned: input.isSigned,
      isEncrypted: input.isEncrypted,
      validSignatureFormat: false,
      error: 'Tệp chữ ký S/MIME chưa có nội dung nhị phân cục bộ để giải mã chứng thư.',
    }
  }

  try {
    const rawText = input.contentBase64.trim()
    const buf = rawText.includes('-----BEGIN')
      ? Buffer.from(rawText, 'utf8')
      : Buffer.from(rawText.replace(/\s+/g, ''), 'base64')

    const validDerSequence = buf.length > 8 && (buf[0] === 0x30 || rawText.includes('-----BEGIN'))
    const cert = extractEmbeddedX509FromDer(buf)
    if (cert) {
      const validToMs = Date.parse(cert.validTo)
      const expired = Number.isFinite(validToMs) ? validToMs < Date.now() : false
      return {
        ok: !expired,
        isSigned: input.isSigned,
        isEncrypted: input.isEncrypted,
        validSignatureFormat: true,
        signerSubject: cert.subject.replace(/\n/g, ', '),
        issuer: cert.issuer.replace(/\n/g, ', '),
        validFrom: cert.validFrom,
        validTo: cert.validTo,
        expired,
        fingerprint256: cert.fingerprint256,
      }
    }

    return {
      ok: validDerSequence,
      isSigned: input.isSigned,
      isEncrypted: input.isEncrypted,
      validSignatureFormat: validDerSequence,
      error: validDerSequence
        ? 'Cấu trúc CMS/PKCS#7 hợp lệ nhưng không nhúng chứng thư công khai X.509 (hoặc đã được mã hoá).'
        : 'Định dạng tệp S/MIME không hợp lệ.',
    }
  } catch (err) {
    return {
      ok: false,
      isSigned: input.isSigned,
      isEncrypted: input.isEncrypted,
      validSignatureFormat: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

// ============================================================================
// H3 — Autodiscover / Autoconfig IMAP & SMTP (Known → DNS SRV → ISPDB → Heuristic)
// ============================================================================

const KNOWN_MAIL_PROVIDERS: Record<string, Omit<AutodiscoverServerResult, 'found' | 'source'>> = {
  'gmail.com': {
    displayName: 'Google Gmail',
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
  'googlemail.com': {
    displayName: 'Google Gmail',
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
  'outlook.com': {
    displayName: 'Microsoft Outlook / Office 365',
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpSecurity: 'starttls',
  },
  'hotmail.com': {
    displayName: 'Microsoft Hotmail',
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpSecurity: 'starttls',
  },
  'icloud.com': {
    displayName: 'Apple iCloud Mail',
    imapHost: 'imap.mail.me.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.mail.me.com',
    smtpPort: 587,
    smtpSecurity: 'starttls',
  },
  'yahoo.com': {
    displayName: 'Yahoo Mail',
    imapHost: 'imap.mail.yahoo.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.mail.yahoo.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
  'zoho.com': {
    displayName: 'Zoho Mail',
    imapHost: 'imap.zoho.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.zoho.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
  'yandex.ru': {
    displayName: 'Yandex Mail',
    imapHost: 'imap.yandex.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.yandex.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
  'yandex.com': {
    displayName: 'Yandex Mail',
    imapHost: 'imap.yandex.com',
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: 'smtp.yandex.com',
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
  },
}

async function fetchTextWithTimeout(url: string, timeoutMs = 4500): Promise<string | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function autodiscoverMailServer(email: string): Promise<AutodiscoverServerResult> {
  const clean = (email || '').trim().toLowerCase()
  const domain = clean.includes('@') ? clean.split('@')[1].trim() : clean
  if (!domain || !domain.includes('.')) {
    return {
      found: false,
      source: 'heuristic',
      imapHost: '',
      imapPort: 993,
      incomingSecurity: 'ssl_tls',
      smtpHost: '',
      smtpPort: 465,
      smtpSecurity: 'ssl_tls',
      note: 'Địa chỉ email không hợp lệ để dò máy chủ.',
    }
  }

  // 1. Nhà cung cấp phổ biến đã biết
  if (KNOWN_MAIL_PROVIDERS[domain]) {
    return {
      found: true,
      source: 'known_provider',
      ...KNOWN_MAIL_PROVIDERS[domain],
    }
  }

  // 2. Tra cứu DNS SRV chuẩn RFC 6186 (_imaps._tcp / _submission._tcp)
  try {
    const [imapsSrv, subSrv, submissionsSrv] = await Promise.all([
      dns.resolveSrv(`_imaps._tcp.${domain}`).catch(() => []),
      dns.resolveSrv(`_submission._tcp.${domain}`).catch(() => []),
      dns.resolveSrv(`_submissions._tcp.${domain}`).catch(() => []),
    ])
    const bestImap = [...imapsSrv].sort((a, b) => a.priority - b.priority)[0]
    const bestSmtp =
      [...submissionsSrv].sort((a, b) => a.priority - b.priority)[0] ||
      [...subSrv].sort((a, b) => a.priority - b.priority)[0]

    if (bestImap?.name && bestImap.name !== '.') {
      const smtpHost = bestSmtp?.name && bestSmtp.name !== '.' ? bestSmtp.name : bestImap.name
      const smtpPort = bestSmtp?.port || 587
      return {
        found: true,
        source: 'dns_srv',
        displayName: domain,
        imapHost: bestImap.name,
        imapPort: bestImap.port || 993,
        incomingSecurity: (bestImap.port || 993) === 993 ? 'ssl_tls' : 'starttls',
        smtpHost,
        smtpPort,
        smtpSecurity: smtpPort === 465 ? 'ssl_tls' : 'starttls',
        note: 'Phát hiện tự động qua bản ghi DNS SRV (RFC 6186).',
      }
    }
  } catch {
    // tiếp tục thử Autoconfig XML
  }

  // 3. Thử Autoconfig XML trên domain & Mozilla ISPDB
  const autoconfigUrls: Array<{ url: string; source: 'domain_autoconfig' | 'ispdb' }> = [
    {
      url: `https://autoconfig.${domain}/mail/config-v1.1.xml?emailaddress=${encodeURIComponent(clean)}`,
      source: 'domain_autoconfig',
    },
    {
      url: `https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`,
      source: 'domain_autoconfig',
    },
    {
      url: `https://autoconfig.thunderbird.net/v1.1/${encodeURIComponent(domain)}`,
      source: 'ispdb',
    },
  ]

  for (const item of autoconfigUrls) {
    const xml = await fetchTextWithTimeout(item.url)
    if (!xml) continue
    const parsed = parseAutoconfigXml(xml, item.source)
    if (parsed) return parsed
  }

  // 4. Tra bản ghi MX để nhận diện Google Workspace / Microsoft 365 / Zoho / mail.<domain>
  try {
    const mxList = await dns.resolveMx(domain).catch(() => [])
    const topMx = [...mxList].sort((a, b) => a.priority - b.priority)[0]?.exchange?.toLowerCase() || ''
    if (topMx.includes('google.com') || topMx.includes('googlemail.com')) {
      return {
        found: true,
        source: 'known_provider',
        ...KNOWN_MAIL_PROVIDERS['gmail.com'],
        displayName: `Google Workspace (${domain})`,
        note: `Nhận diện qua bản ghi MX (${topMx}).`,
      }
    }
    if (topMx.includes('protection.outlook.com') || topMx.includes('mail.outlook.com')) {
      return {
        found: true,
        source: 'known_provider',
        ...KNOWN_MAIL_PROVIDERS['outlook.com'],
        displayName: `Microsoft 365 (${domain})`,
        note: `Nhận diện qua bản ghi MX (${topMx}).`,
      }
    }
    if (topMx.includes('zoho.com') || topMx.includes('zoho.eu')) {
      return {
        found: true,
        source: 'known_provider',
        ...KNOWN_MAIL_PROVIDERS['zoho.com'],
        displayName: `Zoho Mail (${domain})`,
        note: `Nhận diện qua bản ghi MX (${topMx}).`,
      }
    }
  } catch {
    // fallback heuristic
  }

  // 5. Heuristic chuẩn doanh nghiệp
  return {
    found: true,
    source: 'heuristic',
    displayName: domain,
    imapHost: `mail.${domain}`,
    imapPort: 993,
    incomingSecurity: 'ssl_tls',
    smtpHost: `mail.${domain}`,
    smtpPort: 465,
    smtpSecurity: 'ssl_tls',
    note: 'Gợi ý mặc định theo tên miền — hãy bấm Kiểm tra kết nối để xác nhận.',
  }
}

// ============================================================================
// E3 — Đồng bộ CalDAV 2 chiều (REPORT tải về + PUT ghi ngược)
// ============================================================================

function buildBasicAuthHeader(username: string, password?: string): string {
  return `Basic ${Buffer.from(`${username}:${password || ''}`, 'utf8').toString('base64')}`
}

export async function syncCalDavTwoWay(
  config: CalDavConfig,
  localEvents: CalendarEvent[],
): Promise<{
  pulledEvents: Array<Partial<CalendarEvent> & { title: string; startIso: string; endIso: string }>
  pushedCount: number
  error?: string
}> {
  const baseUrl = config.url.replace(/\/+$/, '')
  const auth = buildBasicAuthHeader(config.username, config.password)
  const pulledEvents: Array<Partial<CalendarEvent> & { title: string; startIso: string; endIso: string }> = []
  let pushedCount = 0

  try {
    // 1. REPORT calendar-query lấy toàn bộ VEVENT từ máy chủ CalDAV
    const reportXml = `<?xml version="1.0" encoding="utf-8" ?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop><D:getetag/><C:calendar-data/></D:prop>
  <C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"/></C:comp-filter></C:filter>
</C:calendar-query>`

    const res = await fetch(`${baseUrl}/`, {
      method: 'REPORT',
      headers: {
        Authorization: auth,
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: reportXml,
    })

    if (!res.ok) {
      return { pulledEvents: [], pushedCount: 0, error: `CalDAV REPORT thất bại (HTTP ${res.status})` }
    }

    const xml = await res.text()
    const calDataMatches = Array.from(
      xml.matchAll(/<(?:[a-z0-9]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[a-z0-9]+:)?calendar-data>/gi),
    )
    const remoteUids = new Set<string>()
    for (const m of calDataMatches) {
      const rawIcs = m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .trim()
      const parsed = parseIcsEvents(rawIcs, { calendarName: config.name })
      for (const ev of parsed) {
        if (ev.uid) remoteUids.add(ev.uid)
        pulledEvents.push(ev)
      }
    }

    // 2. PUT ghi ngược những sự kiện local chưa có trên CalDAV (chỉ sự kiện không thuộc feed ngoài)
    for (const ev of localEvents) {
      if (ev.feedId || ev.meetingStatus === 'cancelled') continue
      const uid = ev.uid || `${ev.id}@vuaoffice.local`
      if (remoteUids.has(uid)) continue
      const icsBody = buildIcsMeetingPayload({ ...ev, uid }, 'REQUEST')
      const putRes = await fetch(`${baseUrl}/${encodeURIComponent(uid)}.ics`, {
        method: 'PUT',
        headers: {
          Authorization: auth,
          'Content-Type': 'text/calendar; charset=utf-8',
        },
        body: icsBody,
      })
      if (putRes.ok) pushedCount += 1
    }

    return { pulledEvents, pushedCount }
  } catch (err) {
    return {
      pulledEvents,
      pushedCount,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

// ============================================================================
// F3 — Đồng bộ CardDAV 2 chiều & Tra cứu Danh bạ Tổ chức (Odoo res.partner / LDAP)
// ============================================================================

export async function syncCardDavTwoWay(
  config: CardDavConfig,
  localContacts: ContactInfo[],
): Promise<{
  pulledContacts: Array<Partial<ContactInfo> & { name: string; email: string }>
  pushedCount: number
  error?: string
}> {
  const baseUrl = config.url.replace(/\/+$/, '')
  const auth = buildBasicAuthHeader(config.username, config.password)
  const pulledContacts: Array<Partial<ContactInfo> & { name: string; email: string }> = []
  let pushedCount = 0

  try {
    const reportXml = `<?xml version="1.0" encoding="utf-8" ?>
<C:addressbook-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:carddav">
  <D:prop><D:getetag/><C:address-data/></D:prop>
</C:addressbook-query>`

    const res = await fetch(`${baseUrl}/`, {
      method: 'REPORT',
      headers: {
        Authorization: auth,
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: reportXml,
    })

    if (!res.ok) {
      return { pulledContacts: [], pushedCount: 0, error: `CardDAV REPORT thất bại (HTTP ${res.status})` }
    }

    const xml = await res.text()
    const cardMatches = Array.from(
      xml.matchAll(/<(?:[a-z0-9]+:)?address-data[^>]*>([\s\S]*?)<\/(?:[a-z0-9]+:)?address-data>/gi),
    )
    const remoteEmails = new Set<string>()
    for (const m of cardMatches) {
      const rawVcf = m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .trim()
      const parsed = parseVcard(rawVcf)
      for (const c of parsed) {
        if (!c.email) continue
        remoteEmails.add(c.email.toLowerCase())
        pulledContacts.push({ ...c, name: c.name || c.email, email: c.email })
      }
    }

    // Ghi ngược các liên hệ thủ công chưa có trên CardDAV
    for (const c of localContacts) {
      if (!c.email || remoteEmails.has(c.email.toLowerCase())) continue
      const vcf = serializeVcards([c])
      const putRes = await fetch(`${baseUrl}/${encodeURIComponent(c.id)}.vcf`, {
        method: 'PUT',
        headers: {
          Authorization: auth,
          'Content-Type': 'text/vcard; charset=utf-8',
        },
        body: vcf,
      })
      if (putRes.ok) pushedCount += 1
    }

    return { pulledContacts, pushedCount }
  } catch (err) {
    return {
      pulledContacts,
      pushedCount,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

export async function searchOdooOrgDirectory(
  config: OrgDirectoryConfig,
  query: string,
): Promise<{ ok: boolean; contacts: ContactInfo[]; source: string; error?: string }> {
  const q = query.trim()
  if (!config.enabled || !config.baseUrl) {
    return { ok: false, contacts: [], source: config.type, error: 'Chưa cấu hình máy chủ Danh bạ Tổ chức.' }
  }

  if (config.type === 'odoo_vuahethong') {
    try {
      const base = config.baseUrl.replace(/\/+$/, '')
      const rpcUrl = `${base}/jsonrpc`
      // 1. Xác thực lấy uid qua JSON-RPC common.authenticate
      const authRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'call',
          id: 1,
          params: {
            service: 'common',
            method: 'authenticate',
            args: [config.database || '', config.username || '', config.apiKeyOrPassword || '', {}],
          },
        }),
      })
      const authJson = (await authRes.json()) as { result?: number | false; error?: { message?: string } }
      const uid = authJson.result
      if (!uid) {
        return {
          ok: false,
          contacts: [],
          source: 'odoo_vuahethong',
          error: authJson.error?.message || 'Đăng nhập Odoo JSON-RPC thất bại (sai DB / tài khoản / API key).',
        }
      }

      // 2. Truy vấn res.partner có email khớp từ khoá
      const domain: unknown[] = [
        ['email', '!=', false],
        ...(q
          ? ['|', '|', ['name', 'ilike', q], ['email', 'ilike', q], ['commercial_company_name', 'ilike', q]]
          : []),
      ]
      const searchRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'call',
          id: 2,
          params: {
            service: 'object',
            method: 'execute_kw',
            args: [
              config.database || '',
              uid,
              config.apiKeyOrPassword || '',
              'res.partner',
              'search_read',
              [domain],
              {
                fields: ['id', 'name', 'email', 'phone', 'function', 'commercial_company_name'],
                limit: 30,
              },
            ],
          },
        }),
      })
      const searchJson = (await searchRes.json()) as {
        result?: Array<{
          id: number
          name?: string
          email?: string
          phone?: string | false
          function?: string | false
          commercial_company_name?: string | false
        }>
      }
      const rows = searchJson.result || []
      const contacts: ContactInfo[] = rows
        .filter((r) => Boolean(r.email))
        .map((r) => ({
          id: `odoo_partner_${r.id}`,
          name: r.name || String(r.email),
          email: String(r.email).trim().toLowerCase(),
          phone: typeof r.phone === 'string' ? r.phone : undefined,
          jobTitle: typeof r.function === 'string' ? r.function : undefined,
          company: typeof r.commercial_company_name === 'string' ? r.commercial_company_name : undefined,
          source: 'manual',
        }))
      return { ok: true, contacts, source: 'odoo_vuahethong' }
    } catch (err) {
      return {
        ok: false,
        contacts: [],
        source: 'odoo_vuahethong',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  // Fallback cho cổng HTTP/LDAP gateway JSON endpoint
  try {
    const url = `${config.baseUrl.replace(/\/+$/, '')}?q=${encodeURIComponent(q)}`
    const headers: Record<string, string> = {}
    if (config.username) {
      headers.Authorization = buildBasicAuthHeader(config.username, config.apiKeyOrPassword)
    }
    const res = await fetch(url, { headers })
    if (!res.ok) {
      return { ok: false, contacts: [], source: 'ldap', error: `Tra cứu thư mục thất bại (HTTP ${res.status})` }
    }
    const data = (await res.json()) as Array<{ name?: string; email?: string; phone?: string; department?: string }>
    const contacts: ContactInfo[] = (Array.isArray(data) ? data : [])
      .filter((r) => Boolean(r.email))
      .map((r, i) => ({
        id: `org_ldap_${i}_${r.email}`,
        name: r.name || String(r.email),
        email: String(r.email).trim().toLowerCase(),
        phone: r.phone,
        department: r.department,
        source: 'manual',
      }))
    return { ok: true, contacts, source: 'ldap' }
  } catch (err) {
    return {
      ok: false,
      contacts: [],
      source: 'ldap',
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
