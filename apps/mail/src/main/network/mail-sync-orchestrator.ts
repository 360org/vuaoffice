import * as electron from 'electron'
import { buildEml, buildSmtpResolver } from '@genoffice/mail-engine'
import type { SQLiteMailStorage } from '../db/sqlite-storage'
import {
  NativeImapClient,
  NativePop3Client,
  NativeSmtpClient,
  type ImapAuthOptions,
  type ImapIdleHandle,
} from './mail-protocol-client'
import type { TokenStore } from '../auth/token-store'
import { OAuthClient } from '../auth/oauth-client'
import { parseIcsRsvpReply } from '../../shared/mail-batch23-utils'
import type {
  ContactInfo,
  EmailAccount,
  ImapQuotaInfo,
  LoadOlderMessagesResult,
  SyncContactsResult,
  SyncProgressEvent,
  SyncStatus,
  TestAccountConnectionInput,
  TestAccountConnectionResult,
} from '../../shared/types'

function getElectronNotification(): (typeof electron)['Notification'] | undefined {
  try {
    return (electron as any)?.Notification || (electron as any)?.default?.Notification
  } catch {
    return undefined
  }
}

function getElectronShell(): (typeof electron)['shell'] | undefined {
  try {
    return (electron as any)?.shell || (electron as any)?.default?.shell
  } catch {
    return undefined
  }
}

export type { SyncStatus }

/**
 * Outlook-style Sync Orchestrator
 * - Manages scheduled folder sync + RFC 2177 IMAP IDLE realtime push
 * - Flushes pending OpQueue operations (SMTP sends + 2-way IMAP flags/move/expunge/folder CRUD)
 * - Uses TokenStore credentials and auto-refreshes OAuth2 access tokens
 * - Supports Work Offline / Go Online, IMAP pagination & RFC 2087 Quota
 */
export class MailSyncOrchestrator {
  private isSyncing = false
  private lastSyncTime: number | null = null
  private lastSyncedCount = 0
  private lastError: string | null = null
  private syncTimer: NodeJS.Timeout | null = null
  private schedulerTimer: NodeJS.Timeout | null = null
  private idleHandles = new Map<string, ImapIdleHandle>()
  private idleSyncDebounce: NodeJS.Timeout | null = null

  constructor(
    private storage: SQLiteMailStorage,
    private tokenStore: TokenStore,
    private onSyncCompleted?: (status: SyncStatus) => void,
    private onSyncProgress?: (progress: SyncProgressEvent) => void,
  ) {}

  setOnSyncCompleted(cb: (status: SyncStatus) => void): void {
    this.onSyncCompleted = cb
  }

  setOnSyncProgress(cb: (progress: SyncProgressEvent) => void): void {
    this.onSyncProgress = cb
  }

  private emitProgress(progress: SyncProgressEvent): void {
    try {
      this.onSyncProgress?.(progress)
    } catch {}
  }

  private showDesktopNotification(title: string, body: string): void {
    try {
      const settings = this.storage.getMailSettings()
      if (!settings.notificationsEnabled) return
      const ElectronNotification = getElectronNotification()
      if (!ElectronNotification || typeof ElectronNotification.isSupported !== 'function') return
      if (!ElectronNotification.isSupported()) return
      const n = new ElectronNotification({
        title,
        body,
        silent: !settings.notificationSound,
      })
      n.show()
    } catch {
      // Môi trường headless/test không có hệ thống notification
    }
  }

  private isWorkOffline(): boolean {
    return Boolean(this.storage.getMailSettings().workOffline)
  }

  private async buildImapClientForAccount(
    acc: EmailAccount,
  ): Promise<{ client: NativeImapClient | null; error?: string }> {
    if (acc.incomingProtocol === 'pop3') return { client: null }
    const { creds, accessToken, oauthError } = await this.resolveFreshAccessToken(
      acc.id,
      acc.provider,
      acc.email,
    )
    if (oauthError) return { client: null, error: oauthError }
    if (!creds?.appPassword && !accessToken) return { client: null }
    const domain = acc.email.split('@')[1] || '360.org.vn'
    const imapHost =
      acc.imapHost ||
      (acc.provider === 'google'
        ? 'imap.gmail.com'
        : acc.provider === 'microsoft'
          ? 'outlook.office365.com'
          : `imap.${domain}`)
    const port = acc.imapPort || 993
    return {
      client: new NativeImapClient({
        host: imapHost,
        port,
        tls: port === 993,
        security: acc.incomingSecurity,
        allowSelfSignedCert: Boolean(acc.allowSelfSignedCert),
        user: acc.username || acc.email,
        pass: creds?.appPassword,
        accessToken,
        authType: creds?.authType || 'password',
      }),
    }
  }

  private triggerDebouncedIdleSync(): void {
    if (this.isWorkOffline()) return
    if (this.idleSyncDebounce) clearTimeout(this.idleSyncDebounce)
    this.idleSyncDebounce = setTimeout(() => {
      this.idleSyncDebounce = null
      if (!this.isWorkOffline()) {
        this.syncAllAccounts().catch(() => {})
      }
    }, 800)
  }

  async startIdleWatchers(): Promise<void> {
    if (this.isWorkOffline()) {
      this.stopIdleWatchers()
      return
    }
    const accounts = this.storage.getAccounts()
    const validIds = new Set(accounts.map((a) => a.id))
    for (const [accId, handle] of this.idleHandles.entries()) {
      if (!validIds.has(accId)) {
        try {
          handle.stop()
        } catch {}
        this.idleHandles.delete(accId)
      }
    }
    for (const acc of accounts) {
      if (this.idleHandles.has(acc.id) || acc.incomingProtocol === 'pop3') continue
      const { client } = await this.buildImapClientForAccount(acc)
      if (!client) continue
      try {
        const handle = client.startIdle(
          'INBOX',
          () => this.triggerDebouncedIdleSync(),
          () => {
            this.idleHandles.delete(acc.id)
          },
        )
        this.idleHandles.set(acc.id, handle)
      } catch {
        // Máy chủ không hỗ trợ IDLE — giữ fallback polling định kỳ
      }
    }
  }

