import type { MailAddress } from '../types'

const SIMPLE_SMTP_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i

const IMCEAEX_PREFIX_REGEX = /^imcea(?:ex|x400|x500)-/i
const EXCHANGE_SCHEME_REGEX = /^(?:ex|x500|x400|legacyexchangedn)\s*:/i
const LEGACY_DN_REGEX = /\/o=[^/]+\/(?:ou=[^/]+\/)*cn=/i

export interface UnresolvedExchangeRecipient {
  raw: string
  displayName: string
  legacyDn: string
  reason: 'exchange_legacy_dn' | 'imceaex' | 'invalid_format'
}

export interface SanitizedAddressResult {
  status: 'valid' | 'unresolved_exchange' | 'invalid'
  address?: MailAddress
  formatted?: string
  changed: boolean
  wasExchange: boolean
  unresolved?: UnresolvedExchangeRecipient
}

export interface SanitizedAddressListResult {
  addresses: MailAddress[]
  formattedList: string[]
  bareEmails: string[]
  cleanedCount: number
  resolvedExchangeCount: number
  dedupedCount: number
  unresolvedExchange: UnresolvedExchangeRecipient[]
  changed: boolean
}

export interface SmtpResolutionSources {
  contacts?: ReadonlyArray<{ name?: string; email?: string }>
  knownAddresses?: ReadonlyArray<string | MailAddress>
  explicitMap?: Record<string, string>
  bodyTexts?: ReadonlyArray<string>
  /** Optional fallback domain used ONLY when explicitly requested in batch migration. */
  fallbackDomain?: string
}

export interface SmtpResolver {
  resolve(input: { raw: string; displayName?: string; legacyDn?: string }): MailAddress | null
}

