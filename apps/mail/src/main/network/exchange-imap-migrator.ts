import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  buildEml,
  buildSmtpResolver,
  parseEml,
  sanitizeAddressList,
  sanitizeRawEmlHeaders,
  sanitizeSingleAddress,
  splitMboxToRawEmls,
  type SmtpResolver,
} from '@genoffice/mail-engine'
import type {
  ContactInfo,
  EmailBody,
  EmailMessage,
  ExchangeMigrationConfig,
  ExchangeMigrationFolderOption,
  ExchangeMigrationProgress,
  ExchangeMigrationResult,
  FolderKind,
  ImapEndpointConfig,
  MailFolder,
} from '../../shared/types'
import {
  NativeImapClient,
  type FetchedMailItem,
  type ImapAuthOptions,
  type RemoteImapFolder,
  type TestConnectionResult,
} from './mail-protocol-client'

export interface ImapMigrationClientLike {
  testConnection(): Promise<TestConnectionResult>
  listFolders(): Promise<RemoteImapFolder[]>
  createMailbox(name: string): Promise<string>
  listMailboxUids(mailbox: string): Promise<number[]>
  fetchMailboxMessageIds(mailbox: string): Promise<Set<string>>
  fetchMailboxRawBatch(mailbox: string, uids: number[]): Promise<FetchedMailItem[]>
  appendMessagesBatch(
    mailbox: string,
    messages: ReadonlyArray<{ rawEml: string; flags?: string[] }>,
    onAppended?: (index: number) => void,
    shouldAbort?: () => boolean,
  ): Promise<{ appended: number; errors: Array<{ index: number; error: string }> }>
}

export interface MigrationStorageAdapter {
  getContacts(accountId?: string): Promise<ContactInfo[]>
  getAccountEmailsWithBodies(accountId: string): Promise<
    Array<{
      email: EmailMessage
      body?: EmailBody
      folder?: MailFolder
    }>
  >
  sanitizeMailboxExchangeData(accountId?: string): Promise<any>
}

export interface MigrationCredentialResolver {
  resolveAccountImapConfig(accountId: string): Promise<ImapAuthOptions | null>
}

function toImapAuthOptions(cfg: ImapEndpointConfig): ImapAuthOptions {
  return {
    host: cfg.host.trim(),
    port: cfg.port || (cfg.tls !== false ? 993 : 143),
    tls: cfg.tls !== false,
    user: cfg.user.trim(),
    pass: cfg.pass,
    accessToken: cfg.accessToken,
    authType: cfg.authType || (cfg.accessToken ? 'oauth2' : 'password'),
  }
}

const DEFAULT_IMAP_FOLDER_NAMES: Record<Exclude<FolderKind, 'custom'>, string> = {
  inbox: 'INBOX',
  sent: 'Sent',
  drafts: 'Drafts',
  trash: 'Trash',
  junk: 'Junk',
  archive: 'Archive',
  outbox: 'Outbox',
}

/**
 * Map a source folder (Exchange/Outlook naming like `Sent Items`, `Deleted Items`, `Junk Email`)
 * to the matching target IMAP mailbox path, preserving special-use folders and custom hierarchy.
 */
export function resolveTargetMailboxPath(
  source: { remotePath: string; name: string; kind: FolderKind },
  targetFolders: ReadonlyArray<RemoteImapFolder>,
  targetDelimiter: string,
): { remotePath: string; needsCreate: boolean } {
  if (source.kind === 'inbox' || source.remotePath.toUpperCase() === 'INBOX') {
    const inbox = targetFolders.find((f) => f.kind === 'inbox' || f.remotePath.toUpperCase() === 'INBOX')
    return { remotePath: inbox?.remotePath || 'INBOX', needsCreate: false }
  }

  if (source.kind !== 'custom') {
    const existingByKind = targetFolders.find((f) => !f.noSelect && f.kind === source.kind)
    if (existingByKind) {
      return { remotePath: existingByKind.remotePath, needsCreate: false }
    }
    const desired = DEFAULT_IMAP_FOLDER_NAMES[source.kind] || source.name
    const existingByName = targetFolders.find(
      (f) => f.remotePath.toLowerCase() === desired.toLowerCase() || f.name.toLowerCase() === desired.toLowerCase(),
    )
    if (existingByName) {
      return { remotePath: existingByName.remotePath, needsCreate: false }
    }
    return { remotePath: desired, needsCreate: true }
  }

  // Custom folder: normalize delimiter and match case-insensitively
  const normalizedPath = source.remotePath
    .replace(/[\\/]+/g, targetDelimiter)
    .replace(new RegExp(`^\\${targetDelimiter}+|\\${targetDelimiter}+$`, 'g'), '')
  const candidate = normalizedPath || source.name.trim() || 'Migrated'
  const exact = targetFolders.find(
    (f) => f.remotePath.toLowerCase() === candidate.toLowerCase(),
  )
  if (exact) return { remotePath: exact.remotePath, needsCreate: false }
  return { remotePath: candidate, needsCreate: true }
}

