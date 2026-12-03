import type { SQLiteMailStorage } from '../db/sqlite-storage'
import { NativeImapClient, NativePop3Client, NativeSmtpClient } from './mail-protocol-client'
import type { TokenStore } from '../auth/token-store'
import { OAuthClient } from '../auth/oauth-client'
import type { TestAccountConnectionInput, TestAccountConnectionResult } from '../../shared/types'

export interface SyncStatus {
  isSyncing: boolean
  lastSyncTimeIso: string | null
  syncedCount: number
  pendingOpsCount: number
  error: string | null
}

/**
 * Outlook-style Sync Orchestrator
 * - Manages scheduled folder sync
 * - Flushes pending OpQueue operations (marks, deletes, sends)
 * - Uses TokenStore credentials and auto-refreshes OAuth2 access tokens
 */
export class MailSyncOrchestrator {
  private isSyncing = false
  private lastSyncTime: number | null = null
  private lastSyncedCount = 0
  private lastError: string | null = null
  private syncTimer: NodeJS.Timeout | null = null

  constructor(
    private storage: SQLiteMailStorage,
    private tokenStore: TokenStore,
  ) {}

  startSyncLoop(intervalMs = 60000): void {
    if (this.syncTimer) clearInterval(this.syncTimer)
    this.syncAllAccounts().catch(() => {})
    this.syncTimer = setInterval(() => {
      this.syncAllAccounts().catch(() => {})
    }, intervalMs)
  }

  stopSyncLoop(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer)
      this.syncTimer = null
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

    const incomingRes = usePop3
      ? await new NativePop3Client({
          host: inHost,
          port: inPort,
          tls: inPort === 995,
          user,
          pass,
          accessToken,
          authType,
        }).testConnection()
      : await new NativeImapClient({
          host: inHost,
          port: inPort,
          tls: inPort === 993,
          user,
          pass,
          accessToken,
          authType,
        }).testConnection()

    let outgoingRes: { ok: boolean; message: string } | undefined
    const smtpHost = input.smtpHost?.trim()
    if (smtpHost) {
      const smtpPort = Number(input.smtpPort) || 587
      const res = await new NativeSmtpClient({
        host: smtpHost,
        port: smtpPort,
        tls: smtpPort === 465,
        user,
        pass,
        accessToken,
        authType,
      }).testConnection()
      outgoingRes = { ok: res.ok, message: res.message }
    }