  stopIdleWatchers(): void {
    if (this.idleSyncDebounce) {
      clearTimeout(this.idleSyncDebounce)
      this.idleSyncDebounce = null
    }
    for (const handle of this.idleHandles.values()) {
      try {
        handle.stop()
      } catch {}
    }
    this.idleHandles.clear()
  }

  async setWorkOffline(offline: boolean): Promise<SyncStatus> {
    this.storage.setWorkOffline(offline)
    if (offline) {
      this.stopIdleWatchers()
      const status = this.getStatus()
      this.emitProgress({
        phase: 'completed',
        message: 'Đã chuyển sang chế độ Làm việc ngoại tuyến',
        pendingOpsCount: status.pendingOpsCount,
      })
      try {
        this.onSyncCompleted?.(status)
      } catch {}
      return status
    }
    void this.startIdleWatchers()
    return this.syncAllAccounts()
  }

  startSyncLoop(intervalMs = 60000): void {
    if (this.syncTimer) clearInterval(this.syncTimer)
    if (this.schedulerTimer) clearInterval(this.schedulerTimer)
    if (!this.isWorkOffline()) {
      this.syncAllAccounts().catch(() => {})
      void this.startIdleWatchers()
    }
    this.syncTimer = setInterval(() => {
      if (!this.isWorkOffline()) {
        this.syncAllAccounts().catch(() => {})
        void this.startIdleWatchers()
      }
    }, intervalMs)
    // Kiểm tra hẹn giờ gửi (Scheduled Send) và nhắc thư tạm hoãn (Snooze) mỗi 15 giây
    this.schedulerTimer = setInterval(() => {
      this.runScheduledMaintenance().catch(() => {})
    }, 15000)
  }