function extractMessageIdFromRawEml(rawEml: string): string | null {
  const splitIdx = rawEml.search(/\r?\n\r?\n/)
  const headers = splitIdx >= 0 ? rawEml.slice(0, splitIdx) : rawEml
  const m = /^Message-ID:\s*(.+)$/im.exec(headers)
  return m?.[1]?.trim().toLowerCase() || null
}

function buildImapFlagsFromItem(item: {
  isRead?: boolean
  isFlagged?: boolean
  isAnswered?: boolean
}): string[] {
  const flags: string[] = []
  if (item.isRead) flags.push('\\Seen')
  if (item.isFlagged) flags.push('\\Flagged')
  if (item.isAnswered) flags.push('\\Answered')
  return flags
}

export class ExchangeImapMigrator {
  private activeJobs = new Map<string, { cancelled: boolean }>()
  private createClient: (opts: ImapAuthOptions) => ImapMigrationClientLike

  constructor(
    private storage: MigrationStorageAdapter,
    private credResolver: MigrationCredentialResolver,
    options?: { createClient?: (opts: ImapAuthOptions) => ImapMigrationClientLike },
  ) {
    this.createClient = options?.createClient || ((opts) => new NativeImapClient(opts))
  }

  cancel(jobId: string): boolean {
    const job = this.activeJobs.get(jobId)
    if (!job) return false
    job.cancelled = true
    return true
  }

  async testEndpoint(cfg: ImapEndpointConfig): Promise<TestConnectionResult> {
    const client = this.createClient(toImapAuthOptions(cfg))
    return client.testConnection()
  }

  async listSourceFolders(input: {
    sourceAccountId?: string
    sourceServer?: ImapEndpointConfig
  }): Promise<ExchangeMigrationFolderOption[]> {
    const auth = input.sourceServer
      ? toImapAuthOptions(input.sourceServer)
      : input.sourceAccountId
        ? await this.credResolver.resolveAccountImapConfig(input.sourceAccountId)
        : null
    if (!auth) {
      throw new Error('Chưa cấu hình máy chủ hoặc tài khoản nguồn để quét thư mục.')
    }
    const client = this.createClient(auth)
    const folders = await client.listFolders()
    return folders
      .filter((f) => !f.noSelect)
      .map((f) => ({
        remotePath: f.remotePath,
        name: f.name,
        kind: f.kind,
        noSelect: f.noSelect,
      }))
  }