    return {
      ok: incomingRes.ok && (!outgoingRes || outgoingRes.ok),
      incoming: { ok: incomingRes.ok, message: incomingRes.message },
      outgoing: outgoingRes,
    }
  }

  async syncAllAccounts(): Promise<SyncStatus> {
    if (this.isSyncing) {
      return this.getStatus()
    }

    this.isSyncing = true
    let syncedCount = 0
    let lastError: string | null = null

    try {
      // 1. Flush offline pending operations
      const flushRes = await this.flushPendingOps()
      if (flushRes.lastError) {
        lastError = flushRes.lastError
      }

      // 2. Fetch new emails for all configured accounts
      const accounts = this.storage.getAccounts()
      for (const acc of accounts) {
        const creds = this.tokenStore.getCredentials(acc.id)
        let activeAccessToken = creds?.accessToken

        // Auto-refresh token if expired (or within 5 mins of expiry)
        if (creds?.authType === 'oauth2' && creds.refreshToken) {
          const oauthProvider =
            creds.oauthProvider ??
            (acc.provider === 'google' || acc.provider === 'microsoft' ? acc.provider : null)
          const now = Date.now()
          if (
            oauthProvider &&
            (!creds.tokenExpiryEpochMs || creds.tokenExpiryEpochMs - now < 300000)
          ) {
            const refreshRes = await OAuthClient.refreshAccessToken(
              oauthProvider,
              creds.refreshToken,
            )
            if (refreshRes.success && refreshRes.accessToken) {
              activeAccessToken = refreshRes.accessToken
              this.tokenStore.setCredentials(acc.id, {
                ...creds,
                accessToken: refreshRes.accessToken,
                refreshToken: refreshRes.refreshToken ?? creds.refreshToken,
                tokenExpiryEpochMs: Date.now() + (refreshRes.expiresIn || 3600) * 1000,
              })
            } else if (refreshRes.isPermanent) {
              this.tokenStore.setCredentials(acc.id, {
                ...creds,
                accessToken: undefined,
                tokenExpiryEpochMs: 0,
              })
              lastError = `Tài khoản ${acc.email} cần đăng nhập lại (phiên đã hết hạn)`
              continue
            }
          }
        }

        // Bỏ qua tài khoản demo mặc định chưa cấu hình mật khẩu/host để không làm nhiễu trạng thái lỗi của tài khoản thật
        const hasCredential = Boolean(creds?.appPassword || activeAccessToken)
        if (!hasCredential) {
          const isSeededDemo =
            (acc.id === 'acc_primary' || acc.id === 'acc_secondary') && !acc.imapHost
          if (!isSeededDemo) {
            lastError = `Tài khoản ${acc.email} chưa có mật khẩu hoặc token xác thực`
          }
          continue
        }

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
        }
        const client = usePop3
          ? new NativePop3Client({ ...authOptions, port: incomingPort, tls: incomingPort === 995 })
          : new NativeImapClient({ ...authOptions, port: incomingPort, tls: incomingPort === 993 })

        try {
          const fetched = usePop3
            ? await (client as NativePop3Client).connectAndFetchRecent(25)
            : await (client as NativeImapClient).connectAndFetchRecent('INBOX', 25)
          const inboxFolderId = this.storage.resolveFolderId(acc.id, 'inbox')
          const knownUids = new Set(this.storage.getEmails(inboxFolderId).map((e) => e.id))
          for (const item of fetched) {
            if (!knownUids.has(item.uid)) {
              knownUids.add(item.uid)
              this.storage.insertEmailDirectly({
                id: item.uid,
                accountId: acc.id,
                folderId: inboxFolderId,
                senderName: item.fromName || item.from.split('@')[0],
                senderEmail: item.from,
                recipientEmails: [item.to],
                subject: item.subject,
                snippet: item.snippet,
                dateIso: item.dateIso,
                isRead: false,
                isStarred: false,
                category: 'focused',
                bodyHtml: item.bodyHtml || `<p>${item.snippet}</p>`,
                plainText: item.plainText || item.snippet,
                hasAttachments: item.hasAttachments,
                attachments: item.attachments,
              })
              syncedCount++
            }
          }
        } catch (err: any) {
          lastError = err?.message || 'Sync failed for account ' + acc.email
        }
      }

      this.lastSyncTime = Date.now()
      this.lastSyncedCount = syncedCount
      this.lastError = lastError
    } catch (err: any) {
      lastError = err?.message || 'Lỗi vòng lặp đồng bộ'
      this.lastError = lastError
    } finally {
      this.isSyncing = false
    }

    return {
      isSyncing: false,
      lastSyncTimeIso: this.lastSyncTime ? new Date(this.lastSyncTime).toISOString() : null,
      syncedCount,
      pendingOpsCount: this.storage.getPendingOpsCount(),
      error: lastError,
    }
  }

  private async executeSendOp(op: { id: string; payloadJson: string }): Promise<void> {
    const payload = JSON.parse(op.payloadJson)
    const acc = this.storage.getAccounts().find((a) => a.id === payload.accountId)
    const creds = this.tokenStore.getCredentials(payload.accountId)

    const smtpHost =
      acc?.smtpHost ||
      payload.smtpHost ||
      (acc?.provider === 'google'
        ? 'smtp.gmail.com'
        : acc?.provider === 'microsoft'
          ? 'smtp.office365.com'
          : undefined)

    const from = acc?.email || payload.from
    if (!smtpHost) {
      throw new Error(`Tài khoản ${from || payload.accountId} chưa cấu hình máy chủ SMTP`)
    }

    const smtpPort = acc?.smtpPort || payload.smtpPort || 587
    const smtpClient = new NativeSmtpClient({
      host: smtpHost,
      port: smtpPort,
      tls: smtpPort === 465,
      user: acc?.username || from,
      pass: creds?.appPassword,
      accessToken: creds?.accessToken,
      authType: creds?.authType || 'password',
    })
    await smtpClient.sendMail({
      from,
      to: payload.to,
      cc: payload.cc,
      bcc: payload.bcc,
      subject: payload.subject,
      bodyHtml: payload.bodyHtml,
      attachments: payload.attachments,
    })
    this.storage.markOpCompleted(op.id)
  }

  async flushEmailSendNow(emailId: string): Promise<{ sent: boolean; error?: string }> {
    const op = this.storage
      .getPendingOps()
      .find((o) => o.opType === 'send_draft' && o.emailId === emailId)
    if (!op) return { sent: false, error: 'Không tìm thấy tác vụ gửi trong hàng đợi' }
    try {
      await this.executeSendOp(op)
      this.lastError = null
      return { sent: true }
    } catch (err: any) {
      const msg = err?.message || 'Gửi thư qua SMTP thất bại'
      this.lastError = msg
      return { sent: false, error: msg }
    }
  }

  private async flushPendingOps(): Promise<{ lastError: string | null }> {
    const pendingOps = this.storage.getPendingOps()
    let lastError: string | null = null
    for (const op of pendingOps) {
      try {
        if (op.opType === 'send_draft') {
          await this.executeSendOp(op)
        } else {
          this.storage.markOpCompleted(op.id)
        }
      } catch (err: any) {
        lastError = err?.message || 'Lỗi xử lý hàng đợi gửi thư'
      }
    }
    return { lastError }
  }

  getStatus(syncedCount?: number): SyncStatus {
    return {
      isSyncing: this.isSyncing,
      lastSyncTimeIso: this.lastSyncTime ? new Date(this.lastSyncTime).toISOString() : null,
      syncedCount: syncedCount ?? this.lastSyncedCount,
      pendingOpsCount: this.storage.getPendingOpsCount(),
      error: this.lastError,
    }
  }
}
