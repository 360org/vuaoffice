import { ipcMain, app, shell, dialog, BrowserWindow, nativeImage } from 'electron'
import { basename, extname, join } from 'node:path'
import { existsSync, writeFileSync, copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { VUA_MAIL_IPC } from '../../shared/ipc-events'
import { AsyncMailStorage } from '../db/async-storage'
import { MailSyncOrchestrator } from '../network/mail-sync-orchestrator'
import { ExchangeImapMigrator } from '../network/exchange-imap-migrator'
import { OAuthClient } from '../auth/oauth-client'
import { TokenStore } from '../auth/token-store'
import { buildIcsReply } from '../utils/mail-intelligence'
import { createZipBuffer } from '../utils/zip-archive'
import { PstContainerReader } from '@genoffice/mail-engine'
import {
  buildEmlTemplate,
  buildMbox,
  parseEmlTemplate,
  parseMbox,
  parseOlmArchive,
} from '@genoffice/mail-engine/mbox'
import {
  buildIcsMeetingPayload,
  parseContactsCsv,
  parseVcard,
  serializeContactsCsv,
  serializeVcards,
} from '../../shared/mail-batch23-utils'
import {
  autodiscoverMailServer,
  searchOdooOrgDirectory,
  syncCalDavTwoWay,
  syncCardDavTwoWay,
  verifySmimeAttachmentNode,
} from '../network/mail-autodiscover-dav'
import { inspectSmimeAttachments } from '../../shared/mail-batch24-utils'
import type {
  ContactInfo,
  EmailAttachment,
  EmailAccount,
  EmailMessage,
  EmailMetaPatch,
  ExchangeMigrationConfig,
  ImapEndpointConfig,
  MeetingRsvpRequest,
} from '../../shared/types'

const MAX_MAIL_ATTACHMENT_BYTES = 25 * 1024 * 1024

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.md': 'text/markdown',
  '.html': 'text/html',
  '.zip': 'application/zip',
}

// Minimal valid blank OpenXML DOCX Base64 (ISO/IEC 29500 compliant)
const VALID_BLANK_DOCX_BASE64 =
  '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'

// Valid minimal single-page PDF (ISO 32000-1 / PDF 1.7 compliant)
const VALID_SAMPLE_PDF_BASE64 =
  'JVBERi0xLjcKJYGBgYEKCjcgMCBvYmoKPDwKL0ZpbHRlciAvRmxhdGVEZWNvZGUKL0xlbmd0aCA0MjkKPj4Kc3RyZWFtCnicjZLLat1ADIb38xSzLiTRaHSZgZKFfWy66CbgFyhtElISSkrp8/fX2FkcegLB2EaXGX2/pNc0bYkyXYvj0/Lvx3Tz5f757/2fp+/frqZfzz+unHqTRt56Li1vD4klb19TyTiWS1bK3ihvL+mzmqoUWcXwdKmiTHKCp8vMxCdY0/A15BTEG5PCgbjKMqItsm/z9jNtn9Kypbv0OgivOb+954jdha2xWsuFL9PpQSdWrDPZbN3UwWEMz4p/3f8uttpiDs+EDAmPK2Jgc7Oy+/FtyCs4BX4Pqxy5HDfv2bXwUglvqXRBz8A7V8JE1Eh7s1zKZSVlVxJ3o3NVi0ALqDWsoPdQ5GGLhhLwLIO4BnNMA3pmZHbGXOCtOIPM4GfDLXGqmw0d8IlB6YxxqrNXXj6mpKPlUYL8PSXWDyUcSuSEehXsq4PHLGgEXOCcYa82gYzQZQ613ndWsM1gP+ixeT1Ue8NE9G0S0KcfpUY91hqNepfaD+o6+i9BHTsQvXWC3Iaa2HLUbbE1Yz/+27rYE3DXEQsfHbtz7J5a7JygD2MO9ZiuHpM+V/MPXFLPmwplbmRzdHJlYW0KZW5kb2JqCgo4IDAgb2JqCjw8Ci9GaWx0ZXIgL0ZsYXRlRGVjb2RlCi9UeXBlIC9PYmpTdG0KL04gNgovRmlyc3QgMzIKL0xlbmd0aCA0MjEKPj4Kc3RyZWFtCnic1VNNa9wwEL3rV8yxPSSSZX2WZWG/3EIIDUmgpaUHxxaLyyIVW1uSf58Ze5NlE0Kgt2IGa+a9kUZvRgUIkKAUlGAdKNClBA2uVGDAywJmM8ZvH/4E4Ff1NgyMX3TtAD+RKeAafjG+SvuYoWDzOTtyV3Wud2nLpiQoiPzEuOpTu29CD7NqU1VCWCGEUWhGCLnG/wrNo0n0EZMO12hWHQxjthSiXCBWTWbslEP4yNWH/A3+kWuIs564yk3+87l01mbaQ75Xj58zfpnadZ0DfFh/kkIa4WRZEGx+fEQ5+lDn9P9ebqy/S/HNG570mdpLTe4DzcDYZX4dhrTvG2w78aqECC2+hN3fkLumPlumXXtmhXdYrHUex23MOxK8VdI4qY3DIXyBkWhOaO/Ma8yjMsp4KexrzGordVma5zy8B//+9e53aMb6yN3c5883mS4+BSh2GdquXqZ7HHmBn/b6XDpwqjjHynH8FzGmTA9ifAoxoxDk2cPzOFGLtGD8Zn+XR5eCBePLegijSi8kwnpik9ouboF/6+IiDt1T4B+3fWfHR4gTAwoKZW5kc3RyZWFtCmVuZG9iagoKOSAwIG9iago8PAovU2l6ZSAxMAovUm9vdCAyIDAgUgovSW5mbyAzIDAgUgovRmlsdGVyIC9GbGF0ZURlY29kZQovVHlwZSAvWFJlZgovTGVuZ3RoIDQxCi9XIFsgMSAyIDIgXQovSW5kZXggWyAwIDEwIF0KPj4Kc3RyZWFtCnicFckxEgAgCASxBdGhlP8/FrgmTYBuJ0GYcHFEiGt8dt4SBQNm2gJ6CmVuZHN0cmVhbQplbmRvYmoKCnN0YXJ0eHJlZgoxMDQxCiUlRU9G'

// Chỉ các định dạng tài liệu văn phòng mà Shell VuaOffice mở được mới đi qua openDocRouter;
// ảnh (.png/.jpg/.gif/.webp/...) và tệp khác mở trực tiếp bằng trình xem gốc của hệ điều hành
// để tránh thông báo "Tệp .png không được hỗ trợ".
const VUAOFFICE_DOC_EXTS = new Set([
  '.docx',
  '.doc',
  '.odt',
  '.rtf',
  '.xlsx',
  '.xls',
  '.csv',
  '.ods',
  '.pptx',
  '.ppt',
  '.odp',
  '.pdf',
  '.md',
  '.markdown',
  '.html',
  '.htm',
])

function sanitizeAttachmentName(filename: string): string {
  const base = basename(String(filename || '').trim())
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_')
    .replace(/^\.+/, '')
    .trim()
  return base || 'attachment.bin'
}

function decodeAttachmentBuffer(attachment: EmailAttachment): Buffer | null {
  const raw = attachment?.contentBase64
  if (typeof raw !== 'string') return null
  const clean = raw.replace(/\s+/g, '')
  if (!clean) return null
  try {
    const buf = Buffer.from(clean, 'base64')
    return buf.length > 0 ? buf : null
  } catch {
    return null
  }
}

function writeAttachmentBytes(attachment: EmailAttachment, targetPath: string): boolean {
  const realBytes = decodeAttachmentBuffer(attachment)
  if (realBytes) {
    writeFileSync(targetPath, realBytes)
    return true
  }

  // Fallback chỉ dùng cho tệp mẫu demo seeded chưa có contentBase64
  const lowerName = targetPath.toLowerCase()
  if (lowerName.endsWith('.docx')) {
    const sampleDocx = join(__dirname, '../../../../fixtures/generated/kitchen-sink.docx')
    if (existsSync(sampleDocx)) {
      copyFileSync(sampleDocx, targetPath)
    } else {
      writeFileSync(targetPath, Buffer.from(VALID_BLANK_DOCX_BASE64, 'base64'))
    }
    return true
  }
  if (lowerName.endsWith('.xlsx')) {
    const sampleXlsx = join(__dirname, '../../../../fixtures/generated/sample.xlsx')
    if (existsSync(sampleXlsx)) {
      copyFileSync(sampleXlsx, targetPath)
      return true
    }
    return false
  }
  if (lowerName.endsWith('.pptx')) {
    const samplePptx = join(__dirname, '../../../../fixtures/generated/sample.pptx')
    if (existsSync(samplePptx)) {
      copyFileSync(samplePptx, targetPath)
      return true
    }
    return false
  }
  if (lowerName.endsWith('.pdf')) {
    const samplePdf = join(__dirname, '../../../../fixtures/generated/sample.pdf')
    if (existsSync(samplePdf)) {
      copyFileSync(samplePdf, targetPath)
    } else {
      writeFileSync(targetPath, Buffer.from(VALID_SAMPLE_PDF_BASE64, 'base64'))
    }
    return true
  }
  return false
}