  async migrate(
    config: ExchangeMigrationConfig,
    onProgress?: (progress: ExchangeMigrationProgress) => void,
  ): Promise<ExchangeMigrationResult> {
    const startedAt = Date.now()
    const jobId = `mig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const state = { cancelled: false }
    this.activeJobs.set(jobId, state)

    const emit = (patch: Partial<ExchangeMigrationProgress> & { phase: ExchangeMigrationProgress['phase']; message: string }) => {
      onProgress?.({
        jobId,
        completedFolders: 0,
        totalFolders: 0,
        migratedMessages: 0,
        skippedDuplicates: 0,
        sanitizedAddresses: 0,
        failedMessages: 0,
        totalMessages: 0,
        percent: 0,
        ...patch,
      })
    }

    let foldersCreated = 0
    let migratedMessages = 0
    let skippedDuplicates = 0
    let sanitizedAddresses = 0
    let resolvedExchangeCount = 0
    let failedMessages = 0
    const unresolvedSet = new Set<string>()
    const errors: string[] = []

    try {
      emit({ phase: 'connecting', percent: 3, message: 'Đang kết nối máy chủ IMAP đích...' })

      const targetAuth = config.targetServer
        ? toImapAuthOptions(config.targetServer)
        : config.targetAccountId
          ? await this.credResolver.resolveAccountImapConfig(config.targetAccountId)
          : null

      if (!targetAuth || !targetAuth.host || !targetAuth.user) {
        throw new Error('Chưa cấu hình đầy đủ thông tin máy chủ IMAP đích.')
      }

      const targetClient = this.createClient(targetAuth)
      const targetTest = await targetClient.testConnection()
      if (!targetTest.ok) {
        throw new Error(`Không kết nối được IMAP đích (${targetAuth.host}): ${targetTest.message}`)
      }

      const targetFolders = await targetClient.listFolders()
      const targetDelimiter = targetFolders.find((f) => f.delimiter)?.delimiter || '/'
      const createdSet = new Set<string>(targetFolders.map((f) => f.remotePath.toLowerCase()))

      const ensureTargetFolder = async (folderPath: string): Promise<string> => {
        if (createdSet.has(folderPath.toLowerCase()) || folderPath.toUpperCase() === 'INBOX') {
          return folderPath
        }
        try {
          const createdPath = await targetClient.createMailbox(folderPath)
          createdSet.add(folderPath.toLowerCase())
          createdSet.add(createdPath.toLowerCase())
          foldersCreated++
          return createdPath
        } catch (err: any) {
          // If folder already existed on server, proceed gracefully
          if (/already exists/i.test(String(err?.message || ''))) {
            createdSet.add(folderPath.toLowerCase())
            return folderPath
          }
          throw err
        }
      }

      // Build global SMTP resolver from local Contacts + explicit user mapping
      const contacts = await this.storage.getContacts(config.sourceAccountId || config.targetAccountId)
      const baseResolverSources = {
        contacts,
        explicitMap: config.explicitAddressMap,
        fallbackDomain: config.fallbackDomain,
      }

      const skipDuplicates = config.skipDuplicates !== false
      const shouldSanitize = config.sanitizeExchangeHeaders !== false

      const buildPerMessageResolver = (rawEml: string): SmtpResolver => {
        const parsed = parseEml(rawEml)
        return buildSmtpResolver({
          ...baseResolverSources,
          knownAddresses: [parsed.from, ...parsed.to, ...parsed.cc, ...parsed.bcc],
          bodyTexts: [parsed.bodyText, parsed.bodyHtml || ''].filter(Boolean),
        })
      }

      // =====================================================================
      // MODE 1: Exchange / Source IMAP Server → Target IMAP Server
      // =====================================================================
      if (config.mode === 'exchange_server_to_imap') {
        emit({ phase: 'connecting', percent: 8, message: 'Đang kết nối máy chủ Exchange nguồn...' })
        const sourceAuth = config.sourceServer
          ? toImapAuthOptions(config.sourceServer)
          : config.sourceAccountId
            ? await this.credResolver.resolveAccountImapConfig(config.sourceAccountId)
            : null
        if (!sourceAuth || !sourceAuth.host || !sourceAuth.user) {
          throw new Error('Chưa cấu hình thông tin máy chủ Exchange / IMAP nguồn.')
        }

        const sourceClient = this.createClient(sourceAuth)
        const sourceTest = await sourceClient.testConnection()
        if (!sourceTest.ok) {
          throw new Error(`Không kết nối được máy chủ nguồn (${sourceAuth.host}): ${sourceTest.message}`)
        }

        emit({ phase: 'scanning', percent: 12, message: 'Đang quét danh sách thư mục nguồn...' })
        const allSourceFolders = (await sourceClient.listFolders()).filter((f) => !f.noSelect)
        const selectedSet =
          config.selectedFolders && config.selectedFolders.length > 0
            ? new Set(config.selectedFolders.map((s) => s.toLowerCase()))
            : null
        const sourceFolders = selectedSet
          ? allSourceFolders.filter((f) => selectedSet.has(f.remotePath.toLowerCase()))
          : allSourceFolders

        const folderPlans: Array<{
          source: RemoteImapFolder
          targetPath: string
          uids: number[]
        }> = []
        let totalMessages = 0

        for (const sf of sourceFolders) {
          if (state.cancelled) break
          try {
            const uids = await sourceClient.listMailboxUids(sf.remotePath)
            const mapped = resolveTargetMailboxPath(sf, targetFolders, targetDelimiter)
            folderPlans.push({ source: sf, targetPath: mapped.remotePath, uids })
            totalMessages += uids.length
          } catch (err: any) {
            errors.push(`Không đọc được thư mục "${sf.name}": ${err?.message || err}`)
          }
        }

        let processed = 0
        for (let fIdx = 0; fIdx < folderPlans.length; fIdx++) {
          if (state.cancelled) break
          const plan = folderPlans[fIdx]
          const ensuredTarget = await ensureTargetFolder(plan.targetPath)
          const existingMsgIds = skipDuplicates
            ? await targetClient.fetchMailboxMessageIds(ensuredTarget)
            : new Set<string>()

          // Process in batches of 20 messages to keep memory bounded and stream smooth progress
          const BATCH_SIZE = 20
          for (let offset = 0; offset < plan.uids.length; offset += BATCH_SIZE) {
            if (state.cancelled) break
            const batchUids = plan.uids.slice(offset, offset + BATCH_SIZE)
            let fetched: FetchedMailItem[] = []
            try {
              fetched = await sourceClient.fetchMailboxRawBatch(plan.source.remotePath, batchUids)
            } catch (err: any) {
              failedMessages += batchUids.length
              processed += batchUids.length
              errors.push(`Lỗi tải lô thư tại "${plan.source.name}": ${err?.message || err}`)
              continue
            }

            const toAppend: Array<{ rawEml: string; flags: string[] }> = []
            for (const item of fetched) {
              if (state.cancelled) break
              let raw = item.rawEml
              if (!raw) {
                raw = buildEml({
                  from: { name: item.fromName || item.from, address: item.from },
                  to: (item.recipientEmails || [item.to]).map((addr) => ({ name: addr, address: addr })),
                  subject: item.subject,
                  bodyText: item.plainText || item.snippet,
                  bodyHtml: item.bodyHtml,
                  attachments: item.attachments,
                })
              }

              const msgId = (item.messageId || extractMessageIdFromRawEml(raw) || '').toLowerCase()
              if (skipDuplicates && msgId && existingMsgIds.has(msgId)) {
                skippedDuplicates++
                processed++
                continue
              }

              if (shouldSanitize) {
                const msgResolver = buildPerMessageResolver(raw)
                const san = sanitizeRawEmlHeaders(raw, msgResolver)
                raw = san.rawEml
                if (san.changed) {
                  sanitizedAddresses += san.cleanedHeaders
                  resolvedExchangeCount += san.resolvedExchangeCount
                }
                for (const u of san.unresolvedExchange) {
                  unresolvedSet.add(u.displayName || u.raw)
                }
              }

              if (msgId) existingMsgIds.add(msgId)
              toAppend.push({ rawEml: raw, flags: buildImapFlagsFromItem(item) })
            }

            if (toAppend.length > 0 && !state.cancelled) {
              const res = await targetClient.appendMessagesBatch(
                ensuredTarget,
                toAppend,
                () => {
                  migratedMessages++
                  processed++
                  const percent =
                    totalMessages > 0
                      ? Math.min(95, 15 + Math.round((processed / totalMessages) * 80))
                      : 50
                  emit({
                    phase: 'migrating',
                    currentFolder: plan.source.name,
                    completedFolders: fIdx,
                    totalFolders: folderPlans.length,
                    migratedMessages,
                    skippedDuplicates,
                    sanitizedAddresses,
                    failedMessages,
                    totalMessages,
                    percent,
                    message: `Đang chuyển "${plan.source.name}" (${processed}/${totalMessages} thư)...`,
                  })
                },
                () => state.cancelled,
              )
              failedMessages += res.errors.length
              processed += res.errors.length
              for (const e of res.errors) {
                errors.push(`Lỗi APPEND tại "${ensuredTarget}": ${e.error}`)
              }
            }
          }
        }
      }

      // =====================================================================
      // MODE 2: Local VuaOffice Mailbox → Target IMAP Server
      // =====================================================================
      else if (config.mode === 'local_mailbox_to_imap') {
        if (!config.sourceAccountId) {
          throw new Error('Vui lòng chọn tài khoản cục bộ nguồn cần chuyển lên IMAP.')
        }
        emit({ phase: 'scanning', percent: 12, message: 'Đang đọc hộp thư cục bộ GenOffice...' })
        const records = await this.storage.getAccountEmailsWithBodies(config.sourceAccountId)

        // Build global resolver from ALL local emails + contacts so EX: addresses resolve maximally
        const allKnown: string[] = []
        const allBodies: string[] = []
        for (const r of records) {
          allKnown.push(
            r.email.senderName && r.email.senderName !== r.email.senderEmail
              ? `${r.email.senderName} <${r.email.senderEmail}>`
              : r.email.senderEmail,
            ...(r.email.recipientEmails || []),
            ...(r.email.ccEmails || []),
          )
          if (r.body?.plainText) allBodies.push(r.body.plainText)
          else if (r.body?.html) allBodies.push(r.body.html)
        }
        const globalResolver = buildSmtpResolver({
          ...baseResolverSources,
          knownAddresses: allKnown,
          bodyTexts: allBodies,
        })

        // Group local emails by folder
        const byFolder = new Map<
          string,
          { folder: { remotePath: string; name: string; kind: FolderKind }; items: typeof records }
        >()
        const selectedSet =
          config.selectedFolders && config.selectedFolders.length > 0
            ? new Set(config.selectedFolders.map((s) => s.toLowerCase()))
            : null

        for (const rec of records) {
          const kind: FolderKind = rec.folder?.kind || 'inbox'
          const name = rec.folder?.name || 'INBOX'
          const remotePath = rec.folder?.remotePath || name
          if (selectedSet && !selectedSet.has(remotePath.toLowerCase()) && !selectedSet.has(name.toLowerCase())) {
            continue
          }
          const key = `${kind}::${remotePath.toLowerCase()}`
          const bucket = byFolder.get(key)
          if (bucket) bucket.items.push(rec)
          else byFolder.set(key, { folder: { remotePath, name, kind }, items: [rec] })
        }

        const folderGroups = Array.from(byFolder.values())
        const totalMessages = folderGroups.reduce((sum, g) => sum + g.items.length, 0)
        let processed = 0

        for (let fIdx = 0; fIdx < folderGroups.length; fIdx++) {
          if (state.cancelled) break
          const grp = folderGroups[fIdx]
          const mapped = resolveTargetMailboxPath(grp.folder, targetFolders, targetDelimiter)
          const ensuredTarget = await ensureTargetFolder(mapped.remotePath)
          const existingMsgIds = skipDuplicates
            ? await targetClient.fetchMailboxMessageIds(ensuredTarget)
            : new Set<string>()

          const toAppend: Array<{ rawEml: string; flags: string[] }> = []
          for (const rec of grp.items) {
            if (state.cancelled) break
            const e = rec.email
            const msgId = `<vua-mig-${e.id.replace(/[^a-z0-9._-]/gi, '')}@vuaoffice.local>`.toLowerCase()
            if (skipDuplicates && existingMsgIds.has(msgId)) {
              skippedDuplicates++
              processed++
              continue
            }

            const senderRaw =
              e.senderName && e.senderName !== e.senderEmail
                ? `${e.senderName} <${e.senderEmail}>`
                : e.senderEmail
            const cleanFrom = shouldSanitize
              ? sanitizeSingleAddress(senderRaw, globalResolver)
              : null
            const fromAddr =
              cleanFrom?.status === 'valid' && cleanFrom.address
                ? cleanFrom.address
                : { name: e.senderName || e.senderEmail, address: e.senderEmail }
            if (cleanFrom?.wasExchange) resolvedExchangeCount++
            if (cleanFrom?.changed || cleanFrom?.wasExchange) sanitizedAddresses++
            if (cleanFrom?.status === 'unresolved_exchange' && cleanFrom.unresolved) {
              unresolvedSet.add(cleanFrom.unresolved.displayName || cleanFrom.unresolved.raw)
            }

            const cleanTo = shouldSanitize
              ? sanitizeAddressList(e.recipientEmails || [], globalResolver)
              : null
            const cleanCc = shouldSanitize
              ? sanitizeAddressList(e.ccEmails || [], globalResolver)
              : null
            if (cleanTo) {
              resolvedExchangeCount += cleanTo.resolvedExchangeCount
              if (cleanTo.changed) sanitizedAddresses += cleanTo.cleanedCount + cleanTo.resolvedExchangeCount + cleanTo.dedupedCount
              for (const u of cleanTo.unresolvedExchange) unresolvedSet.add(u.displayName || u.raw)
            }
            if (cleanCc) {
              resolvedExchangeCount += cleanCc.resolvedExchangeCount
              if (cleanCc.changed) sanitizedAddresses += cleanCc.cleanedCount + cleanCc.resolvedExchangeCount + cleanCc.dedupedCount
              for (const u of cleanCc.unresolvedExchange) unresolvedSet.add(u.displayName || u.raw)
            }

            const toList =
              cleanTo && cleanTo.addresses.length > 0
                ? cleanTo.addresses
                : [{ name: targetAuth.user, address: targetAuth.user }]

            const built = buildEml({
              from: fromAddr,
              to: toList,
              cc: cleanCc && cleanCc.addresses.length > 0 ? cleanCc.addresses : undefined,
              subject: e.subject || '(Không có chủ đề)',
              bodyText: rec.body?.plainText || e.snippet || '',
              bodyHtml: rec.body?.html,
              attachments: e.attachments,
              priority: e.priority,
            })
            // Replace auto-generated Date & Message-ID with deterministic ones from original email
            const rawWithMeta = built
              .replace(/^Date: .+$/m, `Date: ${new Date(e.dateIso).toUTCString()}`)
              .replace(/^Message-ID: .+$/m, `Message-ID: ${msgId}`)

            existingMsgIds.add(msgId)
            toAppend.push({
              rawEml: rawWithMeta,
              flags: buildImapFlagsFromItem({
                isRead: e.isRead,
                isFlagged: e.flagStatus === 'flagged' || e.isStarred,
              }),
            })
          }

          if (toAppend.length > 0 && !state.cancelled) {
            const res = await targetClient.appendMessagesBatch(
              ensuredTarget,
              toAppend,
              () => {
                migratedMessages++
                processed++
                const percent =
                  totalMessages > 0
                    ? Math.min(95, 15 + Math.round((processed / totalMessages) * 80))
                    : 50
                emit({
                  phase: 'migrating',
                  currentFolder: grp.folder.name,
                  completedFolders: fIdx,
                  totalFolders: folderGroups.length,
                  migratedMessages,
                  skippedDuplicates,
                  sanitizedAddresses,
                  failedMessages,
                  totalMessages,
                  percent,
                  message: `Đang tải "${grp.folder.name}" lên IMAP (${processed}/${totalMessages} thư)...`,
                })
              },
              () => state.cancelled,
            )
            failedMessages += res.errors.length
            processed += res.errors.length
            for (const errItem of res.errors) {
              errors.push(`Lỗi APPEND tại "${ensuredTarget}": ${errItem.error}`)
            }
          }
        }
      }

      // =====================================================================
      // MODE 3: Local `.eml` / `.mbox` Files → Target IMAP Server
      // =====================================================================
      else if (config.mode === 'files_to_imap') {
        const files = config.sourceFilePaths || []
        if (files.length === 0) {
          throw new Error('Vui lòng chọn ít nhất một tệp .eml hoặc .mbox để chuyển lên IMAP.')
        }

        emit({ phase: 'scanning', percent: 10, message: `Đang đọc ${files.length} tệp thư nguồn...` })
        const rawMessages: string[] = []
        for (const filePath of files) {
          if (state.cancelled) break
          try {
            const content = fs.readFileSync(filePath, 'utf8')
            const ext = path.extname(filePath).toLowerCase()
            if (ext === '.mbox' || ext === '.mbx') {
              rawMessages.push(...splitMboxToRawEmls(content))
            } else {
              if (content.trim()) rawMessages.push(content)
            }
          } catch (err: any) {
            failedMessages++
            errors.push(`Không đọc được tệp ${path.basename(filePath)}: ${err?.message || err}`)
          }
        }

        const targetFolderName = (config.targetFolderForFiles || 'INBOX').trim() || 'INBOX'
        const ensuredTarget = await ensureTargetFolder(targetFolderName)
        const existingMsgIds = skipDuplicates
          ? await targetClient.fetchMailboxMessageIds(ensuredTarget)
          : new Set<string>()

        const totalMessages = rawMessages.length
        let processed = 0
        const toAppend: Array<{ rawEml: string; flags: string[] }> = []

        emit({
          phase: 'sanitizing',
          percent: 20,
          totalMessages,
          totalFolders: 1,
          currentFolder: ensuredTarget,
          message: `Đang chuẩn hóa địa chỉ Exchange cho ${totalMessages} thư...`,
        })

        for (let raw of rawMessages) {
          if (state.cancelled) break
          const msgId = extractMessageIdFromRawEml(raw)
          if (skipDuplicates && msgId && existingMsgIds.has(msgId)) {
            skippedDuplicates++
            processed++
            continue
          }

          if (shouldSanitize) {
            const msgResolver = buildPerMessageResolver(raw)
            const san = sanitizeRawEmlHeaders(raw, msgResolver)
            raw = san.rawEml
            if (san.changed) {
              sanitizedAddresses += san.cleanedHeaders
              resolvedExchangeCount += san.resolvedExchangeCount
            }
            for (const u of san.unresolvedExchange) {
              unresolvedSet.add(u.displayName || u.raw)
            }
          }

          if (msgId) existingMsgIds.add(msgId)
          toAppend.push({ rawEml: raw, flags: ['\\Seen'] })
        }

        if (toAppend.length > 0 && !state.cancelled) {
          const res = await targetClient.appendMessagesBatch(
            ensuredTarget,
            toAppend,
            () => {
              migratedMessages++
              processed++
              const percent =
                totalMessages > 0
                  ? Math.min(95, 25 + Math.round((processed / totalMessages) * 70))
                  : 90
              emit({
                phase: 'migrating',
                currentFolder: ensuredTarget,
                completedFolders: 0,
                totalFolders: 1,
                migratedMessages,
                skippedDuplicates,
                sanitizedAddresses,
                failedMessages,
                totalMessages,
                percent,
                message: `Đang đẩy thư lên "${ensuredTarget}" (${processed}/${totalMessages})...`,
              })
            },
            () => state.cancelled,
          )
          failedMessages += res.errors.length
          for (const errItem of res.errors) {
            errors.push(`Lỗi APPEND lên "${ensuredTarget}": ${errItem.error}`)
          }
        }
      }

      // Finalize: clean local mailbox cache & Auto-Complete contacts so Reply works zero-touch immediately
      let localSanitizeReport
      if (!state.cancelled) {
        emit({
          phase: 'finalizing',
          percent: 97,
          migratedMessages,
          skippedDuplicates,
          sanitizedAddresses,
          failedMessages,
          message: 'Đang làm sạch bộ nhớ gợi ý Auto-Complete & địa chỉ cục bộ...',
        })
        localSanitizeReport = await this.storage.sanitizeMailboxExchangeData(
          config.targetAccountId || config.sourceAccountId,
        )
      }

      const finalPhase = state.cancelled ? 'cancelled' : 'completed'
      emit({
        phase: finalPhase,
        percent: 100,
        migratedMessages,
        skippedDuplicates,
        sanitizedAddresses,
        failedMessages,
        message: state.cancelled
          ? `Đã hủy chuyển đổi (đã chuyển ${migratedMessages} thư).`
          : `Hoàn tất! Đã chuyển ${migratedMessages} thư, chuẩn hóa ${sanitizedAddresses} địa chỉ Exchange.`,
      })

      return {
        ok: !state.cancelled && errors.length === 0,
        jobId,
        cancelled: state.cancelled || undefined,
        foldersCreated,
        migratedMessages,
        skippedDuplicates,
        sanitizedAddresses,
        resolvedExchangeCount,
        failedMessages,
        unresolvedExchange: Array.from(unresolvedSet),
        errors,
        durationMs: Date.now() - startedAt,
        localSanitizeReport,
      }
    } catch (err: any) {
      const msg = err?.message || String(err)
      errors.push(msg)
      emit({
        phase: 'error',
        percent: 100,
        migratedMessages,
        skippedDuplicates,
        sanitizedAddresses,
        failedMessages,
        message: `Lỗi chuyển đổi: ${msg}`,
      })
      return {
        ok: false,
        jobId,
        foldersCreated,
        migratedMessages,
        skippedDuplicates,
        sanitizedAddresses,
        resolvedExchangeCount,
        failedMessages,
        unresolvedExchange: Array.from(unresolvedSet),
        errors,
        durationMs: Date.now() - startedAt,
      }
    } finally {
      this.activeJobs.delete(jobId)
    }
  }
}
