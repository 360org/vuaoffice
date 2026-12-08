import { rendererUrl } from '@genoffice/electron-utils'
import { parseEml } from '@genoffice/mail-engine'
import { BrowserWindow, WebContentsView, app, nativeTheme, type WebContents } from 'electron'
import * as fs from 'node:fs'
import { basename, join } from 'node:path'
import { VUA_MAIL_IPC } from '../shared/ipc-events'
import type { EmailBody, EmailMessage, ExternalMailFilePayload, MailtoPayload } from '../shared/types'
import { parseMailtoUrl, parseVcard } from '../shared/mail-batch23-utils'
import { AsyncMailStorage } from './db/async-storage'
import { SQLiteMailStorage } from './db/sqlite-storage'
import { registerMailIpc } from './ipc/mail-ipc'
import { MailSyncOrchestrator } from './network/mail-sync-orchestrator'
import { TokenStore } from './auth/token-store'

let asyncMailStorage: AsyncMailStorage | null = null
let syncOrchestrator: MailSyncOrchestrator | null = null
let tokenStore: TokenStore | null = null
const mailRenderers = new Set<WebContents>()
const popoutWindows = new Map<string, BrowserWindow>()
let pendingMailtoPayload: MailtoPayload | null = null
let pendingExternalFilePayload: ExternalMailFilePayload | null = null

export function syncOsUnreadBadge(): number {
  try {
    if (!asyncMailStorage) return 0
    const count = asyncMailStorage.storage.getTotalUnreadCount()
    if (typeof app?.setBadgeCount === 'function') {
      app.setBadgeCount(count)
    }
    return count
  } catch {
    return 0
  }
}

export function handleMailtoUrl(rawUrl: string): boolean {
  const payload = parseMailtoUrl(rawUrl)
  if (!payload) return false
  let delivered = false
  for (const wc of mailRenderers) {
    if (!wc.isDestroyed()) {
      wc.send(VUA_MAIL_IPC.MAILTO_RECEIVED, payload)
      delivered = true
    }
  }
  if (!delivered) {
    pendingMailtoPayload = payload
  }
  return true
}

export function handleExternalMailFile(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false
    const lower = filePath.toLowerCase()
    const asyncStorage = initMailBackend()
    let payload: ExternalMailFilePayload | null = null

    if (lower.endsWith('.ics')) {
      const icsText = fs.readFileSync(filePath, 'utf-8')
      const imported = asyncStorage.storage.importIcsText(icsText, { calendarName: basename(filePath) })
      payload = {
        kind: 'ics',
        filePath,
        importedCount: imported.length,
        summary: `Đã nhập ${imported.length} sự kiện lịch từ ${basename(filePath)}`,
      }
    } else if (lower.endsWith('.vcf')) {
      const vcfText = fs.readFileSync(filePath, 'utf-8')
      const parsed = parseVcard(vcfText)
      for (const item of parsed) {
        asyncStorage.storage.upsertContact(item)
      }
      payload = {
        kind: 'vcf',
        filePath,
        importedCount: parsed.length,
        summary: `Đã nhập ${parsed.length} liên hệ từ ${basename(filePath)}`,
      }
    } else if (lower.endsWith('.emltpl')) {
      payload = {
        kind: 'emltpl',
        filePath,
        importedCount: 1,
        summary: `Mở mẫu thư ${basename(filePath)}`,
      }
    } else {
      return false
    }

    let delivered = false
    for (const wc of mailRenderers) {
      if (!wc.isDestroyed()) {
        wc.send(VUA_MAIL_IPC.EXTERNAL_FILE_OPENED, payload)
        delivered = true
      }
    }
    if (!delivered) {
      pendingExternalFilePayload = payload
    }
    return true
  } catch (err) {
    console.error('[VuaMail] Failed to handle external mail file:', filePath, err)
    return false
  }
}

function registerMailRenderer(wc: WebContents): void {
  mailRenderers.add(wc)
  wc.once('did-finish-load', () => {
    if (pendingMailtoPayload && !wc.isDestroyed()) {
      wc.send(VUA_MAIL_IPC.MAILTO_RECEIVED, pendingMailtoPayload)
      pendingMailtoPayload = null
    }
    if (pendingExternalFilePayload && !wc.isDestroyed()) {
      wc.send(VUA_MAIL_IPC.EXTERNAL_FILE_OPENED, pendingExternalFilePayload)
      pendingExternalFilePayload = null
    }
    syncOsUnreadBadge()
  })
  wc.once('destroyed', () => {
    mailRenderers.delete(wc)
  })
}