function stripOuterQuotes(value: string): string {
  let s = value.trim()
  let prev = ''
  while (s !== prev) {
    prev = s
    s = s
      .replace(/^["'`‘’“”]+/, '')
      .replace(/["'`‘’“”]+$/, '')
      .trim()
  }
  return s
}

function normalizeLookupKey(value: string): string {
  return stripOuterQuotes(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9@._-]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function normalizeCompactKey(value: string): string {
  return normalizeLookupKey(value).replace(/[^a-z0-9]/g, '')
}

export function isValidSmtpAddress(raw: string): boolean {
  const cleaned = stripOuterQuotes(raw).trim()
  if (!cleaned || cleaned.length > 254) return false
  if (IMCEAEX_PREFIX_REGEX.test(cleaned)) return false
  if (EXCHANGE_SCHEME_REGEX.test(cleaned)) return false
  if (LEGACY_DN_REGEX.test(cleaned)) return false
  return SIMPLE_SMTP_REGEX.test(cleaned)
}

export function isExchangeLegacyAddress(raw: string): boolean {
  const trimmed = stripOuterQuotes(raw).trim()
  if (!trimmed) return false
  if (EXCHANGE_SCHEME_REGEX.test(trimmed)) return true
  if (IMCEAEX_PREFIX_REGEX.test(trimmed)) return true
  if (LEGACY_DN_REGEX.test(trimmed)) return true
  return false
}

export function decodeImceaexToLegacyDn(
  raw: string,
): { legacyDn: string; domain?: string } | null {
  const cleaned = stripOuterQuotes(raw).trim()
  if (!IMCEAEX_PREFIX_REGEX.test(cleaned)) return null
  const atIdx = cleaned.lastIndexOf('@')
  const localPart = atIdx > 0 ? cleaned.slice(0, atIdx) : cleaned
  const domain = atIdx > 0 ? cleaned.slice(atIdx + 1).trim().toLowerCase() : undefined
  const body = localPart.replace(IMCEAEX_PREFIX_REGEX, '')
  const decoded = body
    .replace(/_/g, '/')
    .replace(/\+([0-9a-fA-F]{2})/g, (_m, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    )
  return { legacyDn: decoded, domain }
}

export function extractCnTokensFromLegacyDn(legacyDn: string): {
  cnLast?: string
  cnAlias?: string
  embeddedEmail?: string
} {
  const normalized = legacyDn.replace(/^ex:/i, '').replace(/^x500:/i, '').trim()
  const cnMatches = [...normalized.matchAll(/\/cn=([^/]+)/gi)]
  if (cnMatches.length === 0) return {}
  const cnLast = cnMatches[cnMatches.length - 1][1]?.trim()
  if (!cnLast) return {}

  // Check if cnLast itself contains an SMTP address (e.g. cn=abc123-user@company.com or cn=user@company.com)
  const emailInCn = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/i.exec(cnLast)
  if (emailInCn && isValidSmtpAddress(emailInCn[0])) {
    return { cnLast, embeddedEmail: emailInCn[0].toLowerCase() }
  }

  // Exchange Online format: 32-char hex GUID + '-' + alias/display name
  const guidPrefix = /^[0-9a-f]{24,36}[-_](.+)$/i.exec(cnLast)
  const cnAlias = (guidPrefix ? guidPrefix[1] : cnLast).trim()
  return { cnLast, cnAlias }
}

/**
 * Split a raw RFC 5322 / Outlook address list on `,` or `;` while preserving
 * delimiters inside `"..."`, `'...'`, and `<...>`.
 */
export function splitAddressHeader(raw: string): string[] {
  if (!raw) return []
  const items: string[] = []
  let current = ''
  let inDouble = false
  let inSingle = false
  let angleDepth = 0

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    const prev = i > 0 ? raw[i - 1] : ''

    if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble
      current += ch
      continue
    }
    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle
      current += ch
      continue
    }
    if (!inDouble && !inSingle) {
      if (ch === '<') {
        angleDepth++
        current += ch
        continue
      }
      if (ch === '>' && angleDepth > 0) {
        angleDepth--
        current += ch
        continue
      }
      if ((ch === ',' || ch === ';' || ch === '\n' || ch === '\r') && angleDepth === 0) {
        const token = current.trim()
        if (token) items.push(token)
        current = ''
        continue
      }
    }
    current += ch
  }

  const tail = current.trim()
  if (tail) items.push(tail)
  return items
}

/**
 * Extract display-name + SMTP email pairs from quoted email bodies (Outlook/Exchange
 * reply headers like `From: Hue Nguyen <huentn@pvtrans.com>` or `[mailto:huentn@pvtrans.com]`).
 */
export function extractSmtpCandidatesFromText(text: string): MailAddress[] {
  if (!text) return []
  // Strip basic HTML tags while keeping `<email@domain>` intact
  const cleanedText = text
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<a\b[^>]*href=["']mailto:([^"'?\s>]+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 <$1>')
    .replace(/<(?!\/?[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}>)[^>]+>/gi, ' ')

  const found = new Map<string, MailAddress>()
  const addCandidate = (nameRaw: string, emailRaw: string): void => {
    const email = stripOuterQuotes(emailRaw).replace(/^mailto:/i, '').trim().toLowerCase()
    if (!isValidSmtpAddress(email)) return
    const name = stripOuterQuotes(nameRaw)
      .replace(/^(?:from|to|cc|bcc|sent by|từ|đến|gửi từ|người gửi|người nhận)\s*:\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    const effectiveName = name.toLowerCase() === email ? '' : name
    const existing = found.get(email)
    if (!existing || (effectiveName.length > (existing.name || '').length && effectiveName.length <= 90)) {
      found.set(email, { name: effectiveName, address: email })
    }
  }

  // Pattern 1: Display Name <user@domain.com> or Display Name [mailto:user@domain.com]
  const namedRegex =
    /([^\r\n<>;,[\]:]{1,80}?)\s*(?:<\s*(?:mailto:)?([a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,})\s*>|\[\s*mailto:([a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,})\s*\])/gi
  for (const match of cleanedText.matchAll(namedRegex)) {
    addCandidate(match[1] || '', match[2] || match[3] || '')
  }

  // Pattern 2: Bare SMTP addresses anywhere in quoted headers
  const bareRegex = /\b([a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,})\b/gi
  for (const match of cleanedText.matchAll(bareRegex)) {
    addCandidate('', match[1] || '')
  }

  return Array.from(found.values())
}

export function buildSmtpResolver(sources: SmtpResolutionSources = {}): SmtpResolver {
  const byLegacyDn = new Map<string, MailAddress>()
  const byDisplayName = new Map<string, MailAddress>()
  const byCompactName = new Map<string, MailAddress>()
  const byLocalPart = new Map<string, MailAddress | 'AMBIGUOUS'>()

  const register = (address: string, name = '', legacyKey?: string): void => {
    const cleanAddr = stripOuterQuotes(address).replace(/^smtp:/i, '').trim().toLowerCase()
    if (!isValidSmtpAddress(cleanAddr)) return
    const cleanName = stripOuterQuotes(name).trim()
    const entry: MailAddress = {
      name: cleanName.toLowerCase() === cleanAddr ? '' : cleanName,
      address: cleanAddr,
    }

    if (legacyKey) {
      byLegacyDn.set(legacyKey.trim().toLowerCase(), entry)
    }

    if (entry.name) {
      const nameKey = normalizeLookupKey(entry.name)
      if (nameKey && !byDisplayName.has(nameKey)) {
        byDisplayName.set(nameKey, entry)
      }
      const compactKey = normalizeCompactKey(entry.name)
      if (compactKey.length >= 3 && !byCompactName.has(compactKey)) {
        byCompactName.set(compactKey, entry)
      }
    }

    const localPart = cleanAddr.split('@')[0]
    if (localPart) {
      const existing = byLocalPart.get(localPart)
      if (!existing) {
        byLocalPart.set(localPart, entry)
      } else if (existing !== 'AMBIGUOUS' && existing.address !== cleanAddr) {
        // Only mark ambiguous when two different SMTP addresses share the same local part
        byLocalPart.set(localPart, 'AMBIGUOUS')
      }
    }
  }

  // Priority 1: Explicit LegacyExchangeDN / displayName -> SMTP mappings
  if (sources.explicitMap) {
    for (const [key, smtp] of Object.entries(sources.explicitMap)) {
      const cleanSmtp = stripOuterQuotes(smtp).trim().toLowerCase()
      if (!isValidSmtpAddress(cleanSmtp)) continue
      register(cleanSmtp, '', key)
      const normKey = normalizeLookupKey(key)
      if (normKey) byDisplayName.set(normKey, { name: '', address: cleanSmtp })
    }
  }

  // Priority 2: Contacts directory
  for (const c of sources.contacts || []) {
    if (c.email) register(c.email, c.name || '')
  }

  // Priority 3: Known addresses from mailbox / thread
  for (const item of sources.knownAddresses || []) {
    if (typeof item === 'string') {
      const parsed = sanitizeSingleAddress(item)
      if (parsed.status === 'valid' && parsed.address) {
        register(parsed.address.address, parsed.address.name)
      }
    } else if (item && item.address) {
      register(item.address, item.name)
    }
  }

  // Priority 4: Quoted body text / HTML headers
  for (const text of sources.bodyTexts || []) {
    for (const candidate of extractSmtpCandidatesFromText(text)) {
      register(candidate.address, candidate.name)
    }
  }

  const fallbackDomain = sources.fallbackDomain
    ? stripOuterQuotes(sources.fallbackDomain).replace(/^@/, '').trim().toLowerCase()
    : ''

  return {
    resolve({ raw, displayName, legacyDn }) {
      const candidates = [legacyDn, raw].filter((v): v is string => Boolean(v && v.trim()))
      for (const candidate of candidates) {
        const direct = byLegacyDn.get(candidate.trim().toLowerCase())
        if (direct) return direct
      }

      // Try IMCEAEX decoding first
      const imceaex = decodeImceaexToLegacyDn(legacyDn || raw)
      const effectiveDn = imceaex?.legacyDn || legacyDn || raw
      if (imceaex?.legacyDn) {
        const byDecoded = byLegacyDn.get(imceaex.legacyDn.toLowerCase())
        if (byDecoded) return byDecoded
      }

      const cnInfo = extractCnTokensFromLegacyDn(effectiveDn)
      if (cnInfo.embeddedEmail) {
        return {
          name: stripOuterQuotes(displayName || ''),
          address: cnInfo.embeddedEmail,
        }
      }

      // Match display name in Contacts / quoted headers / known addresses
      if (displayName) {
        const cleanDisplay = stripOuterQuotes(displayName)
        if (isValidSmtpAddress(cleanDisplay)) {
          return { name: '', address: cleanDisplay.toLowerCase() }
        }
        const nameKey = normalizeLookupKey(cleanDisplay)
        if (nameKey && byDisplayName.has(nameKey)) {
          const hit = byDisplayName.get(nameKey)!
          return { name: hit.name || cleanDisplay, address: hit.address }
        }
        const compactKey = normalizeCompactKey(cleanDisplay)
        if (compactKey && byCompactName.has(compactKey)) {
          const hit = byCompactName.get(compactKey)!
          return { name: hit.name || cleanDisplay, address: hit.address }
        }
      }

      // Match CN alias against unique local-part or display name
      const aliasTokens = [cnInfo.cnAlias, cnInfo.cnLast].filter((v): v is string => Boolean(v))
      for (const token of aliasTokens) {
        const lower = token.toLowerCase()
        const localHit = byLocalPart.get(lower)
        if (localHit && localHit !== 'AMBIGUOUS') {
          return {
            name: stripOuterQuotes(displayName || '') || localHit.name,
            address: localHit.address,
          }
        }
        const nameHit = byDisplayName.get(normalizeLookupKey(token))
        if (nameHit) {
          return {
            name: stripOuterQuotes(displayName || '') || nameHit.name,
            address: nameHit.address,
          }
        }
        const compactHit = byCompactName.get(normalizeCompactKey(token))
        if (compactHit) {
          return {
            name: stripOuterQuotes(displayName || '') || compactHit.name,
            address: compactHit.address,
          }
        }
      }

      // Optional migration-only fallback domain when IMCEAEX carries a valid org domain or user configured one
      const domainCandidate = imceaex?.domain || fallbackDomain
      if (domainCandidate && cnInfo.cnAlias) {
        const safeLocal = cnInfo.cnAlias
          .replace(/\s+/g, '.')
          .replace(/[^a-z0-9._-]/gi, '')
          .toLowerCase()
        const guess = `${safeLocal}@${domainCandidate}`
        if (safeLocal.length >= 2 && isValidSmtpAddress(guess) && !/^[0-9a-f]{24,}$/i.test(safeLocal)) {
          // Only synthesize when IMCEAEX explicitly gave us the org domain OR caller provided fallbackDomain
          return {
            name: stripOuterQuotes(displayName || ''),
            address: guess,
          }
        }
      }

      return null
    },
  }
}

export function formatRfc5322Address(addr: MailAddress): string {
  const email = addr.address.trim().toLowerCase()
  const rawName = stripOuterQuotes(addr.name || '').replace(/[\r\n]+/g, ' ').trim()
  if (!rawName || rawName.toLowerCase() === email) {
    return email
  }
  const needsQuotes = /[",;<>()@\\:]/.test(rawName)
  const safeName = needsQuotes ? `"${rawName.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : rawName
  return `${safeName} <${email}>`
}

export function sanitizeSingleAddress(
  rawInput: string,
  resolver?: SmtpResolver,
): SanitizedAddressResult {
  const original = String(rawInput || '').trim()
  if (!original) {
    return { status: 'invalid', changed: false, wasExchange: false }
  }

  // Strip Outlook mailto bracket wrappers like [mailto:user@dom.com] or <SMTP:user@dom.com>
  const working = original.replace(/\[\s*mailto:([^\]]+)\]/gi, '<$1>').trim()

  // Parse "Display Name <inner>" or bare token
  let rawName = ''
  let rawAddr: string
  const angleMatch = /^(.*?)<\s*([^<>]+?)\s*>\s*$/.exec(working)
  if (angleMatch) {
    rawName = angleMatch[1].trim()
    rawAddr = angleMatch[2].trim()
  } else {
    rawAddr = working
  }

  const cleanedName = stripOuterQuotes(rawName)
  const cleanedAddr = stripOuterQuotes(rawAddr)
    .replace(/^mailto:/i, '')
    .replace(/^smtp:/i, '')
    .trim()

  // Case A: Exchange legacy address (EX:, X500:, /o=.../cn=..., IMCEAEX-...)
  if (isExchangeLegacyAddress(cleanedAddr) || isExchangeLegacyAddress(original)) {
    const legacyDn = isExchangeLegacyAddress(cleanedAddr) ? cleanedAddr : original
    // First check if cleanedName itself is already a valid SMTP address (happens in Outlook `'user@dom' <EX:/o=...>`)
    if (cleanedName && isValidSmtpAddress(cleanedName)) {
      const addr: MailAddress = { name: '', address: cleanedName.toLowerCase() }
      return {
        status: 'valid',
        address: addr,
        formatted: formatRfc5322Address(addr),
        changed: true,
        wasExchange: true,
      }
    }

    const resolved = resolver?.resolve({
      raw: original,
      displayName: cleanedName,
      legacyDn,
    })
    if (resolved && isValidSmtpAddress(resolved.address)) {
      const finalName =
        cleanedName && cleanedName.toLowerCase() !== resolved.address.toLowerCase()
          ? cleanedName
          : resolved.name || ''
      const addr: MailAddress = { name: finalName, address: resolved.address.toLowerCase() }
      return {
        status: 'valid',
        address: addr,
        formatted: formatRfc5322Address(addr),
        changed: true,
        wasExchange: true,
      }
    }

    return {
      status: 'unresolved_exchange',
      changed: false,
      wasExchange: true,
      unresolved: {
        raw: original,
        displayName: cleanedName,
        legacyDn,
        reason: IMCEAEX_PREFIX_REGEX.test(legacyDn) ? 'imceaex' : 'exchange_legacy_dn',
      },
    }
  }

  // Case B: Standard SMTP address (possibly wrapped in single/double quotes like `'huentn@pvtrans.com' <huentn@pvtrans.com>`)
  if (isValidSmtpAddress(cleanedAddr)) {
    const email = cleanedAddr.toLowerCase()
    const effectiveName = cleanedName && cleanedName.toLowerCase() !== email ? cleanedName : ''
    const addr: MailAddress = { name: effectiveName, address: email }
    const formatted = formatRfc5322Address(addr)
    return {
      status: 'valid',
      address: addr,
      formatted,
      changed: formatted !== original,
      wasExchange: false,
    }
  }

  // Case C: Malformed token where an SMTP address is embedded inside noisy Exchange text
  const embedded = /([a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,})/i.exec(original)
  if (embedded && isValidSmtpAddress(embedded[1])) {
    const email = embedded[1].toLowerCase()
    const leftoverName = stripOuterQuotes(
      original.replace(embedded[0], '').replace(/[<>()[\]]/g, ' ').replace(/\s+/g, ' '),
    )
    const effectiveName =
      leftoverName && leftoverName.toLowerCase() !== email && !isExchangeLegacyAddress(leftoverName)
        ? leftoverName
        : ''
    const addr: MailAddress = { name: effectiveName, address: email }
    return {
      status: 'valid',
      address: addr,
      formatted: formatRfc5322Address(addr),
      changed: true,
      wasExchange: false,
    }
  }

  // Case D: Display-name-only token (e.g. Outlook cached nickname without SMTP) — try resolver
  if (resolver) {
    const byName = resolver.resolve({ raw: original, displayName: cleanedName || cleanedAddr })
    if (byName && isValidSmtpAddress(byName.address)) {
      const addr: MailAddress = {
        name: byName.name || cleanedName || cleanedAddr,
        address: byName.address.toLowerCase(),
      }
      return {
        status: 'valid',
        address: addr,
        formatted: formatRfc5322Address(addr),
        changed: true,
        wasExchange: true,
      }
    }
  }

  return {
    status: 'invalid',
    changed: false,
    wasExchange: false,
    unresolved: {
      raw: original,
      displayName: cleanedName || cleanedAddr,
      legacyDn: original,
      reason: 'invalid_format',
    },
  }
}

export function sanitizeAddressList(
  input: string | ReadonlyArray<string | MailAddress> | undefined,
  resolver?: SmtpResolver,
): SanitizedAddressListResult {
  const rawTokens: string[] = []
  if (typeof input === 'string') {
    rawTokens.push(...splitAddressHeader(input))
  } else if (Array.isArray(input)) {
    for (const entry of input) {
      if (!entry) continue
      if (typeof entry === 'string') {
        rawTokens.push(...splitAddressHeader(entry))
      } else if (typeof entry === 'object' && 'address' in entry) {
        const formatted = entry.name ? `${entry.name} <${entry.address}>` : entry.address
        rawTokens.push(formatted)
      }
    }
  }

  const deduped = new Map<string, MailAddress>()
  const unresolvedExchange: UnresolvedExchangeRecipient[] = []
  let cleanedCount = 0
  let resolvedExchangeCount = 0
  let dedupedCount = 0
  let changed = false

  for (const token of rawTokens) {
    const res = sanitizeSingleAddress(token, resolver)
    if (res.status === 'valid' && res.address) {
      const key = res.address.address.toLowerCase()
      if (res.wasExchange) {
        resolvedExchangeCount++
        changed = true
      } else if (res.changed) {
        cleanedCount++
        changed = true
      }

      const existing = deduped.get(key)
      if (!existing) {
        deduped.set(key, res.address)
      } else {
        dedupedCount++
        changed = true
        // Keep the entry with the richer display name (e.g. "Thang Long Marine Agency" over bare email)
        if (!existing.name && res.address.name) {
          deduped.set(key, res.address)
        }
      }
    } else if (res.status === 'unresolved_exchange' && res.unresolved) {
      unresolvedExchange.push(res.unresolved)
    } else if (token.trim()) {
      // Dropped malformed non-SMTP artifact
      changed = true
    }
  }

  const addresses = Array.from(deduped.values())
  const formattedList = addresses.map(formatRfc5322Address)
  const bareEmails = addresses.map((a) => a.address)

  return {
    addresses,
    formattedList,
    bareEmails,
    cleanedCount,
    resolvedExchangeCount,
    dedupedCount,
    unresolvedExchange,
    changed,
  }
}

const ADDRESS_HEADER_NAMES = new Set([
  'from',
  'to',
  'cc',
  'bcc',
  'reply-to',
  'sender',
  'return-path',
])

export interface RawEmlSanitizeResult {
  rawEml: string
  changed: boolean
  cleanedHeaders: number
  resolvedExchangeCount: number
  dedupedCount: number
  unresolvedExchange: UnresolvedExchangeRecipient[]
}

/**
 * Rewrite only RFC 5322 address headers (`From`, `To`, `Cc`, `Bcc`, `Reply-To`, `Sender`,
 * `Return-Path`) inside a raw EML buffer so MIME body, attachments, Message-ID and Date stay
 * byte-preserved for lossless IMAP APPEND migration.
 */
export function sanitizeRawEmlHeaders(
  rawEml: string,
  resolver?: SmtpResolver,
): RawEmlSanitizeResult {
  if (!rawEml) {
    return {
      rawEml,
      changed: false,
      cleanedHeaders: 0,
      resolvedExchangeCount: 0,
      dedupedCount: 0,
      unresolvedExchange: [],
    }
  }

  const sepMatch = /\r?\n\r?\n/.exec(rawEml)
  const sepIdx = sepMatch ? sepMatch.index : -1
  const eol = rawEml.includes('\r\n') ? '\r\n' : '\n'
  const headerBlock = sepIdx >= 0 ? rawEml.slice(0, sepIdx) : rawEml
  const bodyBlock = sepIdx >= 0 ? rawEml.slice(sepIdx) : ''

  // Group folded header lines
  const rawLines = headerBlock.split(/\r?\n/)
  const foldedHeaders: Array<{ name: string; lower: string; rawBlock: string; unfoldedValue: string }> = []
  for (const line of rawLines) {
    if (/^[ \t]/.test(line) && foldedHeaders.length > 0) {
      const last = foldedHeaders[foldedHeaders.length - 1]
      last.rawBlock += `${eol}${line}`
      last.unfoldedValue += ` ${line.trim()}`
    } else {
      const colonIdx = line.indexOf(':')
      if (colonIdx > 0) {
        const name = line.slice(0, colonIdx).trim()
        const value = line.slice(colonIdx + 1).trim()
        foldedHeaders.push({
          name,
          lower: name.toLowerCase(),
          rawBlock: line,
          unfoldedValue: value,
        })
      } else {
        foldedHeaders.push({ name: '', lower: '', rawBlock: line, unfoldedValue: '' })
      }
    }
  }

  let changed = false
  let cleanedHeaders = 0
  let resolvedExchangeCount = 0
  let dedupedCount = 0
  const unresolvedExchange: UnresolvedExchangeRecipient[] = []

  const rebuiltLines = foldedHeaders.map((hdr) => {
    if (!ADDRESS_HEADER_NAMES.has(hdr.lower)) {
      return hdr.rawBlock
    }
    const result = sanitizeAddressList(hdr.unfoldedValue, resolver)
    resolvedExchangeCount += result.resolvedExchangeCount
    dedupedCount += result.dedupedCount
    if (result.unresolvedExchange.length > 0) {
      unresolvedExchange.push(...result.unresolvedExchange)
    }

    // Never wipe a header completely if everything was unresolved (keep original to avoid losing data)
    if (result.addresses.length === 0) {
      return hdr.rawBlock
    }

    const newValue =
      hdr.lower === 'return-path'
        ? `<${result.bareEmails[0]}>`
        : result.formattedList.join(', ')

    const normalizedOld = hdr.unfoldedValue.replace(/\s+/g, ' ').trim()
    if (result.changed || newValue !== normalizedOld) {
      changed = true
      cleanedHeaders++
      return `${hdr.name}: ${newValue}`
    }
    return hdr.rawBlock
  })

  if (!changed) {
    return {
      rawEml,
      changed: false,
      cleanedHeaders: 0,
      resolvedExchangeCount: 0,
      dedupedCount: 0,
      unresolvedExchange,
    }
  }

  return {
    rawEml: `${rebuiltLines.join(eol)}${bodyBlock}`,
    changed: true,
    cleanedHeaders,
    resolvedExchangeCount,
    dedupedCount,
    unresolvedExchange,
  }
}

/**
 * Split a standard RFC 4155 / Thunderbird / Apple Mail `.mbox` file into individual raw EMLs.
 * Unescapes `>From ` lines per MBOXO/MBOXRD convention.
 */
export function splitMboxToRawEmls(mboxContent: string): string[] {
  if (!mboxContent || !mboxContent.trim()) return []
  const lines = mboxContent.split(/\r?\n/)
  const messages: string[] = []
  let current: string[] = []
  let seenFromMarker = false

  const flush = (): void => {
    if (current.length === 0) return
    const raw = current.join('\r\n').trim()
    if (raw) messages.push(raw)
    current = []
  }

  for (const line of lines) {
    // Standard mbox envelope separator: "From <sender> <timestamp>"
    if (/^From \S+ /.test(line)) {
      flush()
      seenFromMarker = true
      continue
    }
    // Unescape MBOXRD ">From " quoting inside body
    const unescaped = /^>+From /.test(line) ? line.slice(1) : line
    current.push(unescaped)
  }
  flush()

  // Fallback: if file didn't have "From " markers, treat entire content as 1 raw EML
  if (!seenFromMarker && messages.length === 0 && mboxContent.trim()) {
    return [mboxContent]
  }
  return messages
}