  stopSyncLoop(): void {
    this.stopIdleWatchers()
    if (this.syncTimer) {
      clearInterval(this.syncTimer)
      this.syncTimer = null
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer)
      this.schedulerTimer = null
    }
  }

  async runScheduledMaintenance(): Promise<void> {
    const woken = this.storage.wakeDueSnoozedEmails(Date.now())
    if (woken.length > 0) {
      const first = woken[0]
      this.showDesktopNotification(
        woken.length === 1 ? `Nhắc lại thư: ${first.senderName}` : `${woken.length} thư tạm hoãn đã quay lại Hộp thư đến`,
        woken.length === 1 ? first.subject : woken.map((e) => e.subject).slice(0, 2).join(' • '),
      )
      try {
        this.onSyncCompleted?.(this.getStatus(woken.length))
      } catch {}
    }

    if (!this.isSyncing && !this.isWorkOffline()) {
      const dueOps = this.storage.getPendingOps().filter((op) => {
        if (op.opType !== 'send_draft') return false
        try {
          const payload = JSON.parse(op.payloadJson)
          if (!payload.scheduledAtIso) return false
          return Date.parse(payload.scheduledAtIso) <= Date.now()
        } catch {
          return false
        }
      })
      if (dueOps.length > 0) {
        await this.flushPendingOps()
        try {
          this.onSyncCompleted?.(this.getStatus(dueOps.length))
        } catch {}
      }
    }
  }

  async testAccountConnection(
    input: TestAccountConnectionInput,
  ): Promise<TestAccountConnectionResult> {
    const storedCreds = input.accountId ? this.tokenStore.getCredentials(input.accountId) : null
    const pass = input.password?.trim() || storedCreds?.appPassword
    const accessToken = storedCreds?.accessToken
    const authType =
      !input.password?.trim() && storedCreds?.authType ? storedCreds.authType : 'password'
    const user = input.username?.trim() || input.email.trim()

    const usePop3 = input.incomingProtocol === 'pop3'
    const inPort = Number(input.imapPort) || (usePop3 ? 995 : 993)
    const inHost = input.imapHost.trim()
    const allowSelfSignedCert = Boolean(input.allowSelfSignedCert)

    const incomingRes = usePop3
      ? await new NativePop3Client({
          host: inHost,
          port: inPort,
          tls: inPort === 995,
          security: input.incomingSecurity,
          allowSelfSignedCert,
          user,
          pass,
          accessToken,
          authType,
        }).testConnection()
      : await new NativeImapClient({
          host: inHost,
          port: inPort,
          tls: inPort === 993,
          security: input.incomingSecurity,
          allowSelfSignedCert,
          user,
          pass,
          accessToken,
          authType,
        }).testConnection()

    let outgoingRes: { ok: boolean; message: string } | undefined
    const smtpHost = input.smtpHost?.trim()
    if (smtpHost) {
      const smtpPort = Number(input.smtpPort) || 587
      const smtpUser = input.smtpUsername?.trim() || user
      const smtpPass = input.smtpPassword?.trim() || storedCreds?.smtpPassword || pass
      const smtpAuthType =
        input.smtpPassword?.trim() || storedCreds?.smtpPassword ? 'password' : authType
      const res = await new NativeSmtpClient({
        host: smtpHost,
        port: smtpPort,
        tls: smtpPort === 465,
        security: input.smtpSecurity,
        allowSelfSignedCert,
        user: smtpUser,
        pass: smtpPass,
        accessToken: smtpAuthType === 'oauth2' ? accessToken : undefined,
        authType: smtpAuthType,
      }).testConnection()
      outgoingRes = { ok: res.ok, message: res.message }
    }

    return {
      ok: incomingRes.ok && (!outgoingRes || outgoingRes.ok),
      incoming: { ok: incomingRes.ok, message: incomingRes.message },
      outgoing: outgoingRes,
    }
  }

  private async resolveFreshAccessToken(
    accountId: string,
    provider: 'google' | 'microsoft' | 'custom_imap',
    email: string,
  ): Promise<{
    creds: ReturnType<TokenStore['getCredentials']>
    accessToken?: string
    oauthError?: string
  }> {
    const creds = this.tokenStore.getCredentials(accountId)
    let activeAccessToken = creds?.accessToken

    if (creds?.authType === 'oauth2' && creds.refreshToken) {
      const oauthProvider =
        creds.oauthProvider ??
        (provider === 'google' || provider === 'microsoft' ? provider : null)
      const now = Date.now()
      if (
        oauthProvider &&
        (!creds.tokenExpiryEpochMs || creds.tokenExpiryEpochMs - now < 300000)
      ) {
        const refreshRes = await OAuthClient.refreshAccessToken(oauthProvider, creds.refreshToken)
        if (refreshRes.success && refreshRes.accessToken) {
          activeAccessToken = refreshRes.accessToken
          this.tokenStore.setCredentials(accountId, {
            ...creds,
            accessToken: refreshRes.accessToken,
            refreshToken: refreshRes.refreshToken ?? creds.refreshToken,
            tokenExpiryEpochMs: Date.now() + (refreshRes.expiresIn || 3600) * 1000,
          })
        } else if (refreshRes.isPermanent) {
          this.tokenStore.setCredentials(accountId, {
            ...creds,
            accessToken: undefined,
            tokenExpiryEpochMs: 0,
          })
          return {
            creds: this.tokenStore.getCredentials(accountId),
            oauthError: `Tài khoản ${email} cần đăng nhập lại (phiên đã hết hạn)`,
          }
        }
      }
    }

    return { creds, accessToken: activeAccessToken }
  }

  async syncAllAccounts(): Promise<SyncStatus> {
    if (this.isSyncing) {
      return this.getStatus()
    }
    if (this.isWorkOffline()) {
      this.emitProgress({
        phase: 'completed',
        message: 'Đang ở chế độ Ngoại tuyến — tạm dừng gửi & nhận thư',
        pendingOpsCount: this.storage.getPendingOpsCount(),
      })
      return this.getStatus()
    }

    this.isSyncing = true
    let syncedCount = 0
    let lastError: string | null = null

    try {
      // 1. Flush offline pending operations (SMTP sends + 2-way IMAP flags/moves/expunge/folder ops)
      const pendingBefore = this.storage.getPendingOpsCount()
      if (pendingBefore > 0) {
        this.emitProgress({
          phase: 'sending',
          message: `Đang đồng bộ ${pendingBefore} tác vụ chờ...`,
          pendingOpsCount: pendingBefore,
        })
      }
      const flushRes = await this.flushPendingOps()
      if (flushRes.lastError) {
        lastError = flushRes.lastError
      }

      // 2. Fetch new emails + folder tree for all configured accounts
      const accounts = this.storage.getAccounts()
      const totalAccounts = accounts.length
      let accountIndex = 0
      for (const acc of accounts) {
        accountIndex++
        const { creds, accessToken: activeAccessToken, oauthError } =
          await this.resolveFreshAccessToken(acc.id, acc.provider, acc.email)
        if (oauthError) {
          lastError = oauthError
          continue
        }

        // Bỏ qua tài khoản demo mặc định chưa cấu hình mật khẩu/host để không làm nhiễu trạng thái lỗi của tài khoản thật
        const hasCredential = Boolean(creds?.appPassword || activeAccessToken)
        if (!hasCredential) {
          const isSeededDemo =
            (acc.id === 'acc_primary' || acc.id === 'acc_secondary') &&
            !acc.imapHost &&
            !acc.smtpHost
          if (!isSeededDemo) {
            lastError = `Tài khoản ${acc.email} chưa có mật khẩu hoặc token xác thực`
          }
          continue
        }

        this.emitProgress({
          phase: 'receiving',
          message: `Đang nhận thư (${accountIndex}/${totalAccounts}): ${acc.email}...`,
          accountEmail: acc.email,
          completed: accountIndex - 1,
          total: totalAccounts,
          pendingOpsCount: this.storage.getPendingOpsCount(),
        })

        const domain = acc.email.split('@')[1] || '360.org.vn'
        const usePop3 = acc.incomingProtocol === 'pop3'
        const imapHost =
          acc.imapHost ||
          (acc.provider === 'google'
            ? 'imap.gmail.com'
            : acc.provider === 'microsoft'
              ? 'outlook.office365.com'
              : `${usePop3 ? 'pop' : 'imap'}.${domain}`)

        const incomingPort = acc.imapPort || (usePop3 ? 995 : 993)
        const authOptions = {
          host: imapHost,
          user: acc.username || acc.email,
          pass: creds?.appPassword,
          accessToken: activeAccessToken,
          authType: creds?.authType || 'password',
          security: acc.incomingSecurity,
          allowSelfSignedCert: Boolean(acc.allowSelfSignedCert),
        }
        const client = usePop3
          ? new NativePop3Client({ ...authOptions, port: incomingPort, tls: incomingPort === 995 })
          : new NativeImapClient({ ...authOptions, port: incomingPort, tls: incomingPort === 993 })

        try {
          if (!usePop3) {
            // Đồng bộ cây thư mục IMAP (RFC 6154 SPECIAL-USE + UTF-7) — best-effort
            try {
              const remoteFolders = await (client as NativeImapClient).listFolders()
              if (remoteFolders.length > 0) {
                this.storage.upsertRemoteFolders(acc.id, remoteFolders)
              }
            } catch {
              // Không chặn nhận INBOX nếu server không hỗ trợ LIST mở rộng
            }
          }

          const syncedImapUids = usePop3 ? undefined : this.storage.getSyncedImapUids(acc.id)
          const fetched = usePop3
            ? await (client as NativePop3Client).connectAndFetchRecent(25)
            : await (client as NativeImapClient).connectAndFetchRecent('INBOX', 25, syncedImapUids)
          const inboxFolderId = this.storage.resolveFolderId(acc.id, 'inbox')
          const insertedInBatch = new Set<string>()
          const notifyCandidates: Array<{ sender: string; subject: string }> = []
          for (const item of fetched) {
            // Kiểm tra trên toàn bộ thư mục của tài khoản (Inbox, Archive, Trash...) để tránh tải trùng thư đã xóa/lưu trữ.
            if (!insertedInBatch.has(item.uid) && !this.storage.hasEmailInAccount(acc.id, item.uid)) {
              insertedInBatch.add(item.uid)
              this.storage.insertEmailDirectly({
                id: item.uid,
                accountId: acc.id,
                folderId: inboxFolderId,
                senderName: item.fromName || item.from.split('@')[0],
                senderEmail: item.from,
                recipientEmails:
                  item.recipientEmails && item.recipientEmails.length > 0
                    ? item.recipientEmails
                    : [item.to],
                ccEmails: item.ccEmails,
                subject: item.subject,
                snippet: item.snippet,
                dateIso: item.dateIso,
                isRead: Boolean(item.isRead),
                isStarred: false,
                category: 'focused',
                bodyHtml: item.bodyHtml || `<p>${item.snippet}</p>`,
                plainText: item.plainText || item.snippet,
                rawHeaders: item.rawHeaders,
                listUnsubscribe: item.listUnsubscribe,
                readReceiptTo: item.readReceiptTo,
                hasAttachments: item.hasAttachments,
                attachments: item.attachments,
                imapUid: item.imapUid,
                imapMailbox: item.imapMailbox || 'INBOX',
                sizeBytes: item.sizeBytes,
              })
              const policyRes = this.storage.applyIncomingPolicies(item.uid)
              for (const att of item.attachments || []) {
                if (
                  att.contentBase64 &&
                  ((att.mimeType || '').includes('calendar') || att.filename.toLowerCase().endsWith('.ics'))
                ) {
                  const rsvp = parseIcsRsvpReply(Buffer.from(att.contentBase64, 'base64').toString('utf-8'))
                  if (rsvp) {
                    this.storage.updateCalendarEventAttendeeStatus(rsvp.uid, rsvp.attendeeEmail, rsvp.status)
                  }
                }
              }
              if (!policyRes.blocked && !item.isRead) {
                notifyCandidates.push({
                  sender: item.fromName || item.from,
                  subject: item.subject || '(Không có tiêu đề)',
                })
              }
              syncedCount++
            } else if (!insertedInBatch.has(item.uid) && this.storage.needsContentRefresh(item.uid)) {
              // Tự động làm mới thư cũ có ảnh cid: bị lỗi hoặc snippet dính MIME preamble mà vẫn giữ nguyên trạng thái đọc/thư mục
              insertedInBatch.add(item.uid)
              this.storage.refreshEmailContent(item.uid, {
                snippet: item.snippet,
                bodyHtml: item.bodyHtml || `<p>${item.snippet}</p>`,
                plainText: item.plainText || item.snippet,
                hasAttachments: item.hasAttachments,
                attachments: item.attachments,
              })
              syncedCount++
            }
          }
          if (notifyCandidates.length > 0) {
            if (notifyCandidates.length === 1) {
              this.showDesktopNotification(
                `Thư mới từ ${notifyCandidates[0].sender}`,
                notifyCandidates[0].subject,
              )
            } else {
              this.showDesktopNotification(
                `${notifyCandidates.length} thư mới (${acc.email})`,
                `${notifyCandidates[0].sender}: ${notifyCandidates[0].subject}`,
              )
            }
          }
          this.storage.syncContactsFromEmails(acc.id)
          this.emitProgress({
            phase: 'receiving',
            accountState: 'completed',
            message:
              notifyCandidates.length > 0
                ? `Đã nhận ${notifyCandidates.length} thư mới (${acc.email})`
                : `Đã đồng bộ xong: ${acc.email}`,
            accountEmail: acc.email,
            completed: accountIndex,
            total: totalAccounts,
            pendingOpsCount: this.storage.getPendingOpsCount(),
          })
        } catch (err: any) {
          const accErr = err?.message || 'Sync failed for account ' + acc.email
          lastError = accErr
          this.emitProgress({
            phase: 'error',
            message: `${acc.email}: ${accErr}`,
            accountEmail: acc.email,
            completed: accountIndex,
            total: totalAccounts,
            pendingOpsCount: this.storage.getPendingOpsCount(),
          })
        }
      }

      this.storage.syncContactsFromEmails()
      this.lastSyncTime = Date.now()
      this.lastSyncedCount = syncedCount
      this.lastError = lastError
    } catch (err: any) {
      lastError = err?.message || 'Lỗi vòng lặp đồng bộ'
      this.lastError = lastError
    } finally {
      this.isSyncing = false
    }

    const status = this.getStatus(syncedCount)
    this.emitProgress({
      phase: lastError ? 'error' : 'completed',
      message: lastError
        ? `Đồng bộ có lỗi: ${lastError}`
        : syncedCount > 0
          ? `Đã đồng bộ xong (${syncedCount} thư cập nhật)`
          : 'Tất cả thư mục đã được cập nhật',
      pendingOpsCount: status.pendingOpsCount,
    })
    try {
      this.onSyncCompleted?.(status)
    } catch {}
    return status
  }

  private async executeSendOp(op: { id: string; emailId: string; payloadJson: string }): Promise<void> {
    this.storage.markEmailSendStatus(op.emailId, 'sending')
    const payload = JSON.parse(op.payloadJson)
    const acc = this.storage.getAccounts().find((a) => a.id === payload.accountId)
    const from = acc?.email || payload.from
    const { creds, accessToken, oauthError } = await this.resolveFreshAccessToken(
      payload.accountId,
      acc?.provider || 'custom_imap',
      from || payload.accountId,
    )
    if (oauthError) {
      throw new Error(oauthError)
    }

    const smtpHost =
      acc?.smtpHost ||
      payload.smtpHost ||
      (acc?.provider === 'google'
        ? 'smtp.gmail.com'
        : acc?.provider === 'microsoft'
          ? 'smtp.office365.com'
          : undefined)

    if (!smtpHost) {
      throw new Error(`Tài khoản ${from || payload.accountId} chưa cấu hình máy chủ SMTP`)
    }

    // Hydrate disk-offloaded attachments trước khi gửi SMTP / APPEND IMAP
    const hydratedAttachments = Array.isArray(payload.attachments)
      ? payload.attachments.map((att: any) => this.storage.hydrateAttachment(att))
      : undefined

    const smtpPort = acc?.smtpPort || payload.smtpPort || 587
    const smtpUser = acc?.smtpUsername?.trim() || acc?.username || from
    const smtpPass = creds?.smtpPassword || creds?.appPassword
    const smtpAuthType = creds?.smtpPassword ? 'password' : creds?.authType || 'password'
    const smtpClient = new NativeSmtpClient({
      host: smtpHost,
      port: smtpPort,
      tls: smtpPort === 465,
      security: acc?.smtpSecurity,
      allowSelfSignedCert: Boolean(acc?.allowSelfSignedCert),
      user: smtpUser,
      pass: smtpPass,
      accessToken: smtpAuthType === 'oauth2' ? accessToken : undefined,
      authType: smtpAuthType,
    })
    const contacts = this.storage.getContacts(payload.accountId)
    const resolver = buildSmtpResolver({
      contacts,
      knownAddresses: [from, ...(payload.to || []), ...(payload.cc || []), ...(payload.bcc || [])],
      bodyTexts: [payload.bodyText || '', payload.bodyHtml || ''].filter(Boolean),
    })
    const effectiveFrom =
      typeof payload.sendAsAlias === 'string' && payload.sendAsAlias.includes('@')
        ? payload.sendAsAlias.trim()
        : from
    const extraHeaders: Record<string, string> | undefined = payload.redirectFromEmailId
      ? {
          'Resent-From': effectiveFrom,
          'Resent-To': (payload.to || []).join(', '),
          'Resent-Date': new Date().toUTCString(),
        }
      : undefined
    await smtpClient.sendMail({
      from: effectiveFrom,
      to: payload.to,
      cc: payload.cc,
      bcc: payload.bcc,
      subject: payload.subject,
      bodyHtml: payload.bodyHtml,
      attachments: hydratedAttachments,
      priority: payload.priority,
      sensitivity: payload.sensitivity,
      replyTo: payload.replyTo,
      requestReadReceipt: Boolean(payload.requestReadReceipt),
      requestDeliveryReceipt: Boolean(payload.requestDeliveryReceipt),
      extraHeaders,
      resolver,
    })

    // Best-effort IMAP APPEND vào thư mục Sent (Gmail/M365 tự lưu Sent; chỉ append với custom IMAP)
    if (acc && acc.provider === 'custom_imap' && acc.incomingProtocol !== 'pop3') {
      try {
        const { client: imapClient } = await this.buildImapClientForAccount(acc)
        if (imapClient) {
          const sentFolderId = this.storage.resolveFolderId(acc.id, 'sent')
          const sentFolder = this.storage.getFolderById(sentFolderId)
          const targetMailbox = sentFolder?.remotePath || 'Sent'
          const emlBuffer = buildEml({
            from: { name: acc.name || effectiveFrom, address: effectiveFrom },
            to: (payload.to || []).map((a: string) => ({ name: '', address: a })),
            cc: (payload.cc || []).map((a: string) => ({ name: '', address: a })),
            subject: payload.subject || '',
            bodyText: payload.bodyText || '',
            bodyHtml: payload.bodyHtml || '',
            attachments: (hydratedAttachments || []).filter((a: any) => a?.contentBase64),
            priority: payload.priority,
            sensitivity: payload.sensitivity,
            replyTo: payload.replyTo,
            readReceiptTo: payload.requestReadReceipt ? effectiveFrom : undefined,
            deliveryReceiptTo: payload.requestDeliveryReceipt ? effectiveFrom : undefined,
            extraHeaders,
          })
          await imapClient.appendMessage(targetMailbox, emlBuffer, ['\\Seen'])
        }
      } catch {
        // Best-effort: gửi SMTP đã thành công, không fail tác vụ chỉ vì server không nhận APPEND Sent
      }
    }

    this.storage.markOpCompleted(op.id)
    this.storage.markEmailSendStatus(op.emailId, 'sent')
  }

  /**
   * Trả cấu hình đăng nhập IMAP (kèm tự refresh OAuth2 token nếu là Microsoft 365 / Gmail)
   * dùng cho `ExchangeImapMigrator` khi nguồn hoặc đích là tài khoản đã lưu trong VuaOffice.
   */
  async resolveAccountImapConfig(accountId: string): Promise<ImapAuthOptions | null> {
    const acc = this.storage.getAccounts().find((a) => a.id === accountId)
    if (!acc) return null
    const { creds, accessToken, oauthError } = await this.resolveFreshAccessToken(
      acc.id,
      acc.provider || 'custom_imap',
      acc.email,
    )
    if (oauthError) {
      throw new Error(oauthError)
    }
    const host =
      acc.imapHost ||
      (acc.provider === 'google'
        ? 'imap.gmail.com'
        : acc.provider === 'microsoft'
          ? 'outlook.office365.com'
          : '')
    if (!host) return null
    const port = acc.imapPort || 993
    return {
      host,
      port,
      tls: port === 993,
      security: acc.incomingSecurity,
      allowSelfSignedCert: Boolean(acc.allowSelfSignedCert),
      user: acc.username || acc.email,
      pass: creds?.appPassword,
      accessToken,
      authType: creds?.authType || (accessToken ? 'oauth2' : 'password'),
    }
  }

  async flushEmailSendNow(emailId: string): Promise<{ sent: boolean; error?: string }> {
    if (this.isWorkOffline()) {
      return {
        sent: false,
        error: 'Đang ở chế độ Ngoại tuyến — thư đã được lưu trong Hộp thư đi và sẽ gửi khi trực tuyến',
      }
    }
    const op = this.storage
      .getPendingOps()
      .find((o) => o.opType === 'send_draft' && o.emailId === emailId)
    if (!op) return { sent: false, error: 'Không tìm thấy tác vụ gửi trong hàng đợi' }
    this.emitProgress({
      phase: 'sending',
      message: 'Đang gửi thư qua SMTP...',
      pendingOpsCount: this.storage.getPendingOpsCount(),
    })
    try {
      await this.executeSendOp(op)
      this.lastError = null
      this.emitProgress({
        phase: 'completed',
        message: 'Đã gửi thư thành công',
        pendingOpsCount: this.storage.getPendingOpsCount(),
      })
      return { sent: true }
    } catch (err: any) {
      const msg = err?.message || 'Gửi thư qua SMTP thất bại'
      this.lastError = msg
      const isPermanent = /chưa cấu hình máy chủ SMTP|\b5\d\d\b/i.test(msg)
      this.storage.recordOpFailure(op.id, msg, isPermanent ? 1 : 5)
      this.storage.markEmailSendStatus(emailId, 'failed', msg)
      this.emitProgress({
        phase: 'error',
        message: `Gửi thư thất bại: ${msg}`,
        pendingOpsCount: this.storage.getPendingOpsCount(),
      })
      return { sent: false, error: msg }
    }
  }

  async retrySendEmail(emailId: string): Promise<{ sent: boolean; error?: string }> {
    const ok = this.storage.requeueFailedSend(emailId)
    if (!ok) return { sent: false, error: 'Không tìm thấy thư cần gửi lại trong Hộp thư đi' }
    return this.flushEmailSendNow(emailId)
  }

  private async executeImapSyncOp(op: {
    id: string
    opType: string
    emailId: string
    payloadJson: string
  }): Promise<void> {
    const payload = JSON.parse(op.payloadJson || '{}')
    const accountId = String(payload.accountId || '')
    if (!accountId) {
      this.storage.markOpCompleted(op.id)
      return
    }
    const acc = this.storage.getAccounts().find((a) => a.id === accountId)
    const { client } = acc ? await this.buildImapClientForAccount(acc) : { client: null }
    if (!client) {
      // Tài khoản POP3 hoặc demo chưa cấu hình IMAP → đánh dấu xong để không kẹt hàng đợi
      this.storage.markOpCompleted(op.id)
      return
    }

    switch (op.opType) {
      case 'imap_flags': {
        const mailbox = String(payload.mailbox || 'INBOX')
        const imapUid = Number(payload.imapUid)
        if (Number.isFinite(imapUid) && imapUid > 0) {
          const addFlags = Array.isArray(payload.addFlags) ? payload.addFlags : []
          const removeFlags = Array.isArray(payload.removeFlags) ? payload.removeFlags : []
          if (addFlags.length > 0) {
            await client.uidStoreFlags(mailbox, imapUid, addFlags, '+')
          }
          if (removeFlags.length > 0) {
            await client.uidStoreFlags(mailbox, imapUid, removeFlags, '-')
          }
        }
        break
      }
      case 'imap_move': {
        const fromMailbox = String(payload.fromMailbox || 'INBOX')
        const toMailbox = String(payload.toMailbox || '')
        const imapUid = Number(payload.imapUid)
        if (toMailbox && Number.isFinite(imapUid) && imapUid > 0 && fromMailbox !== toMailbox) {
          await client.uidMoveMessage(fromMailbox, imapUid, toMailbox)
        }
        break
      }
      case 'imap_expunge': {
        const mailbox = String(payload.mailbox || 'INBOX')
        const imapUid = Number(payload.imapUid)
        if (Number.isFinite(imapUid) && imapUid > 0) {
          await client.uidExpungeMessage(mailbox, imapUid)
        }
        break
      }
      case 'imap_folder_create': {
        const remotePath = String(payload.remotePath || payload.name || '')
        if (remotePath) {
          await client.createMailbox(remotePath)
          if (payload.folderId) {
            this.storage.setFolderRemotePath(String(payload.folderId), remotePath)
          }
        }
        break
      }
      case 'imap_folder_rename': {
        const oldPath = String(payload.oldRemotePath || '')
        const newPath = String(payload.newRemotePath || '')
        if (oldPath && newPath && oldPath !== newPath) {
          await client.renameMailbox(oldPath, newPath)
          if (payload.folderId) {
            this.storage.setFolderRemotePath(String(payload.folderId), newPath)
          }
        }
        break
      }
      case 'imap_folder_delete': {
        const remotePath = String(payload.remotePath || '')
        if (remotePath) {
          await client.deleteMailbox(remotePath)
        }
        break
      }
      case 'imap_folder_subscribe': {
        const remotePath = String(payload.remotePath || '')
        if (remotePath) {
          await client.subscribeMailbox(remotePath, Boolean(payload.subscribed))
        }
        break
      }
      default:
        break
    }

    this.storage.markOpCompleted(op.id)
  }

  private async flushPendingOps(): Promise<{ lastError: string | null }> {
    const pendingOps = this.storage.getPendingOps()
    let lastError: string | null = null
    for (const op of pendingOps) {
      try {
        if (op.opType === 'send_draft') {
          const payload = JSON.parse(op.payloadJson)
          if (payload.scheduledAtIso) {
            const dueMs = Date.parse(payload.scheduledAtIso)
            if (Number.isFinite(dueMs) && dueMs > Date.now()) {
              continue
            }
          }
          await this.executeSendOp(op)
        } else if (op.opType.startsWith('imap_')) {
          await this.executeImapSyncOp(op)
        } else {
          this.storage.markOpCompleted(op.id)
        }
      } catch (err: any) {
        const msg = err?.message || 'Lỗi xử lý hàng đợi đồng bộ'
        lastError = msg
        const isPermanent = /chưa cấu hình máy chủ SMTP|\b5\d\d\b|NONEXISTENT|ALREADYEXISTS/i.test(msg)
        this.storage.recordOpFailure(op.id, msg, isPermanent ? 1 : 5)
        if (op.opType === 'send_draft') {
          this.storage.markEmailSendStatus(op.emailId, 'failed', msg)
        }
      }
    }
    return { lastError }
  }

  async loadOlderMessages(folderId: string, limit = 50): Promise<LoadOlderMessagesResult> {
    if (this.isWorkOffline()) {
      return {
        loadedCount: 0,
        hasMore: true,
        error: 'Đang ở chế độ Ngoại tuyến — không thể tải thêm thư cũ từ máy chủ',
      }
    }
    const folder = this.storage.getFolderById(folderId)
    if (!folder) {
      return { loadedCount: 0, hasMore: false, error: 'Không tìm thấy thư mục cần tải' }
    }
    const acc = this.storage.getAccounts().find((a) => a.id === folder.accountId)
    const { client } = acc ? await this.buildImapClientForAccount(acc) : { client: null }
    if (!client) {
      return {
        loadedCount: 0,
        hasMore: false,
        error: 'Tài khoản này chưa cấu hình kết nối IMAP để tải thêm thư cũ',
      }
    }
    const mailbox =
      folder.remotePath ||
      (folder.kind === 'inbox'
        ? 'INBOX'
        : folder.kind === 'sent'
          ? 'Sent'
          : folder.kind === 'drafts'
            ? 'Drafts'
            : folder.kind === 'trash'
              ? 'Trash'
              : folder.kind === 'junk'
                ? 'Junk'
                : folder.kind === 'archive'
                  ? 'Archive'
                  : folder.name)
    const oldestInfo = this.storage.getOldestImapUid(folder.accountId, folderId)
    try {
      const res = await client.fetchOlderMessages(
        oldestInfo?.mailbox || mailbox,
        oldestInfo?.oldestUid,
        limit,
      )
      let inserted = 0
      for (const item of res.items) {
        if (this.storage.hasEmailInAccount(folder.accountId, item.uid)) continue
        this.storage.insertEmailDirectly({
          id: item.uid,
          accountId: folder.accountId,
          folderId,
          senderName: item.fromName || item.from.split('@')[0],
          senderEmail: item.from,
          recipientEmails:
            item.recipientEmails && item.recipientEmails.length > 0
              ? item.recipientEmails
              : [item.to],
          ccEmails: item.ccEmails,
          subject: item.subject,
          snippet: item.snippet,
          dateIso: item.dateIso,
          isRead: Boolean(item.isRead),
          isStarred: false,
          category: 'focused',
          bodyHtml: item.bodyHtml || `<p>${item.snippet}</p>`,
          plainText: item.plainText || item.snippet,
          rawHeaders: item.rawHeaders,
          listUnsubscribe: item.listUnsubscribe,
          readReceiptTo: item.readReceiptTo,
          hasAttachments: item.hasAttachments,
          attachments: item.attachments,
          imapUid: item.imapUid,
          imapMailbox: item.imapMailbox || mailbox,
          sizeBytes: item.sizeBytes,
        })
        inserted++
      }
      return {
        loadedCount: inserted,
        hasMore: res.hasMore,
        oldestUid: res.oldestUid,
      }
    } catch (err: any) {
      return {
        loadedCount: 0,
        hasMore: false,
        error: err?.message || 'Không thể tải thêm thư cũ từ máy chủ IMAP',
      }
    }
  }

  async getAccountQuota(accountId: string): Promise<ImapQuotaInfo | null> {
    if (this.isWorkOffline()) return null
    const acc = this.storage.getAccounts().find((a) => a.id === accountId)
    const { client } = acc ? await this.buildImapClientForAccount(acc) : { client: null }
    if (!client) return null
    try {
      const q = await client.getQuotaRoot('INBOX')
      if (!q) return null
      return {
        accountId,
        mailbox: 'INBOX',
        usedBytes: q.usedBytes,
        limitBytes: q.limitBytes,
        percent: q.percent,
        source: 'imap_quota',
        updatedAtIso: new Date().toISOString(),
      }
    } catch {
      return null
    }
  }

  async syncContacts(accountId?: string): Promise<SyncContactsResult> {
    let syncedCount = this.storage.syncContactsFromEmails(accountId)

    const targetAccounts = this.storage
      .getAccounts()
      .filter((acc) => !accountId || accountId === 'all_accounts' || acc.id === accountId)

    for (const acc of targetAccounts) {
      if (acc.provider !== 'google' && acc.provider !== 'microsoft') continue
      try {
        const { accessToken } = await this.resolveFreshAccessToken(acc.id, acc.provider, acc.email)
        if (!accessToken) continue
        const cloudItems =
          acc.provider === 'google'
            ? await this.fetchGoogleContactsBestEffort(accessToken)
            : await this.fetchMicrosoftContactsBestEffort(accessToken)
        if (cloudItems.length > 0) {
          syncedCount += this.storage.mergeExternalContacts(acc.id, cloudItems, acc.provider)
        }
      } catch {
        // Best-effort: giữ nguyên danh bạ đồng bộ từ lịch sử email nếu OAuth token không có quyền Contacts
      }
    }

    return {
      syncedCount,
      contacts: this.storage.getContacts(accountId),
    }
  }

  private async fetchGoogleContactsBestEffort(
    accessToken: string,
  ): Promise<Array<Partial<ContactInfo> & { email: string }>> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const res = await fetch(
        'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=200',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        },
      )
      if (!res.ok) return []
      const data: any = await res.json()
      const out: Array<Partial<ContactInfo> & { email: string }> = []
      for (const person of data?.connections || []) {
        const email = person?.emailAddresses?.[0]?.value
        if (!email) continue
        const org = person?.organizations?.[0]
        out.push({
          email,
          name: person?.names?.[0]?.displayName,
          phone: person?.phoneNumbers?.[0]?.value,
          company: org?.name,
          jobTitle: org?.title,
          department: org?.department,
        })
      }
      return out
    } catch {
      return []
    } finally {
      clearTimeout(timer)
    }
  }

  private async fetchMicrosoftContactsBestEffort(
    accessToken: string,
  ): Promise<Array<Partial<ContactInfo> & { email: string }>> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const res = await fetch(
        'https://graph.microsoft.com/v1.0/me/contacts?$top=200&$select=displayName,emailAddresses,businessPhones,mobilePhone,companyName,jobTitle,department',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        },
      )
      if (!res.ok) return []
      const data: any = await res.json()
      const out: Array<Partial<ContactInfo> & { email: string }> = []
      for (const person of data?.value || []) {
        const email = person?.emailAddresses?.[0]?.address
        if (!email) continue
        out.push({
          email,
          name: person?.displayName || person?.emailAddresses?.[0]?.name,
          phone: person?.mobilePhone || person?.businessPhones?.[0],
          company: person?.companyName,
          jobTitle: person?.jobTitle,
          department: person?.department,
        })
      }
      return out
    } catch {
      return []
    } finally {
      clearTimeout(timer)
    }
  }

  async syncCalendarFeed(feedId: string): Promise<{ importedCount: number; error?: string }> {
    const feed = this.storage.getCalendarFeeds().find((f) => f.id === feedId)
    if (!feed) return { importedCount: 0, error: 'Không tìm thấy lịch đăng ký' }
    if (!/^https?:\/\//i.test(feed.url)) {
      const err = 'URL lịch iCal phải bắt đầu bằng http:// hoặc https://'
      this.storage.updateCalendarFeedSync(feedId, new Date().toISOString(), err)
      return { importedCount: 0, error: err }
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    try {
      const res = await fetch(feed.url, { signal: controller.signal })
      if (!res.ok) {
        const err = `Máy chủ trả về lỗi HTTP ${res.status}`
        this.storage.updateCalendarFeedSync(feedId, new Date().toISOString(), err)
        return { importedCount: 0, error: err }
      }
      const icsText = await res.text()
      const events = this.storage.importIcsText(icsText, {
        accountId: feed.accountId,
        feedId: feed.id,
        calendarName: feed.name,
      })
      this.storage.updateCalendarFeedSync(feedId, new Date().toISOString(), undefined)
      return { importedCount: events.length }
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải tệp lịch iCal (.ics)'
      this.storage.updateCalendarFeedSync(feedId, new Date().toISOString(), msg)
      return { importedCount: 0, error: msg }
    } finally {
      clearTimeout(timer)
    }
  }

  async syncCalendarFeeds(): Promise<{ syncedCount: number; errors: string[] }> {
    const feeds = this.storage.getCalendarFeeds().filter((f) => f.enabled)
    let syncedCount = 0
    const errors: string[] = []
    for (const feed of feeds) {
      const res = await this.syncCalendarFeed(feed.id)
      syncedCount += res.importedCount
      if (res.error) errors.push(`${feed.name}: ${res.error}`)
    }
    return { syncedCount, errors }
  }

  async unsubscribeEmail(
    emailId: string,
  ): Promise<{ ok: boolean; method?: 'http' | 'mailto'; message?: string; error?: string }> {
    const email = this.storage.getEmailById(emailId)
    if (!email?.listUnsubscribe) {
      return { ok: false, error: 'Thư này không hỗ trợ tiêu đề List-Unsubscribe' }
    }
    const { httpUrl, mailto } = email.listUnsubscribe
    if (httpUrl && /^https?:\/\//i.test(httpUrl)) {
      try {
        const electronShell = getElectronShell()
        if (electronShell && typeof electronShell.openExternal === 'function') {
          await electronShell.openExternal(httpUrl)
        }
        return {
          ok: true,
          method: 'http',
          message: 'Đã mở trang hủy đăng ký trên trình duyệt.',
        }
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Không thể mở liên kết hủy đăng ký' }
      }
    }
    if (mailto) {
      try {
        const parsed = new URL(`mailto:${mailto}`)
        const toAddr = decodeURIComponent(parsed.pathname).trim()
        const subject = parsed.searchParams.get('subject') || 'Unsubscribe'
        const body = parsed.searchParams.get('body') || 'Please unsubscribe me from this mailing list.'
        if (!toAddr) return { ok: false, error: 'Địa chỉ mailto hủy đăng ký không hợp lệ' }
        const queued = this.storage.sendEmail({
          accountId: email.accountId,
          to: [toAddr],
          subject,
          bodyHtml: `<p>${body}</p>`,
        })
        if (queued.emailId) {
          await this.flushEmailSendNow(queued.emailId)
        }
        return {
          ok: true,
          method: 'mailto',
          message: `Đã gửi yêu cầu hủy đăng ký tới ${toAddr}.`,
        }
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Không thể gửi email hủy đăng ký' }
      }
    }
    return { ok: false, error: 'Không tìm thấy phương thức hủy đăng ký hợp lệ' }
  }

  getStatus(syncedCount?: number): SyncStatus {
    return {
      isSyncing: this.isSyncing,
      lastSyncTimeIso: this.lastSyncTime ? new Date(this.lastSyncTime).toISOString() : null,
      syncedCount: syncedCount ?? this.lastSyncedCount,
      pendingOpsCount: this.storage.getPendingOpsCount(),
      error: this.lastError,
      workOffline: this.isWorkOffline(),
      idleActiveAccounts: Array.from(this.idleHandles.keys()),
    }
  }
}