async function openEmailPopoutWindow(emailId: string, title: string): Promise<boolean> {
  const existing = popoutWindows.get(emailId)
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore()
    existing.focus()
    return true
  }

  const parentWin = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
  const popupWin = new BrowserWindow({
    width: 1020,
    height: 760,
    minWidth: 680,
    minHeight: 500,
    parent: parentWin && !parentWin.isDestroyed() ? parentWin : undefined,
    fullscreen: false,
    fullscreenable: false,
    title,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#18181b' : '#ffffff',
    webPreferences: {
      preload: runtime.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  popoutWindows.set(emailId, popupWin)
  popupWin.once('closed', () => {
    popoutWindows.delete(emailId)
  })

  popupWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  popupWin.webContents.on('will-navigate', (event) => event.preventDefault())
  popupWin.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[MailPopout] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`)
  })

  registerMailRenderer(popupWin.webContents)

  if (runtime.rendererUrl) {
    await popupWin.loadURL(rendererUrl(runtime.rendererUrl, 'mail', { popoutEmailId: emailId }))
  } else {
    try {
      await popupWin.loadURL(rendererUrl(undefined, 'mail', { popoutEmailId: emailId }))
    } catch {
      if (runtime.rendererFile) {
        await popupWin.loadFile(runtime.rendererFile, { query: { popoutEmailId: emailId } })
      }
    }
  }

  return true
}

/**
 * Mở tệp .eml trực tiếp từ Finder / Windows Explorer ("Open With → VuaOffice")
 * bằng cửa sổ đọc thư chuẩn VuaOffice Mail mà không làm lẫn vào hộp thư cục bộ.
 */
export async function openEmlFilePopout(filePath: string): Promise<boolean> {
  try {
    if (!fs.existsSync(filePath)) return false
    const asyncStorage = initMailBackend()
    const rawBuf = fs.readFileSync(filePath)
    const parsed = parseEml(rawBuf)
    const rawEml = rawBuf.toString('utf-8')
    const ephemeralId = `eml_file_${Buffer.from(filePath).toString('base64url').slice(0, 32)}`
    const attachments = (parsed.attachments || []).map((att, idx) => ({
      id: `${ephemeralId}_att_${idx}`,
      filename: att.filename || `attachment-${idx + 1}`,
      mimeType: att.mimeType || 'application/octet-stream',
      sizeBytes: att.sizeBytes || 0,
      contentBase64: att.contentBase64,
      contentId: att.contentId,
    }))
    const plain = (parsed.bodyText || '').trim()
    const htmlStr = parsed.bodyHtml || ''
    const snippet =
      plain.slice(0, 200) ||
      htmlStr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
    const parsedDateIso =
      typeof parsed.date === 'number' && Number.isFinite(parsed.date) && parsed.date > 0
        ? new Date(parsed.date).toISOString()
        : new Date().toISOString()
    const email: EmailMessage = {
      id: ephemeralId,
      accountId: 'eml_external',
      folderId: 'eml_external',
      threadId: parsed.threadId || parsed.messageId || ephemeralId,
      subject: parsed.subject || basename(filePath),
      senderName: parsed.from?.name || parsed.from?.address || 'Người gửi',
      senderEmail: parsed.from?.address || '',
      recipientEmails: (parsed.to || []).map((a) => a.address).filter(Boolean),
      ccEmails: (parsed.cc || []).map((a) => a.address).filter(Boolean),
      snippet,
      dateIso: parsedDateIso,
      isRead: true,
      isStarred: false,
      isImportant: false,
      hasAttachments: attachments.length > 0,
      attachments,
      category: 'focused',
    }
    const body: EmailBody = {
      emailId: ephemeralId,
      plainText: plain,
      html: htmlStr,
      rawHeaders: rawEml.split(/\r?\n\r?\n/)[0] || undefined,
    }
    asyncStorage.storage.registerEphemeralEml(email, body)
    return openEmailPopoutWindow(ephemeralId, `${email.subject} — GenOffice Mail`)
  } catch (err) {
    console.error('[VuaMail] Failed to open .eml file:', filePath, err)
    return false
  }
}

export interface MailRuntimeConfig {
  preloadPath: string
  rendererUrl?: string | undefined
  rendererFile: string
  openDocumentPath?: (filePath: string) => boolean
}

let runtime: MailRuntimeConfig = {
  preloadPath: join(__dirname, '../preload/index.js'),
  rendererUrl: process.env.MAIL_RENDERER_URL,
  rendererFile: join(__dirname, '../renderer/index.html'),
}

export function configureMailRuntime(config: MailRuntimeConfig): void {
  runtime = config
}

export function initMailBackend(): AsyncMailStorage {
  if (!asyncMailStorage) {
    // 1. Single unified SQLite storage instance (Single Source of Truth)
    const unifiedStorage = new SQLiteMailStorage()
    asyncMailStorage = new AsyncMailStorage(unifiedStorage)
    tokenStore = new TokenStore()

    // 2. Orchestrator and IPC share the EXACT same storage and token store
    syncOrchestrator = new MailSyncOrchestrator(
      unifiedStorage,
      tokenStore,
      (status) => {
        syncOsUnreadBadge()
        for (const wc of mailRenderers) {
          if (!wc.isDestroyed()) {
            wc.send(VUA_MAIL_IPC.SYNC_COMPLETED, status)
          }
        }
      },
      (progress) => {
        for (const wc of mailRenderers) {
          if (!wc.isDestroyed()) {
            wc.send(VUA_MAIL_IPC.SYNC_PROGRESS, progress)
          }
        }
      },
    )
    syncOrchestrator.startSyncLoop(60000)

    registerMailIpc(
      asyncMailStorage,
      syncOrchestrator,
      tokenStore,
      (filePath) => {
        if (runtime.openDocumentPath) {
          return runtime.openDocumentPath(filePath)
        }
        return false
      },
      openEmailPopoutWindow,
    )
  }
  return asyncMailStorage
}

export function createMailView(): WebContentsView {
  initMailBackend()

  const view = new WebContentsView({
    webPreferences: {
      preload: runtime.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.on('will-navigate', (event) => event.preventDefault())

  view.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[MailView] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`)
  })

  registerMailRenderer(view.webContents)
  void view.webContents.loadURL(rendererUrl(runtime.rendererUrl, 'mail'))

  return view
}

export function startMailStandalone(): void {
  void app.whenReady().then(() => {
    initMailBackend()
    const win = new BrowserWindow({
      width: 1200,
      height: 800,
      minWidth: 900,
      minHeight: 600,
      title: 'GenOffice Mail',
      webPreferences: {
        preload: runtime.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    })

    registerMailRenderer(win.webContents)
    if (runtime.rendererUrl) {
      void win.loadURL(runtime.rendererUrl)
    } else if (runtime.rendererFile) {
      void win.loadFile(runtime.rendererFile)
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