export function registerMailIpc(
  storage: AsyncMailStorage,
  syncOrchestrator: MailSyncOrchestrator,
  tokenStore: TokenStore,
  openDocRouter?: (filePath: string) => boolean,
  openEmailPopoutWindow?: (emailId: string, title: string) => Promise<boolean>,
): void {
  const exchangeMigrator = new ExchangeImapMigrator(storage, syncOrchestrator)

  ipcMain.handle(VUA_MAIL_IPC.GET_ACCOUNTS, async () => {
    return storage.getAccounts()
  })

  ipcMain.handle(VUA_MAIL_IPC.ADD_ACCOUNT, async (_evt, account) => {
    const created = await storage.addAccount(account)
    if (account.password || account.smtpPassword) {
      tokenStore.setCredentials(created.id, {
        ...(account.password ? { appPassword: String(account.password).trim() } : {}),
        ...(account.smtpPassword ? { smtpPassword: String(account.smtpPassword).trim() } : {}),
        authType: 'password',
      })
    }
    syncOrchestrator.syncAllAccounts().catch(() => {})
    return created
  })

  ipcMain.handle(VUA_MAIL_IPC.UPDATE_ACCOUNT, async (_evt, accountId: string, patch) => {
    const prevAcc = (await storage.getAccounts()).find((a) => a.id === accountId)
    const updated = await storage.updateAccount(accountId, patch)
    if (!updated) return null

    const serverSwitched = Boolean(
      prevAcc &&
        ((patch.provider && patch.provider !== prevAcc.provider) ||
          (patch.imapHost &&
            patch.imapHost.trim().toLowerCase() !== (prevAcc.imapHost || '').trim().toLowerCase()) ||
          (patch.smtpHost &&
            patch.smtpHost.trim().toLowerCase() !== (prevAcc.smtpHost || '').trim().toLowerCase()) ||
          (patch.incomingProtocol && patch.incomingProtocol !== prevAcc.incomingProtocol)),
    )

    if (
      (patch.password && String(patch.password).trim()) ||
      patch.smtpPassword !== undefined
    ) {
      const existing = tokenStore.getCredentials(accountId)
      const switchedToPasswordImap = updated.provider === 'custom_imap'
      const nextCreds = {
        ...(existing || {}),
        ...(patch.password && String(patch.password).trim()
          ? { appPassword: String(patch.password).trim() }
          : {}),
        authType:
          patch.password && String(patch.password).trim()
            ? switchedToPasswordImap
              ? ('password' as const)
              : existing?.authType === 'oauth2'
                ? ('oauth2' as const)
                : ('password' as const)
            : existing?.authType || ('password' as const),
      }
      if (patch.smtpPassword !== undefined) {
        const cleanSmtpPass = String(patch.smtpPassword).trim()
        if (cleanSmtpPass) nextCreds.smtpPassword = cleanSmtpPass
        else delete nextCreds.smtpPassword
      }
      tokenStore.setCredentials(accountId, nextCreds)
    }

    // Zero-touch Exchange → IMAP cleanup: ngay khi đổi máy chủ (VD: Exchange/M365 → IMAP thuần),
    // tự động chuẩn hoá toàn bộ địa chỉ EX:/X.500/IMCEAEX và dấu nháy '...' trong hộp thư + danh bạ gợi ý
    // để người dùng bấm Reply / Reply All là gửi qua SMTP ngay không cần thao tác tay.
    if (serverSwitched) {
      try {
        await storage.sanitizeMailboxExchangeData(accountId)
        storage.storage.syncContactsFromEmails(accountId)
      } catch (err) {
        console.warn('[mail-ipc] Auto-sanitize Exchange data on server switch failed:', err)
      }
    }

    syncOrchestrator.syncAllAccounts().catch(() => {})
    return updated
  })

  ipcMain.handle(VUA_MAIL_IPC.TEST_ACCOUNT_CONNECTION, async (_evt, input) => {
    return syncOrchestrator.testAccountConnection(input)
  })

  ipcMain.handle(VUA_MAIL_IPC.REMOVE_ACCOUNT, async (_evt, accountId: string) => {
    tokenStore.removeCredentials(accountId)
    return storage.removeAccount(accountId)
  })

  ipcMain.handle(VUA_MAIL_IPC.SET_PRIMARY_ACCOUNT, async (_evt, accountId: string) => {
    return storage.setPrimaryAccount(accountId)
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_FOLDERS, async (_evt, accountId: string) => {
    return storage.getFolders(accountId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.GET_EMAILS,
    async (_evt, folderId: string, category?: 'focused' | 'other') => {
      return storage.getEmails(folderId, category)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.GET_EMAIL_BY_ID, async (_evt, emailId: string) => {
    return storage.storage.getEmailById(emailId) ?? null
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_EMAIL_BODY, async (_evt, emailId: string) => {
    return storage.getEmailBody(emailId)
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_THREAD_EMAILS, async (_evt, emailId: string) => {
    return storage.storage.getThreadEmails(emailId)
  })

  ipcMain.handle(VUA_MAIL_IPC.MARK_READ, async (_evt, emailId: string, isRead: boolean) => {
    await storage.markRead(emailId, isRead)
  })

  ipcMain.handle(VUA_MAIL_IPC.TOGGLE_STARRED, async (_evt, emailId: string) => {
    return storage.toggleStarred(emailId)
  })

  ipcMain.handle(VUA_MAIL_IPC.DELETE_EMAIL, async (_evt, emailId: string) => {
    await storage.deleteEmail(emailId)
  })

  ipcMain.handle(VUA_MAIL_IPC.ARCHIVE_EMAIL, async (_evt, emailId: string) => {
    await storage.archiveEmail(emailId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.MOVE_EMAIL,
    async (_evt, emailId: string, targetFolderId: string, targetAccountId?: string) => {
      return storage.moveEmail(emailId, targetFolderId, targetAccountId)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.RESTORE_EMAIL, async (_evt, emailId: string) => {
    return storage.restoreEmail(emailId)
  })

  ipcMain.handle(VUA_MAIL_IPC.SEND_EMAIL, async (_evt, draft) => {
    const res = await storage.sendEmail(draft)
    if (res.success && res.emailId) {
      if (res.scheduled) {
        return {
          ...res,
          smtpSent: false,
          scheduled: true,
        }
      }
      const sendResult = await syncOrchestrator.flushEmailSendNow(res.emailId)
      return {
        ...res,
        smtpSent: sendResult.sent,
        error: sendResult.error,
      }
    }
    return res
  })

  ipcMain.handle(VUA_MAIL_IPC.SAVE_DRAFT, async (_evt, draft) => {
    return storage.saveDraft(draft)
  })

  ipcMain.handle(VUA_MAIL_IPC.DELETE_DRAFT, async (_evt, draftId: string) => {
    return storage.deleteDraft(draftId)
  })

  ipcMain.handle(VUA_MAIL_IPC.RETRY_SEND, async (_evt, emailId: string) => {
    return syncOrchestrator.retrySendEmail(emailId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.UPDATE_EMAIL_META,
    async (_evt, emailId: string, patch: EmailMetaPatch) => {
      return storage.updateEmailMeta(emailId, patch)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.PICK_MAIL_ATTACHMENTS, async () => {
    try {
      const parentWin = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
      const opts: Electron.OpenDialogOptions = {
        title: 'Chọn tệp đính kèm',
        properties: ['openFile', 'multiSelections'],
      }
      const res = parentWin
        ? await dialog.showOpenDialog(parentWin, opts)
        : await dialog.showOpenDialog(opts)
      if (res.canceled || res.filePaths.length === 0) return []
      const attachments: EmailAttachment[] = []
      for (const filePath of res.filePaths) {
        try {
          const st = statSync(filePath)
          if (!st.isFile() || st.size > MAX_MAIL_ATTACHMENT_BYTES) continue
          const buf = readFileSync(filePath)
          const ext = extname(filePath).toLowerCase()
          attachments.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            filename: basename(filePath),
            sizeBytes: buf.length,
            mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
            contentBase64: buf.toString('base64'),
          })
        } catch {
          // Bỏ qua tệp không đọc được
        }
      }
      return attachments
    } catch {
      return []
    }
  })

  ipcMain.handle(
    VUA_MAIL_IPC.OPEN_ATTACHMENT,
    async (_evt, attachment: EmailAttachment, _emailId?: string) => {
      try {
        const hydrated = storage.hydrateAttachment(attachment)
        const tempDir = join(app.getPath('temp'), 'VuaOffice-Attachments')
        if (!existsSync(tempDir)) {
          mkdirSync(tempDir, { recursive: true })
        }
        const safeName = sanitizeAttachmentName(hydrated.filename)
        const safePrefix = String(hydrated.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '')
        const subDir = join(tempDir, safePrefix || 'att')
        if (!existsSync(subDir)) {
          mkdirSync(subDir, { recursive: true })
        }
        const targetPath = join(subDir, safeName)

        if (!writeAttachmentBytes(hydrated, targetPath)) {
          return false
        }

        const ext = extname(safeName).toLowerCase()
        if (VUAOFFICE_DOC_EXTS.has(ext) && openDocRouter && openDocRouter(targetPath)) {
          return true
        }

        const openErr = await shell.openPath(targetPath)
        return !openErr
      } catch (err) {
        console.error('[mail-ipc] Failed to open attachment:', err)
        return false
      }
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.SAVE_ATTACHMENT,
    async (_evt, attachment: EmailAttachment, _emailId?: string) => {
      try {
        const hydrated = storage.hydrateAttachment(attachment)
        const safeName = sanitizeAttachmentName(hydrated.filename)
        const parentWin = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
        const dialogOpts: Electron.SaveDialogOptions = {
          title: 'Lưu tệp đính kèm',
          defaultPath: join(app.getPath('downloads'), safeName),
        }
        const result = parentWin
          ? await dialog.showSaveDialog(parentWin, dialogOpts)
          : await dialog.showSaveDialog(dialogOpts)
        if (result.canceled || !result.filePath) {
          return { saved: false, canceled: true }
        }
        if (!writeAttachmentBytes(hydrated, result.filePath)) {
          return {
            saved: false,
            error:
              'Tệp đính kèm chưa có dữ liệu nhị phân cục bộ. Hãy bấm "Gửi / Nhận tất cả" để tải lại thư này.',
          }
        }
        return { saved: true, filePath: result.filePath }
      } catch (err: any) {
        console.error('[mail-ipc] Failed to save attachment:', err)
        return { saved: false, error: err?.message || 'Không thể lưu tệp đính kèm' }
      }
    },
  )

  // B2: Lưu tất cả tệp đính kèm thành 1 file ZIP chuẩn (pure Node zlib, zero extra deps)
  ipcMain.handle(
    VUA_MAIL_IPC.SAVE_ALL_ATTACHMENTS_ZIP,
    async (_evt, emailId: string, providedAttachments?: EmailAttachment[]) => {
      try {
        const email = storage.storage.getEmailById(emailId)
        const sourceList =
          providedAttachments && providedAttachments.length > 0
            ? providedAttachments
            : email?.attachments || []
        const regularAtts = sourceList.filter((a) => !a.contentId)
        if (regularAtts.length === 0) {
          return { saved: false, error: 'Email này không có tệp đính kèm nào để nén ZIP.' }
        }

        const safeSubject = sanitizeAttachmentName(
          `${(email?.subject || 'attachments').slice(0, 48).trim() || 'attachments'}.zip`,
        )
        const zipName = safeSubject.toLowerCase().endsWith('.zip') ? safeSubject : `${safeSubject}.zip`
        const parentWin = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
        const dialogOpts: Electron.SaveDialogOptions = {
          title: 'Lưu tất cả tệp đính kèm (.zip)',
          defaultPath: join(app.getPath('downloads'), zipName),
          filters: [{ name: 'Tệp nén ZIP (*.zip)', extensions: ['zip'] }],
        }
        const result = parentWin
          ? await dialog.showSaveDialog(parentWin, dialogOpts)
          : await dialog.showSaveDialog(dialogOpts)
        if (result.canceled || !result.filePath) {
          return { saved: false, canceled: true }
        }

        const entries: Array<{ name: string; data: Buffer }> = []
        for (const att of regularAtts) {
          const hydrated = storage.hydrateAttachment(att)
          const buf = decodeAttachmentBuffer(hydrated)
          if (buf && buf.length > 0) {
            entries.push({ name: sanitizeAttachmentName(hydrated.filename), data: buf })
          }
        }
        if (entries.length === 0) {
          return {
            saved: false,
            error:
              'Các tệp đính kèm chưa có dữ liệu nhị phân cục bộ. Hãy đồng bộ lại thư rồi thử nén ZIP.',
          }
        }
        const zipBuf = createZipBuffer(entries)
        writeFileSync(result.filePath, zipBuf)
        return { saved: true, filePath: result.filePath, count: entries.length }
      } catch (err: any) {
        console.error('[mail-ipc] Failed to save all attachments ZIP:', err)
        return { saved: false, error: err?.message || 'Không thể nén tệp đính kèm thành ZIP' }
      }
    },
  )

  // B2: Kéo tệp đính kèm trực tiếp ra Finder / Desktop (Electron native webContents.startDrag)
  ipcMain.on(
    VUA_MAIL_IPC.START_ATTACHMENT_DRAG,
    (evt, attachment: EmailAttachment, _emailId?: string) => {
      try {
        const hydrated = storage.hydrateAttachment(attachment)
        const tempDir = join(app.getPath('temp'), 'VuaOffice-Attachments', 'drag')
        if (!existsSync(tempDir)) mkdirSync(tempDir, { recursive: true })
        const safeName = sanitizeAttachmentName(hydrated.filename)
        const targetPath = join(tempDir, safeName)
        if (!writeAttachmentBytes(hydrated, targetPath)) return
        // Icon 16x16 PNG trong suốt làm biểu tượng kéo thả tối giản (Electron yêu cầu NativeImage hợp lệ)
        const dragIcon = nativeImage.createFromDataURL(
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVR42mNgGAX0Bf8ZGf+Ti4cNGDUA3QBSw3/S7RgF9AcAAA/sCR+n/rW2AAAAAElFTkSuQmCC',
        )
        evt.sender.startDrag({ file: targetPath, icon: dragIcon })
      } catch (err) {
        console.error('[mail-ipc] startAttachmentDrag failed:', err)
      }
    },
  )

  // B2: Xóa tệp đính kèm khỏi email đã lưu cục bộ
  ipcMain.handle(
    VUA_MAIL_IPC.REMOVE_ATTACHMENT,
    async (_evt, emailId: string, attachmentId: string) => {
      return storage.removeEmailAttachment(emailId, attachmentId)
    },
  )

  // D3: Ghim / Bỏ ghim thư mục vào Mục Yêu thích
  ipcMain.handle(
    VUA_MAIL_IPC.TOGGLE_FOLDER_FAVORITE,
    async (_evt, folderId: string, isFavorite: boolean) => {
      return storage.setFolderFavorite(folderId, isFavorite)
    },
  )

  // B1: Phản hồi lời mời họp .ics (Chấp nhận / Có thể / Từ chối / Đề xuất giờ mới) + cập nhật Lịch + gửi iTIP METHOD:REPLY
  ipcMain.handle(VUA_MAIL_IPC.RESPOND_MEETING_INVITE, async (_evt, req: MeetingRsvpRequest) => {
    try {
      const email = storage.storage.getEmailById(req.emailId)
      const accounts = await storage.getAccounts()
      const acc =
        accounts.find((a) => a.id === (req.accountId || email?.accountId)) ||
        accounts.find((a) => a.isDefault) ||
        accounts[0]
      if (!acc) return { ok: false, status: req.action, error: 'Không tìm thấy tài khoản email.' }

      // 1. Cập nhật Lịch cục bộ
      let eventId: string | undefined
      const existingEvents = await storage.getCalendarEvents()
      const existing = existingEvents.find(
        (ev) =>
          (req.invite.uid && ev.icsUid === req.invite.uid) ||
          (ev.sourceEmailId === req.emailId && ev.title === req.invite.title),
      )

      if (req.action === 'declined') {
        if (existing) {
          await storage.deleteCalendarEvent(existing.id)
        }
      } else {
        const effectiveStart =
          req.action === 'proposed' && req.proposedStartIso
            ? req.proposedStartIso
            : req.invite.startIso
        const effectiveEnd =
          req.action === 'proposed' && req.proposedEndIso ? req.proposedEndIso : req.invite.endIso
        const savedEvent = await storage.upsertCalendarEvent({
          ...(existing ? { id: existing.id } : {}),
          accountId: acc.id,
          title:
            req.action === 'tentative'
              ? `[Có thể] ${req.invite.title.replace(/^\[Có thể\]\s*/, '')}`
              : req.invite.title,
          startIso: effectiveStart,
          endIso: effectiveEnd,
          isAllDay: req.invite.isAllDay,
          location: req.invite.location,
          meetingUrl: req.invite.meetingUrl,
          description: req.note
            ? `${req.invite.description ? `${req.invite.description}\n\n` : ''}Ghi chú phản hồi: ${req.note}`
            : req.invite.description,
          organizer: req.invite.organizer || email?.senderEmail,
          attendees: req.invite.attendees,
          icsUid: req.invite.uid,
          sourceEmailId: req.emailId,
          color: req.action === 'tentative' ? 'amber' : 'blue',
        })
        eventId = savedEvent.id
      }

      // 2. Lưu trạng thái RSVP vào email nguồn
      await storage.setMeetingRsvpStatus(req.emailId, req.action)

      // 3. Gửi email phản hồi RFC 5545 METHOD:REPLY (hoặc COUNTER) về cho Organizer
      const organizerEmail = (req.invite.organizer || email?.senderEmail || '')
        .replace(/^mailto:/i, '')
        .trim()
      let replySent = false
      if (organizerEmail && organizerEmail.includes('@')) {
        const icsReply = buildIcsReply({
          uid: req.invite.uid,
          title: req.invite.title,
          startIso: req.invite.startIso,
          endIso: req.invite.endIso,
          organizerEmail,
          attendeeEmail: acc.email,
          attendeeName: acc.name,
          action: req.action,
          proposedStartIso: req.proposedStartIso,
          proposedEndIso: req.proposedEndIso,
          comment: req.note,
        })
        const statusLabels: Record<MeetingRsvpRequest['action'], string> = {
          accepted: 'Chấp nhận',
          tentative: 'Có thể tham dự',
          declined: 'Từ chối',
          proposed: 'Đề xuất thời gian mới',
        }
        const proposedLine =
          req.action === 'proposed' && req.proposedStartIso && req.proposedEndIso
            ? `<p><strong>Thời gian đề xuất mới:</strong> ${new Date(req.proposedStartIso).toLocaleString('vi-VN')} – ${new Date(req.proposedEndIso).toLocaleString('vi-VN')}</p>`
            : ''
        const noteLine = req.note?.trim() ? `<p><strong>Ghi chú:</strong> ${req.note.trim()}</p>` : ''
        const replyAtt: EmailAttachment = {
          id: `rsvp_${Date.now()}`,
          filename: 'reply.ics',
          mimeType: 'text/calendar',
          sizeBytes: Buffer.byteLength(icsReply, 'utf8'),
          contentBase64: Buffer.from(icsReply, 'utf8').toString('base64'),
        }
        const sendRes = await storage.sendEmail({
          accountId: acc.id,
          to: [organizerEmail],
          subject: `${statusLabels[req.action]}: ${req.invite.title}`,
          bodyHtml: `<p>${acc.name || acc.email} đã phản hồi <strong>${statusLabels[req.action]}</strong> lời mời họp <strong>${req.invite.title}</strong>.</p>${proposedLine}${noteLine}`,
          attachments: [replyAtt],
          sourceEmailId: req.emailId,
          sourceAction: 'reply',
        })
        if (sendRes.success && sendRes.emailId) {
          const flush = await syncOrchestrator.flushEmailSendNow(sendRes.emailId)
          replySent = flush.sent
        }
      }

      return { ok: true, status: req.action, eventId, replySent }
    } catch (err: any) {
      console.error('[mail-ipc] respondMeetingInvite failed:', err)
      return {
        ok: false,
        status: req.action,
        error: err?.message || 'Không thể gửi phản hồi lời mời họp.',
      }
    }
  })

  // B4: Gửi xác nhận đã đọc (MDN - Disposition-Notification-To)
  ipcMain.handle(VUA_MAIL_IPC.SEND_READ_RECEIPT, async (_evt, emailId: string) => {
    try {
      const email = storage.storage.getEmailById(emailId)
      if (!email) return { ok: false, error: 'Không tìm thấy email.' }
      const recipient = (email.readReceiptTo || email.senderEmail || '').trim()
      if (!recipient || !recipient.includes('@')) {
        return { ok: false, error: 'Không xác định được địa chỉ nhận xác nhận đã đọc.' }
      }
      const accounts = await storage.getAccounts()
      const acc =
        accounts.find((a) => a.id === email.accountId) ||
        accounts.find((a) => a.isDefault) ||
        accounts[0]
      if (!acc) return { ok: false, error: 'Không tìm thấy tài khoản gửi.' }

      const readAt = new Date().toLocaleString('vi-VN')
      const sendRes = await storage.sendEmail({
        accountId: acc.id,
        to: [recipient],
        subject: `Đã đọc: ${email.subject || '(Không có tiêu đề)'}`,
        bodyHtml: `<p>Xác nhận đã đọc thư <strong>${email.subject || '(Không có tiêu đề)'}</strong>.</p><p>Người nhận: ${acc.name ? `${acc.name} (${acc.email})` : acc.email}<br/>Thời gian đọc: ${readAt}</p>`,
      })
      if (sendRes.success && sendRes.emailId) {
        await syncOrchestrator.flushEmailSendNow(sendRes.emailId)
      }
      await storage.markReadReceiptSent(emailId)
      return { ok: true }
    } catch (err: any) {
      console.error('[mail-ipc] sendReadReceipt failed:', err)
      return { ok: false, error: err?.message || 'Không thể gửi xác nhận đã đọc.' }
    }
  })

  ipcMain.handle(VUA_MAIL_IPC.SYNC_NOW, async () => {
    return syncOrchestrator.syncAllAccounts()
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_SYNC_STATUS, () => {
    return syncOrchestrator.getStatus()
  })

  ipcMain.handle(
    VUA_MAIL_IPC.START_OAUTH_FLOW,
    async (
      _evt,
      targetProvider:
        | 'google'
        | 'microsoft'
        | 'microsoft_personal'
        | '360'
        | 'icloud'
        | 'yahoo'
        | 'exchange'
        | 'auto',
      emailHint?: string,
    ) => {
      const rawEmail = (emailHint || '').trim()
      let provider:
        'google' | 'microsoft' | 'microsoft_personal' | '360' | 'icloud' | 'yahoo' | 'exchange' =
        'google'

      if (targetProvider === 'auto' && rawEmail) {
        const lower = rawEmail.toLowerCase()
        if (lower.endsWith('@gmail.com') || lower.endsWith('@googlemail.com')) {
          provider = 'google'
        } else if (
          lower.endsWith('@outlook.com') ||
          lower.endsWith('@hotmail.com') ||
          lower.endsWith('@live.com') ||
          lower.endsWith('@msn.com')
        ) {
          provider = 'microsoft_personal'
        } else if (lower.endsWith('@microsoft.com') || lower.endsWith('@office365.com')) {
          provider = 'microsoft'
        } else if (
          lower.endsWith('@icloud.com') ||
          lower.endsWith('@me.com') ||
          lower.endsWith('@mac.com')
        ) {
          provider = 'icloud'
        } else if (lower.endsWith('@yahoo.com') || lower.endsWith('@ymail.com')) {
          provider = 'yahoo'
        } else if (lower.endsWith('@360.org.vn') || lower.endsWith('@vuahethong.com')) {
          provider = '360'
        } else {
          provider = 'microsoft'
        }
      } else if (targetProvider !== 'auto') {
        provider = targetProvider
      }

      // 1. Google & Microsoft: Standard OAuth 2.0 PKCE Loopback Flow
      if (provider === 'google' || provider === 'microsoft' || provider === 'microsoft_personal') {
        const oauthRes = await OAuthClient.startAuthorization(provider, rawEmail)
        if (!oauthRes.success || !oauthRes.email || !oauthRes.credentials) {
          return { success: false, error: oauthRes.error || 'Đăng nhập OAuth thất bại' }
        }

        const providerName =
          provider === 'google'
            ? 'Google Workspace'
            : provider === 'microsoft_personal'
              ? 'Outlook Personal'
              : 'Microsoft 365'

        const account = await storage.addAccount({
          email: oauthRes.email,
          name: oauthRes.name ? `${oauthRes.name} (${providerName})` : oauthRes.email,
          provider: provider === 'google' ? 'google' : 'microsoft',
          imapHost: provider === 'google' ? 'imap.gmail.com' : 'outlook.office365.com',
          imapPort: 993,
          smtpHost: provider === 'google' ? 'smtp.gmail.com' : 'smtp.office365.com',
          smtpPort: 587,
        })

        // Save real secure token in TokenStore. Phải ghi kèm nhà cung cấp OAuth gốc:
        // tài khoản cá nhân lưu provider 'microsoft' nhưng refresh qua /consumers.
        tokenStore.setCredentials(account.id, { ...oauthRes.credentials, oauthProvider: provider })

        // Trigger real background sync
        syncOrchestrator.syncAllAccounts().catch(() => {})

        return { success: true, account }
      }

      // 2. 360 CORP SSO: In-App SSO Gateway Authentication
      if (provider === '360') {
        return new Promise<{ success: boolean; account?: EmailAccount; error?: string }>(
          (resolve) => {
            const authUrl = 'https://vuahethong.net/web/login'
            const loginWin = new BrowserWindow({
              width: 680,
              height: 780,
              title: 'Đăng nhập 360 CORP SSO',
              autoHideMenuBar: true,
              webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
              },
            })

            let finished = false
            const checkNavigation = async (url: string) => {
              if (finished) return
              try {
                const parsed = new URL(url)
                if (
                  parsed.pathname.startsWith('/web') &&
                  !parsed.pathname.includes('/login') &&
                  !parsed.pathname.includes('/reset_password')
                ) {
                  finished = true
                  const finalEmail = rawEmail || 'chau.le@360.org.vn'
                  const account = await storage.addAccount({
                    email: finalEmail,
                    name: `Châu Lê (360 CORP)`,
                    provider: 'custom_imap',
                    imapHost: 'imap.360.org.vn',
                    imapPort: 993,
                    smtpHost: 'smtp.360.org.vn',
                    smtpPort: 587,
                  })
                  setTimeout(() => {
                    if (!loginWin.isDestroyed()) loginWin.close()
                  }, 300)
                  resolve({ success: true, account })
                }
              } catch {}
            }

            loginWin.webContents.on('did-navigate', (_e, url) => checkNavigation(url))
            loginWin.on('closed', () => {
              if (!finished) resolve({ success: false, error: 'Đã đóng cửa sổ đăng nhập SSO' })
            })
            loginWin.loadURL(authUrl).catch(() => {})
          },
        )
      }

      // 3. iCloud, Yahoo, Exchange: Direct App Password requirement
      return {
        success: false,
        error: `Nhà cung cấp ${provider.toUpperCase()} yêu cầu sử dụng Mật khẩu Ứng dụng (App-specific password) qua tab Cài đặt IMAP/SMTP thủ công.`,
      }
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.REOPEN_OAUTH_BROWSER, () => {
    return OAuthClient.reopenActiveAuthUrl()
  })

  ipcMain.handle(VUA_MAIL_IPC.CANCEL_OAUTH_FLOW, () => {
    return OAuthClient.cancelActiveFlow()
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_APP_VERSION, () => {
    return app.getVersion()
  })

  ipcMain.handle(VUA_MAIL_IPC.OPEN_EMAIL_POPUP, async (_evt, emailId: string) => {
    const email = storage.storage.getEmailById(emailId)
    if (!email) return false
    const subject = (email.subject || '').trim() || '(Không có tiêu đề)'
    const title = `${subject} — VuaOffice Mail`
    if (openEmailPopoutWindow) {
      return openEmailPopoutWindow(emailId, title)
    }
    return false
  })

  ipcMain.handle(VUA_MAIL_IPC.PRINT_EMAIL, async (_evt, emailId: string) => {
    const email = storage.storage.getEmailById(emailId)
    const body = await storage.getEmailBody(emailId)

    const printWin = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    })

    const safeHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${email?.subject || 'VuaOffice Mail'}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 20px; color: #000; }
            .header { border-bottom: 2px solid #333; padding-bottom: 12px; margin-bottom: 16px; }
            .subject { font-size: 18px; font-weight: bold; margin-bottom: 8px; }
            .meta { font-size: 12px; color: #444; line-height: 1.5; }
            .body { font-size: 13px; line-height: 1.6; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="subject">${email?.subject || '(Không có tiêu đề)'}</div>
            <div class="meta">
              <div><b>Từ:</b> ${email?.senderName || ''} &lt;${email?.senderEmail || ''}&gt;</div>
              <div><b>Tới:</b> ${email?.recipientEmails?.join(', ') || ''}</div>
              <div><b>Ngày:</b> ${email ? new Date(email.dateIso).toLocaleString('vi-VN') : ''}</div>
            </div>
          </div>
          <div class="body">
            ${body?.html || `<pre style="white-space: pre-wrap; font-family: inherit;">${body?.plainText || email?.snippet || ''}</pre>`}
          </div>
        </body>
      </html>
    `

    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(safeHtml)}`)
    printWin.webContents.print({ silent: false, printBackground: true }, () => {
      printWin.close()
    })
    return true
  })

  ipcMain.handle(VUA_MAIL_IPC.SAVE_EMAIL_EML, async (_evt, emailId: string) => {
    const email = storage.storage.getEmailById(emailId)
    const body = await storage.getEmailBody(emailId)
    if (!email) return false

    const { dialog } = await import('electron')
    const defaultFilename = `${(email.subject || 'email').replace(/[/\\?%*:|"<>]/g, '_')}.eml`
    const saveRes = await dialog.showSaveDialog({
      title: 'Lưu email định dạng .eml',
      defaultPath: defaultFilename,
      filters: [{ name: 'Email File', extensions: ['eml'] }],
    })

    if (!saveRes.canceled && saveRes.filePath) {
      const emlContent = [
        `From: "${email.senderName}" <${email.senderEmail}>`,
        `To: ${email.recipientEmails.join(', ')}`,
        `Subject: ${email.subject}`,
        `Date: ${new Date(email.dateIso).toUTCString()}`,
        `MIME-Version: 1.0`,
        `Content-Type: text/html; charset=utf-8`,
        ``,
        body?.html || body?.plainText || email.snippet,
      ].join('\r\n')
      writeFileSync(saveRes.filePath, emlContent, 'utf8')
      return true
    }
    return false
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_CONTACTS, async (_evt, accountId?: string) => {
    storage.storage.syncContactsFromEmails(accountId)
    return storage.getContacts(accountId)
  })

  ipcMain.handle(VUA_MAIL_IPC.SYNC_CONTACTS, async (_evt, accountId?: string) => {
    return syncOrchestrator.syncContacts(accountId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.UPSERT_CONTACT,
    async (_evt, contact: Partial<ContactInfo> & { email: string; name: string }) => {
      return storage.upsertContact(contact)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.DELETE_CONTACT, async (_evt, contactId: string) => {
    return storage.deleteContact(contactId)
  })

  // --- Folder CRUD & Bulk Actions ---
  ipcMain.handle(VUA_MAIL_IPC.CREATE_FOLDER, async (_evt, accountId: string, name: string) => {
    return storage.createFolder(accountId, name)
  })
  ipcMain.handle(VUA_MAIL_IPC.RENAME_FOLDER, async (_evt, folderId: string, name: string) => {
    return storage.renameFolder(folderId, name)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_FOLDER, async (_evt, folderId: string) => {
    return storage.deleteFolder(folderId)
  })
  ipcMain.handle(VUA_MAIL_IPC.MARK_ALL_READ, async (_evt, folderId: string) => {
    return storage.markAllRead(folderId)
  })
  ipcMain.handle(VUA_MAIL_IPC.EMPTY_FOLDER, async (_evt, folderId: string) => {
    return storage.emptyFolder(folderId)
  })

  // --- Scheduled Send, Snooze, Unsubscribe & View Source ---
  ipcMain.handle(VUA_MAIL_IPC.CANCEL_SCHEDULED_SEND, async (_evt, emailId: string) => {
    return storage.cancelScheduledSend(emailId)
  })
  ipcMain.handle(
    VUA_MAIL_IPC.SNOOZE_EMAIL,
    async (_evt, emailId: string, snoozeUntilIso: string | null) => {
      return storage.snoozeEmail(emailId, snoozeUntilIso)
    },
  )
  ipcMain.handle(VUA_MAIL_IPC.UNSUBSCRIBE_EMAIL, async (_evt, emailId: string) => {
    return syncOrchestrator.unsubscribeEmail(emailId)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_EMAIL_SOURCE, async (_evt, emailId: string) => {
    return storage.getEmailSource(emailId)
  })

  // --- Settings, Signatures, Blocked Senders, Rules & Quick Steps ---
  ipcMain.handle(VUA_MAIL_IPC.GET_MAIL_SETTINGS, async () => {
    return storage.getMailSettings()
  })
  ipcMain.handle(VUA_MAIL_IPC.UPDATE_MAIL_SETTINGS, async (_evt, patch) => {
    return storage.updateMailSettings(patch)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_SIGNATURES, async () => {
    return storage.getSignatures()
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_SIGNATURE, async (_evt, sig) => {
    return storage.upsertSignature(sig)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_SIGNATURE, async (_evt, signatureId: string) => {
    return storage.deleteSignature(signatureId)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_BLOCKED_SENDERS, async () => {
    return storage.getBlockedSenders()
  })
  ipcMain.handle(VUA_MAIL_IPC.ADD_BLOCKED_SENDER, async (_evt, pattern: string) => {
    return storage.addBlockedSender(pattern)
  })
  ipcMain.handle(VUA_MAIL_IPC.REMOVE_BLOCKED_SENDER, async (_evt, pattern: string) => {
    return storage.removeBlockedSender(pattern)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_MAIL_RULES, async () => {
    return storage.getMailRules()
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_MAIL_RULE, async (_evt, rule) => {
    return storage.upsertMailRule(rule)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_MAIL_RULE, async (_evt, ruleId: string) => {
    return storage.deleteMailRule(ruleId)
  })
  ipcMain.handle(VUA_MAIL_IPC.RUN_MAIL_RULES, async (_evt, accountId?: string) => {
    return storage.runMailRules(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_QUICK_STEPS, async () => {
    return storage.getQuickSteps()
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_QUICK_STEP, async (_evt, step) => {
    return storage.upsertQuickStep(step)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_QUICK_STEP, async (_evt, stepId: string) => {
    return storage.deleteQuickStep(stepId)
  })
  ipcMain.handle(VUA_MAIL_IPC.RUN_QUICK_STEP, async (_evt, stepId: string, emailId: string) => {
    return storage.runQuickStep(stepId, emailId)
  })

  // --- Email Brain ---
  ipcMain.handle(VUA_MAIL_IPC.GET_BRAIN_PROFILE, async (_evt, accountId: string) => {
    return storage.getBrainProfile(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.ANALYZE_BRAIN, async (_evt, accountId: string) => {
    return storage.analyzeBrain(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_BRAIN_FACT, async (_evt, accountId: string, fact) => {
    return storage.upsertBrainFact(accountId, fact)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_BRAIN_FACT, async (_evt, accountId: string, factId: string) => {
    return storage.deleteBrainFact(accountId, factId)
  })
  ipcMain.handle(VUA_MAIL_IPC.UPDATE_BRAIN_IDENTITY, async (_evt, accountId: string, patch) => {
    return storage.updateBrainIdentity(accountId, patch)
  })

  // --- Calendar & iCal Feeds ---
  ipcMain.handle(VUA_MAIL_IPC.GET_CALENDAR_EVENTS, async (_evt, accountId?: string) => {
    return storage.getCalendarEvents(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_CALENDAR_EVENT, async (_evt, event) => {
    return storage.upsertCalendarEvent(event)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_CALENDAR_EVENT, async (_evt, eventId: string) => {
    return storage.deleteCalendarEvent(eventId)
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_CALENDAR_FEEDS, async () => {
    return storage.getCalendarFeeds()
  })
  ipcMain.handle(VUA_MAIL_IPC.ADD_CALENDAR_FEED, async (_evt, feedInput) => {
    const feed = storage.storage.addCalendarFeedRecord(feedInput)
    const syncRes = await syncOrchestrator.syncCalendarFeed(feed.id)
    return {
      feed: storage.storage.getCalendarFeeds().find((f) => f.id === feed.id) || feed,
      importedCount: syncRes.importedCount,
      error: syncRes.error,
    }
  })
  ipcMain.handle(VUA_MAIL_IPC.REMOVE_CALENDAR_FEED, async (_evt, feedId: string) => {
    return storage.removeCalendarFeed(feedId)
  })
  ipcMain.handle(VUA_MAIL_IPC.SYNC_CALENDAR_FEEDS, async () => {
    return syncOrchestrator.syncCalendarFeeds()
  })
  ipcMain.handle(VUA_MAIL_IPC.IMPORT_ICS_TEXT, async (_evt, icsText: string, meta) => {
    return storage.importIcsText(icsText, meta)
  })

  // --- To-Do & Flagged Email Sync ---
  ipcMain.handle(VUA_MAIL_IPC.GET_TODOS, async (_evt, accountId?: string) => {
    return storage.getTodos(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.UPSERT_TODO, async (_evt, todo) => {
    return storage.upsertTodo(todo)
  })
  ipcMain.handle(VUA_MAIL_IPC.DELETE_TODO, async (_evt, todoId: string) => {
    return storage.deleteTodo(todoId)
  })

  // --- Batch 2.1: Offline mode, IMAP Pagination, SQLite FTS5, Quota & DB Maintenance ---
  ipcMain.handle(VUA_MAIL_IPC.SET_WORK_OFFLINE, async (_evt, offline: boolean) => {
    return syncOrchestrator.setWorkOffline(Boolean(offline))
  })
  ipcMain.handle(
    VUA_MAIL_IPC.LOAD_OLDER_MESSAGES,
    async (_evt, folderId: string, limit?: number) => {
      return syncOrchestrator.loadOlderMessages(folderId, limit)
    },
  )
  ipcMain.handle(
    VUA_MAIL_IPC.SEARCH_FULL_TEXT,
    async (_evt, query: string, accountId?: string) => {
      return storage.searchFullText(query, accountId)
    },
  )
  ipcMain.handle(VUA_MAIL_IPC.GET_STORAGE_STATS, async () => {
    return storage.getStorageStats()
  })
  ipcMain.handle(VUA_MAIL_IPC.GET_ACCOUNT_QUOTA, async (_evt, accountId: string) => {
    return syncOrchestrator.getAccountQuota(accountId)
  })
  ipcMain.handle(VUA_MAIL_IPC.REPAIR_COMPACT_DB, async () => {
    return storage.repairAndCompactDb()
  })
  ipcMain.handle(VUA_MAIL_IPC.EMPTY_LOCAL_CACHE, async (_evt, accountId?: string) => {
    return storage.emptyLocalCache(accountId)
  })
  ipcMain.handle(
    VUA_MAIL_IPC.SUBSCRIBE_FOLDER,
    async (_evt, folderId: string, subscribed: boolean) => {
      const ok = await storage.subscribeFolder(folderId, Boolean(subscribed))
      if (ok && !storage.storage.getMailSettings().workOffline) {
        syncOrchestrator.syncAllAccounts().catch(() => {})
      }
      return ok
    },
  )

  // --- Data File Location Mapping (Outlook-style Data Files) ---
  ipcMain.handle(VUA_MAIL_IPC.GET_DATA_LOCATION, async () => {
    return storage.getDataLocationInfo()
  })

  ipcMain.handle(VUA_MAIL_IPC.PICK_DATA_LOCATION, async () => {
    const info = await storage.getDataLocationInfo()
    const result = await dialog.showOpenDialog({
      title: 'Chọn thư mục lưu trữ Tệp dữ liệu (VuaOffice Mail Data File)',
      defaultPath: info.currentDir,
      properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
    })
    return result.canceled ? null : result.filePaths[0] || null
  })

  ipcMain.handle(
    VUA_MAIL_IPC.CHANGE_DATA_LOCATION,
    async (_evt, targetDir: string, mode: 'migrate' | 'attach' = 'migrate') => {
      syncOrchestrator.stopIdleWatchers()
      const res = await storage.relocateDataDir(targetDir, mode)
      if (res.ok && !storage.storage.getMailSettings().workOffline) {
        syncOrchestrator.startIdleWatchers().catch(() => {})
      }
      return res
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.RESET_DATA_LOCATION,
    async (_evt, mode: 'migrate' | 'attach' = 'migrate') => {
      syncOrchestrator.stopIdleWatchers()
      const res = await storage.resetDataLocation(mode)
      if (res.ok && !storage.storage.getMailSettings().workOffline) {
        syncOrchestrator.startIdleWatchers().catch(() => {})
      }
      return res
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.OPEN_DATA_FOLDER, async () => {
    const info = await storage.getDataLocationInfo()
    try {
      await shell.openPath(info.currentDir)
      return true
    } catch {
      return false
    }
  })

  // --- Exchange → IMAP Native Migration & Zero-Touch Sanitizer ---
  ipcMain.handle(VUA_MAIL_IPC.SANITIZE_MAILBOX_EXCHANGE, async (_evt, accountId?: string) => {
    const report = await storage.sanitizeMailboxExchangeData(accountId)
    storage.storage.syncContactsFromEmails(accountId)
    return report
  })

  ipcMain.handle(
    VUA_MAIL_IPC.MIGRATE_EXCHANGE_TEST_CONN,
    async (_evt, cfg: ImapEndpointConfig) => {
      return exchangeMigrator.testEndpoint(cfg)
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.MIGRATE_EXCHANGE_LIST_FOLDERS,
    async (_evt, input: { sourceAccountId?: string; sourceServer?: ImapEndpointConfig }) => {
      return exchangeMigrator.listSourceFolders(input)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.MIGRATE_EXCHANGE_PICK_FILES, async () => {
    const result = await dialog.showOpenDialog({
      title: 'Chọn tệp hộp thư Exchange / Outlook (.eml, .mbox)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Email Archives (*.eml, *.mbox)', extensions: ['eml', 'mbox', 'mbx'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle(
    VUA_MAIL_IPC.MIGRATE_EXCHANGE_START,
    async (_evt, config: ExchangeMigrationConfig) => {
      const res = await exchangeMigrator.migrate(config, (progress) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send(VUA_MAIL_IPC.MIGRATE_EXCHANGE_PROGRESS, progress)
          }
        }
      })
      if (res.ok && config.targetAccountId && !storage.storage.getMailSettings().workOffline) {
        syncOrchestrator.syncAllAccounts().catch(() => {})
      }
      return res
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.MIGRATE_EXCHANGE_CANCEL, async (_evt, jobId: string) => {
    return exchangeMigrator.cancel(jobId)
  })

  // --- Batch 2.3: E1/E2 Meeting iTIP & Reminders, F1/F2 Contact Groups/VCF/CSV/Merge/History, H1/H2 Archive & Badge ---

  ipcMain.handle(
    VUA_MAIL_IPC.SEND_MEETING_ACTION,
    async (_evt, req: { eventId: string; action: 'request' | 'cancel'; comment?: string }) => {
      try {
        const ev = await storage.getCalendarEventById(req.eventId)
        if (!ev) return { ok: false, sentCount: 0, error: 'Không tìm thấy sự kiện lịch.' }
        const recipients = Array.from(
          new Set([...(ev.attendees || []), ...(ev.optionalAttendees || [])].filter((e) => e.includes('@'))),
        )
        const nextSequence = (ev.sequence ?? 0) + 1
        const updated = await storage.upsertCalendarEvent({
          ...ev,
          sequence: nextSequence,
          meetingStatus: req.action === 'cancel' ? 'cancelled' : 'confirmed',
          attendeeStatuses: recipients.reduce<
            Record<string, 'accepted' | 'tentative' | 'declined' | 'needs_action'>
          >((acc, email) => {
            const key = email.toLowerCase()
            acc[key] = ev.attendeeStatuses?.[key] || 'needs_action'
            return acc
          }, {}),
        })

        if (recipients.length === 0) {
          return { ok: true, sentCount: 0 }
        }

        const method = req.action === 'cancel' ? 'CANCEL' : 'REQUEST'
        const icsText = buildIcsMeetingPayload(updated, method, req.comment)
        const icsBase64 = Buffer.from(icsText, 'utf-8').toString('base64')
        const allAccounts = storage.storage.getAccounts()
        const account =
          (updated.accountId ? allAccounts.find((a) => a.id === updated.accountId) : null) ||
          allAccounts.find((a) => a.isDefault) ||
          allAccounts[0]
        if (!account) {
          return { ok: false, sentCount: 0, error: 'Chưa cấu hình tài khoản gửi thư.' }
        }

        const subjectPrefix =
          req.action === 'cancel'
            ? 'Huỷ cuộc họp: '
            : nextSequence > 1
              ? 'Cập nhật cuộc họp: '
              : 'Lời mời họp: '
        const bodyHtml =
          req.action === 'cancel'
            ? `<p>Cuộc họp <strong>${updated.title}</strong> đã bị huỷ.</p>${req.comment ? `<p>Ghi chú: ${req.comment}</p>` : ''}`
            : `<p>Kính mời tham dự cuộc họp <strong>${updated.title}</strong>.</p><p>Thời gian: ${new Date(updated.startIso).toLocaleString('vi-VN')} – ${new Date(updated.endIso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>${updated.location ? `<p>Địa điểm: ${updated.location}</p>` : ''}${updated.meetingUrl ? `<p>Liên kết họp: <a href="${updated.meetingUrl}">${updated.meetingUrl}</a></p>` : ''}${req.comment ? `<p>Ghi chú: ${req.comment}</p>` : ''}`

        const sendRes = storage.storage.sendEmail({
          accountId: account.id,
          to: recipients,
          subject: `${subjectPrefix}${updated.title}`,
          bodyHtml,
          attachments: [
            {
              id: `ics_${Date.now()}`,
              filename: req.action === 'cancel' ? 'cancel.ics' : 'invite.ics',
              mimeType: `text/calendar; method=${method}`,
              sizeBytes: Buffer.byteLength(icsText, 'utf-8'),
              contentBase64: icsBase64,
            },
          ],
        })
        if (sendRes.emailId) {
          syncOrchestrator.flushEmailSendNow(sendRes.emailId).catch(() => {})
        }
        return { ok: true, sentCount: recipients.length }
      } catch (err: any) {
        return { ok: false, sentCount: 0, error: err?.message || 'Lỗi gửi iTIP cuộc họp.' }
      }
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.SNOOZE_DISMISS_REMINDER,
    async (
      _evt,
      req: { eventId: string; action: 'snooze' | 'dismiss'; snoozeMinutes?: number },
    ) => {
      return storage.snoozeOrDismissReminder(req.eventId, req.action, req.snoozeMinutes)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.GET_CONTACT_GROUPS, async (_evt, accountId?: string) => {
    return storage.getContactGroups(accountId)
  })

  ipcMain.handle(VUA_MAIL_IPC.UPSERT_CONTACT_GROUP, async (_evt, group: any) => {
    return storage.upsertContactGroup(group)
  })

  ipcMain.handle(VUA_MAIL_IPC.DELETE_CONTACT_GROUP, async (_evt, groupId: string) => {
    return storage.deleteContactGroup(groupId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.IMPORT_CONTACTS_FILE,
    async (_evt, format?: 'vcf' | 'csv', content?: string, accountId?: string) => {
      try {
        let effectiveFormat = format
        let effectiveContent = content
        if (!effectiveContent) {
          const picked = await dialog.showOpenDialog({
            title: 'Chọn tệp danh bạ vCard (.vcf) hoặc CSV (.csv)',
            properties: ['openFile'],
            filters: [{ name: 'Danh bạ (*.vcf, *.csv)', extensions: ['vcf', 'csv'] }],
          })
          if (picked.canceled || !picked.filePaths[0]) {
            return { importedCount: 0, contacts: [], canceled: true }
          }
          const filePath = picked.filePaths[0]
          effectiveFormat = filePath.toLowerCase().endsWith('.csv') ? 'csv' : 'vcf'
          effectiveContent = readFileSync(filePath, 'utf-8')
        }
        const parsed =
          effectiveFormat === 'csv'
            ? parseContactsCsv(effectiveContent)
            : parseVcard(effectiveContent)
        const saved: ContactInfo[] = []
        for (const item of parsed) {
          saved.push(
            await storage.upsertContact({
              ...item,
              accountId: accountId && accountId !== 'all_accounts' ? accountId : undefined,
            }),
          )
        }
        return { importedCount: saved.length, contacts: saved }
      } catch (err: any) {
        return { importedCount: 0, contacts: [], error: err?.message || 'Lỗi nhập tệp danh bạ' }
      }
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.EXPORT_CONTACTS_FILE,
    async (_evt, format: 'vcf' | 'csv', accountId?: string) => {
      const list = await storage.getContacts(accountId)
      const content = format === 'vcf' ? serializeVcards(list) : serializeContactsCsv(list)
      const ext = format === 'vcf' ? 'vcf' : 'csv'
      const saveDialog = await dialog.showSaveDialog({
        title: format === 'vcf' ? 'Xuất danh bạ vCard (.vcf)' : 'Xuất danh bạ CSV (.csv)',
        defaultPath: `vuaoffice-contacts.${ext}`,
        filters: [
          {
            name: format === 'vcf' ? 'vCard (*.vcf)' : 'CSV (*.csv)',
            extensions: [ext],
          },
        ],
      })
      if (saveDialog.canceled || !saveDialog.filePath) {
        return { saved: false, content, count: list.length }
      }
      writeFileSync(saveDialog.filePath, content, 'utf-8')
      return { saved: true, filePath: saveDialog.filePath, count: list.length }
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.MERGE_DUPLICATE_CONTACTS,
    async (_evt, keepId: string, mergeIds: string[]) => {
      return storage.mergeDuplicateContacts(keepId, mergeIds)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.GET_CONTACT_HISTORY, async (_evt, email: string) => {
    return storage.getContactHistory(email)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.IMPORT_MAILBOX_ARCHIVE,
    async (
      _evt,
      req: {
        format?: 'mbox' | 'olm' | 'pst' | 'emltpl'
        filePath?: string
        rawBase64?: string
        accountId?: string
        folderId?: string
      },
    ) => {
      let effectiveFormat: 'mbox' | 'olm' | 'pst' | 'emltpl' = req?.format || 'mbox'
      try {
        let effectiveFilePath = req?.filePath
        if (!effectiveFilePath && !req?.rawBase64) {
          const picked = await dialog.showOpenDialog({
            title: 'Chọn tệp kho lưu trữ email (.mbox, .olm, .pst, .emltpl)',
            properties: ['openFile'],
            filters: [
              { name: 'Kho lưu trữ Email', extensions: ['mbox', 'olm', 'pst', 'emltpl'] },
            ],
          })
          if (picked.canceled || !picked.filePaths[0]) {
            return { ok: false, canceled: true, importedCount: 0, format: effectiveFormat }
          }
          effectiveFilePath = picked.filePaths[0]
          const lowerPath = effectiveFilePath.toLowerCase()
          if (lowerPath.endsWith('.olm')) effectiveFormat = 'olm'
          else if (lowerPath.endsWith('.pst')) effectiveFormat = 'pst'
          else if (lowerPath.endsWith('.emltpl')) effectiveFormat = 'emltpl'
          else effectiveFormat = 'mbox'
        }

        const buf = effectiveFilePath
          ? readFileSync(effectiveFilePath)
          : req?.rawBase64
            ? Buffer.from(req.rawBase64, 'base64')
            : null
        if (!buf) {
          return { ok: false, importedCount: 0, format: effectiveFormat, error: 'Thiếu dữ liệu tệp.' }
        }

        if (effectiveFormat === 'emltpl') {
          const tpl = parseEmlTemplate(buf.toString('utf-8'))
          return { ok: true, importedCount: 1, format: 'emltpl', template: tpl }
        }

        const parsedList =
          effectiveFormat === 'mbox'
            ? parseMbox(buf.toString('utf-8')).messages
            : effectiveFormat === 'olm'
              ? parseOlmArchive(buf).messages
              : new PstContainerReader(buf).extractMessages()

        const allAccounts = storage.storage.getAccounts()
        const effectiveAccountId =
          (req?.accountId && req.accountId !== 'all_accounts' ? req.accountId : null) ||
          allAccounts.find((a) => a.isDefault)?.id ||
          allAccounts[0]?.id
        if (!effectiveAccountId) {
          return {
            ok: false,
            importedCount: 0,
            format: effectiveFormat,
            error: 'Chưa có tài khoản đích để nhập thư.',
          }
        }

        const folders = storage.storage.getFolders(effectiveAccountId)
        const targetFolder =
          (req?.folderId ? folders.find((f) => f.id === req.folderId) : null) ||
          folders.find((f) => f.kind === 'inbox') ||
          folders[0]
        if (!targetFolder) {
          return {
            ok: false,
            importedCount: 0,
            format: effectiveFormat,
            error: 'Chưa có thư mục đích cho tài khoản.',
          }
        }

        let importedCount = 0
        for (const msg of parsedList) {
          const emailId = `imp_${effectiveFormat}_${Date.now()}_${importedCount}_${Math.random().toString(36).slice(2, 6)}`
          storage.storage.insertEmailDirectly({
            id: emailId,
            accountId: effectiveAccountId,
            folderId: targetFolder.id,
            subject: msg.subject || '(Không có tiêu đề)',
            senderName: msg.from?.name || msg.from?.address || 'Người gửi',
            senderEmail: msg.from?.address || 'unknown@archive.local',
            recipientEmails: (msg.to || []).map((a) => a.address).filter(Boolean),
            ccEmails: (msg.cc || []).map((a) => a.address).filter(Boolean),
            dateIso:
              typeof msg.date === 'number' && Number.isFinite(msg.date) && msg.date > 0
                ? new Date(msg.date).toISOString()
                : new Date().toISOString(),
            snippet: msg.snippet || (msg.bodyText || '').slice(0, 160),
            isRead: !msg.flags?.unread,
            isStarred: Boolean(msg.flags?.starred),
            hasAttachments: (msg.attachments || []).length > 0,
            attachments: (msg.attachments || []).map((a, idx) => ({
              id: `${emailId}_att_${idx}`,
              filename: a.filename || `attachment-${idx + 1}`,
              mimeType: a.mimeType || 'application/octet-stream',
              sizeBytes: a.sizeBytes || 0,
              contentBase64: a.contentBase64,
              contentId: a.contentId,
            })),
            bodyHtml: msg.bodyHtml || '',
            plainText: msg.bodyText || '',
            category: 'focused',
          })
          importedCount++
        }
        return { ok: true, importedCount, format: effectiveFormat }
      } catch (err: any) {
        return {
          ok: false,
          importedCount: 0,
          format: effectiveFormat,
          error: err?.message || `Không thể nhập tệp .${effectiveFormat}`,
        }
      }
    },
  )

  ipcMain.handle(
    VUA_MAIL_IPC.EXPORT_FOLDER_MBOX,
    async (_evt, folderIdOrAccountId: string, scope?: 'inbox' | 'sent' | 'all') => {
      try {
        let emails: EmailMessage[]
        if (scope) {
          const allFolders = await storage.getFolders(
            folderIdOrAccountId === 'all_accounts' ? undefined : folderIdOrAccountId,
          )
          const targetFolders =
            scope === 'all'
              ? allFolders.filter((f) => f.kind !== 'trash' && f.kind !== 'junk')
              : allFolders.filter((f) => f.kind === scope)
          const batches = await Promise.all(targetFolders.map((f) => storage.getEmails(f.id)))
          emails = batches.flat()
        } else {
          emails = await storage.getEmails(folderIdOrAccountId)
        }
        const saveDialog = await dialog.showSaveDialog({
          title: 'Xuất thư mục ra định dạng chuẩn MBOX (.mbox)',
          defaultPath: `vuaoffice-mailbox-${Date.now()}.mbox`,
          filters: [{ name: 'MBOX Mailbox (*.mbox)', extensions: ['mbox'] }],
        })
        if (saveDialog.canceled || !saveDialog.filePath) {
          return { saved: false, canceled: true, count: 0 }
        }
        const emlInputs = await Promise.all(
          emails.map(async (em) => {
            const body = await storage.getEmailBody(em.id)
            return {
              from: em.senderName ? `${em.senderName} <${em.senderEmail}>` : em.senderEmail,
              to: em.recipientEmails || [],
              cc: em.ccEmails || [],
              subject: em.subject || '',
              date: new Date(em.dateIso),
              bodyHtml: body?.html || '',
              bodyText: body?.plainText || em.snippet || '',
              messageId: `<${em.id}@vuaoffice.local>`,
            }
          }),
        )
        const mboxText = buildMbox(emlInputs)
        writeFileSync(saveDialog.filePath, mboxText, 'utf-8')
        return { saved: true, filePath: saveDialog.filePath, count: emlInputs.length }
      } catch (err: any) {
        return { saved: false, count: 0, error: err?.message || 'Lỗi xuất tệp .mbox' }
      }
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.UPDATE_UNREAD_BADGE, async (_evt, unreadCount?: number) => {
    const count =
      typeof unreadCount === 'number' && Number.isFinite(unreadCount)
        ? Math.max(0, Math.round(unreadCount))
        : await storage.getTotalUnreadCount()
    try {
      if (typeof app?.setBadgeCount === 'function') {
        app.setBadgeCount(count)
      }
    } catch {
      // Nền tảng không hỗ trợ badge
    }
    return count
  })

  // --- Batch 2.4: S/MIME, Smart Folders, Mute/CleanUp/Sweep, Notes, CalDAV/CardDAV/Odoo Dir, Autodiscover ---
  ipcMain.handle(VUA_MAIL_IPC.VERIFY_SMIME, async (_evt, emailId: string) => {
    const email = storage.storage.getEmailById(emailId)
    if (!email) {
      return {
        ok: false,
        isSigned: false,
        isEncrypted: false,
        validSignatureFormat: false,
        error: 'Không tìm thấy email để kiểm tra chữ ký S/MIME.',
      }
    }
    const hydrated = (email.attachments || []).map((a: EmailAttachment) =>
      storage.hydrateAttachment(a),
    )
    const body = await storage.getEmailBody(emailId)
    const inspected = inspectSmimeAttachments(hydrated, body?.rawHeaders)
    const targetAtt = inspected.signatureAttachment || inspected.encryptedAttachment
    return verifySmimeAttachmentNode({
      contentBase64: targetAtt?.contentBase64,
      filename: targetAtt?.filename,
      isSigned: inspected.isSigned,
      isEncrypted: inspected.isEncrypted,
    })
  })

  ipcMain.handle(VUA_MAIL_IPC.GET_SMART_FOLDERS, async () => {
    return storage.getSmartFolders()
  })

  ipcMain.handle(VUA_MAIL_IPC.UPSERT_SMART_FOLDER, async (_evt, folder: any) => {
    return storage.upsertSmartFolder(folder)
  })

  ipcMain.handle(VUA_MAIL_IPC.DELETE_SMART_FOLDER, async (_evt, id: string) => {
    return storage.deleteSmartFolder(id)
  })

  ipcMain.handle(VUA_MAIL_IPC.MUTE_THREAD, async (_evt, emailId: string, muted: boolean) => {
    return storage.muteThread(emailId, Boolean(muted))
  })

  ipcMain.handle(VUA_MAIL_IPC.CLEAN_UP_THREAD, async (_evt, emailId: string) => {
    return storage.cleanUpThread(emailId)
  })

  ipcMain.handle(
    VUA_MAIL_IPC.SWEEP_SENDER,
    async (
      _evt,
      senderEmail: string,
      mode: 'move_all' | 'keep_latest' | 'delete_older_10d',
      targetFolderId?: string,
    ) => {
      return storage.sweepSender(senderEmail, mode, targetFolderId)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.GET_NOTES, async (_evt, accountId?: string) => {
    return storage.getNotes(accountId)
  })

  ipcMain.handle(VUA_MAIL_IPC.UPSERT_NOTE, async (_evt, note: any) => {
    return storage.upsertNote(note)
  })

  ipcMain.handle(VUA_MAIL_IPC.DELETE_NOTE, async (_evt, id: string) => {
    return storage.deleteNote(id)
  })

  ipcMain.handle(VUA_MAIL_IPC.SYNC_CALDAV, async (_evt, config: any) => {
    const localEvents = await storage.getCalendarEvents(config?.accountId)
    const res = await syncCalDavTwoWay(config, localEvents)
    for (const ev of res.pulledEvents) {
      await storage.upsertCalendarEvent({
        ...ev,
        accountId: config?.accountId,
        feedId: config?.id,
        calendarName: config?.name || ev.calendarName || 'CalDAV',
      })
    }
    return {
      pulled: res.pulledEvents.length,
      pushed: res.pushedCount,
      error: res.error,
    }
  })

  ipcMain.handle(VUA_MAIL_IPC.SYNC_CARDDAV, async (_evt, config: any) => {
    const localContacts = await storage.getContacts(config?.accountId)
    const res = await syncCardDavTwoWay(config, localContacts)
    for (const c of res.pulledContacts) {
      await storage.upsertContact({
        ...c,
        accountId: config?.accountId,
      })
    }
    return {
      pulled: res.pulledContacts.length,
      pushed: res.pushedCount,
      error: res.error,
    }
  })

  ipcMain.handle(
    VUA_MAIL_IPC.SEARCH_ORG_DIRECTORY,
    async (_evt, query: string, config?: any) => {
      const settings = await storage.getMailSettings()
      const effectiveCfg = config || settings.orgDirectoryConfig
      if (!effectiveCfg?.enabled || !effectiveCfg?.baseUrl) {
        return { contacts: [], error: 'Chưa bật hoặc chưa cấu hình Danh bạ tổ chức (Odoo/LDAP).' }
      }
      return searchOdooOrgDirectory(effectiveCfg, query)
    },
  )

  ipcMain.handle(VUA_MAIL_IPC.AUTODISCOVER_ACCOUNT, async (_evt, email: string) => {
    return autodiscoverMailServer(email)
  })

  // Silence unused import warning for buildEmlTemplate (re-exported for renderer/tests via mail-engine)
  void buildEmlTemplate
}
