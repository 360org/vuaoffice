import React, { useCallback, useEffect, useState } from 'react'
import {
  STANDARD_FOLDER_LABELS,
  type EmailAccount,
  type EmailAttachment,
  type EmailBody,
  type EmailFlagStatus,
  type EmailMessage,
  type EmailPriority,
  type MailFolder,
} from '../../../../shared/types'
import { buildReplyOrForwardDraft } from '../../utils/mail-search-thread'
import { ComposeModal, runAiDraftRequest } from '../compose/ComposeModal'
import { IconMail, IconMaximize, IconMinimize, IconX } from '../common/MailIcons'
import { ReadingPane } from './ReadingPane'
import '../../styles/mail-theme.css'

interface PopoutEmailWindowProps {
  emailId: string
  /** Khi mở dạng popup nổi bên trong VuaOffice thay vì cửa sổ OS riêng */
  onClose?: () => void
  /** Đồng bộ lại danh sách thư bên ngoài khi thao tác xoá/lưu trữ/ghim/cờ từ popup */
  onEmailMutated?: () => void
}

export const PopoutEmailWindow: React.FC<PopoutEmailWindowProps> = ({
  emailId,
  onClose,
  onEmailMutated,
}) => {
  const isInAppModal = typeof onClose === 'function'
  const [isExpanded, setIsExpanded] = useState(false)
  const [email, setEmail] = useState<EmailMessage | null>(null)
  const [body, setBody] = useState<EmailBody | null>(null)
  const [accounts, setAccounts] = useState<EmailAccount[]>([])
  const [folderLabel, setFolderLabel] = useState<string>('')
  const [isTrashFolder, setIsTrashFolder] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingBody, setIsLoadingBody] = useState(true)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; message: string } | null>(null)
  const [composeState, setComposeState] = useState<{
    isOpen: boolean
    accountId?: string
    to?: string
    cc?: string
    subject?: string
    body?: string
    bodyHtml?: string
  }>({ isOpen: false })

  const closePopup = useCallback(() => {
    if (onClose) {
      onClose()
    } else {
      window.close()
    }
  }, [onClose])

  const showNotice = useCallback((type: 'info' | 'error', message: string) => {
    setNotice({ type, message })
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 3600)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const api = window.vuaMail
      if (!api) {
        setIsLoading(false)
        setIsLoadingBody(false)
        return
      }
      setIsLoading(true)
      setIsLoadingBody(true)
      try {
        const [foundEmail, fetchedBody, accList] = await Promise.all([
          api.getEmailById ? api.getEmailById(emailId) : Promise.resolve(null),
          api.getEmailBody(emailId).catch(() => null),
          api.getAccounts().catch(() => [] as EmailAccount[]),
        ])
        if (cancelled) return
        setAccounts(accList)
        setEmail(foundEmail)
        setBody(fetchedBody)
        setIsLoading(false)
        setIsLoadingBody(false)

        if (foundEmail) {
          if (!isInAppModal) {
            document.title = `${(foundEmail.subject || '').trim() || '(Không có tiêu đề)'} — GenOffice Mail`
          }
          if (!foundEmail.isRead) {
            setEmail((prev) => (prev ? { ...prev, isRead: true } : prev))
            void api.markRead(foundEmail.id, true).catch(() => {})
          }
          try {
            const folders: MailFolder[] = await api.getFolders(foundEmail.accountId)
            if (!cancelled) {
              const matched = folders.find((f) => f.id === foundEmail.folderId)
              if (matched) {
                setFolderLabel(STANDARD_FOLDER_LABELS[matched.kind] || matched.name)
                setIsTrashFolder(matched.kind === 'trash')
              }
            }
          } catch {
            // Optional metadata
          }
        }
      } catch {
        if (!cancelled) {
          setIsLoading(false)
          setIsLoadingBody(false)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [emailId])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        if (email && window.vuaMail?.printEmail) {
          void window.vuaMail.printEmail(email.id)
        }
      } else if (e.key === 'Escape' && !composeState.isOpen) {
        const hasOpenOverlay = Boolean(
          document.querySelector('.mail-cat-popover, .mail-lightbox-overlay'),
        )
        if (!hasOpenOverlay) {
          closePopup()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [composeState.isOpen, email, closePopup])

  const activeAccount =
    accounts.find((a) => a.id === email?.accountId) ||
    accounts.find((a) => a.isDefault) ||
    accounts[0]

  const openDraft = (mode: 'reply' | 'replyAll' | 'forward', prefixText?: string) => {
    if (!email) return
    const draft = buildReplyOrForwardDraft(email, body, mode, activeAccount?.email, prefixText)
    setComposeState({
      isOpen: true,
      accountId: draft.accountId,
      to: draft.to,
      cc: draft.cc,
      subject: draft.subject,
      body: draft.body,
      bodyHtml: draft.bodyHtml,
    })
  }

  const handleTogglePin = async () => {
    if (!email || !window.vuaMail?.updateEmailMeta) return
    const nextPinned = !email.isPinned
    const updated = await window.vuaMail.updateEmailMeta(email.id, { isPinned: nextPinned })
    setEmail(updated || { ...email, isPinned: nextPinned })
    onEmailMutated?.()
  }

  const handleCycleFlag = async () => {
    if (!email || !window.vuaMail?.updateEmailMeta) return
    const curr: EmailFlagStatus = email.flagStatus || (email.isStarred ? 'flagged' : 'none')
    const next: EmailFlagStatus =
      curr === 'none' ? 'flagged' : curr === 'flagged' ? 'completed' : 'none'
    const updated = await window.vuaMail.updateEmailMeta(email.id, { flagStatus: next })
    setEmail(updated || { ...email, flagStatus: next, isStarred: next === 'flagged' })
    onEmailMutated?.()
  }

  const handleToggleCategory = async (categoryId: string) => {
    if (!email || !window.vuaMail?.updateEmailMeta) return
    const current = new Set(email.categories || [])
    if (current.has(categoryId)) current.delete(categoryId)
    else current.add(categoryId)
    const nextCats = Array.from(current)
    const updated = await window.vuaMail.updateEmailMeta(email.id, { categories: nextCats })
    setEmail(updated || { ...email, categories: nextCats })
  }

  const handlePreviewAttachment = async (att: EmailAttachment) => {
    if (!window.vuaMail?.openAttachment || !email) return
    const ok = await window.vuaMail.openAttachment(att, email.id)
    if (!ok) {
      showNotice('error', `Không thể mở tệp "${att.filename}".`)
    }
  }

  const handleSaveAttachment = async (att: EmailAttachment) => {
    if (!window.vuaMail?.saveAttachment || !email) return
    const res = await window.vuaMail.saveAttachment(att, email.id)
    if (res?.saved) {
      showNotice('info', `Đã lưu "${att.filename}".`)
    } else if (res && !res.canceled && res.error) {
      showNotice('error', res.error)
    }
  }

  const handleArchive = async () => {
    if (!email || !window.vuaMail) return
    await window.vuaMail.archiveEmail(email.id)
    onEmailMutated?.()
    closePopup()
  }

  const handleDelete = async () => {
    if (!email || !window.vuaMail) return
    await window.vuaMail.deleteEmail(email.id)
    onEmailMutated?.()
    closePopup()
  }

  const handleRestore = async () => {
    if (!email || !window.vuaMail) return
    await window.vuaMail.restoreEmail(email.id)
    showNotice('info', 'Đã khôi phục thư về hộp thư ban đầu.')
    setIsTrashFolder(false)
    onEmailMutated?.()
  }

  const handlePrint = async () => {
    if (!email || !window.vuaMail?.printEmail) return
    await window.vuaMail.printEmail(email.id)
  }

  const handleSaveEml = async () => {
    if (!email || !window.vuaMail?.saveEmailEml) return
    const ok = await window.vuaMail.saveEmailEml(email.id)
    if (ok) showNotice('info', 'Đã xuất tệp thư (.eml).')
  }

  const handleTriggerAiSummary = async () => {
    if (!email) return
    const api = window.vuaMail
    if (!api?.getAiSettings || (!api?.aiChat && !api?.aiStream)) {
      showNotice('info', 'Mở Genspark AI tại cửa sổ chính để tóm tắt bằng AI.')
      return
    }
    setAiSummary('Đang phân tích và tóm tắt nội dung thư...')
    try {
      const settings = await api.getAiSettings()
      const contentText = (body?.plainText || email.snippet || '').slice(0, 6000)
      const res = await runAiDraftRequest(
        api,
        settings,
        'Bạn là trợ lý Genspark AI. Tóm tắt ngắn gọn email bằng tiếng Việt trong 3-4 gạch đầu dòng rõ ràng, nêu rõ các việc cần xử lý.',
        `Tiêu đề: ${email.subject}\nNgười gửi: ${email.senderName} <${email.senderEmail}>\nNội dung:\n${contentText}`,
      )
      setAiSummary(
        res.ok && res.content
          ? res.content
          : res.error || 'Không thể tóm tắt nội dung thư này.',
      )
    } catch {
      setAiSummary('Không thể kết nối VuaAI lúc này. Vui lòng thử lại sau.')
    }
  }

  const handleSendDraft = async (draft: {
    accountId?: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    requestReadReceipt?: boolean
  }) => {
    if (!window.vuaMail) return
    const targetAccountId = draft.accountId || activeAccount?.id
    if (!targetAccountId) return
    const res = await window.vuaMail.sendEmail({
      accountId: targetAccountId,
      to: draft.to,
      cc: draft.cc,
      bcc: draft.bcc,
      subject: draft.subject,
      bodyHtml: draft.bodyHtml,
      attachments: draft.attachments,
      priority: draft.priority,
      requestReadReceipt: draft.requestReadReceipt,
    })
    if (res.success && res.smtpSent !== false) {
      showNotice('info', 'Đã gửi thư phản hồi thành công.')
    } else {
      showNotice('error', res.error || 'Chưa gửi được qua SMTP — đã lưu vào Hộp thư đi.')
    }
  }

  const handleQuickSmartReply = async (replyText: string) => {
    if (!email || !window.vuaMail || !activeAccount) return
    const safeHtml = `<p>${replyText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>`
    const draft = buildReplyOrForwardDraft(email, body, 'reply', activeAccount.email)
    await handleSendDraft({
      accountId: activeAccount.id,
      to: [email.senderEmail],
      subject: draft.subject,
      bodyHtml: `${safeHtml}${draft.bodyHtml || ''}`,
    })
  }

  const shellContent = (
    <div
      className={`popout-email-shell${isInAppModal ? ' is-modal' : ''}${isInAppModal && isExpanded ? ' is-expanded' : ''}`}
      onClick={isInAppModal ? (e) => e.stopPropagation() : undefined}
    >
      <header className="popout-email-bar">
        <div className="popout-email-bar-left">
          <span className="popout-email-brand">
            <IconMail size={15} />
            <span>GenOffice Mail</span>
          </span>
          {folderLabel && <span className="popout-email-pill">{folderLabel}</span>}
          {activeAccount?.email && (
            <span className="popout-email-account" title={activeAccount.email}>
              {activeAccount.email}
            </span>
          )}
        </div>
        <div className="popout-email-bar-right">
          {notice && (
            <span
              role="status"
              className={`popout-email-notice ${notice.type === 'error' ? 'is-error' : 'is-info'}`}
            >
              {notice.message}
            </span>
          )}
          {isInAppModal && (
            <button
              type="button"
              className="popout-email-close-btn"
              onClick={() => setIsExpanded((prev) => !prev)}
              title={isExpanded ? 'Thu về kích thước vừa trong GenOffice' : 'Mở rộng khung đọc trong GenOffice'}
              aria-label={isExpanded ? 'Thu về kích thước vừa' : 'Mở rộng khung đọc'}
            >
              {isExpanded ? <IconMinimize size={13} /> : <IconMaximize size={13} />}
              <span>{isExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
            </button>
          )}
          <button
            type="button"
            className="popout-email-close-btn"
            onClick={closePopup}
            title="Đóng cửa sổ thư (Esc)"
          >
            <IconX size={14} />
            <span>Đóng</span>
          </button>
        </div>
      </header>

      <main className="popout-email-stage">
        {isLoading ? (
          <div className="popout-email-state">Đang tải nội dung thư...</div>
        ) : !email ? (
          <div className="popout-email-state">
            Không tìm thấy thư này trong hộp thư cục bộ.
          </div>
        ) : (
          <ReadingPane
            email={email}
            body={body}
            aiSummary={aiSummary}
            isLoadingBody={isLoadingBody}
            activeAccountEmail={activeAccount?.email}
            targetAccountEmail={activeAccount?.email}
            isTrashFolder={isTrashFolder}
            onTriggerAiSummary={() => {
              void handleTriggerAiSummary()
            }}
            onSmartReply={(text) => {
              void handleQuickSmartReply(text)
            }}
            onPreviewAttachment={(att) => {
              void handlePreviewAttachment(att)
            }}
            onSaveAttachment={(att) => {
              void handleSaveAttachment(att)
            }}
            onReply={() => openDraft('reply')}
            onReplyAll={() => openDraft('replyAll')}
            onForward={() => openDraft('forward')}
            onExpandReply={(text) => openDraft('reply', text)}
            onTogglePin={() => {
              void handleTogglePin()
            }}
            onCycleFlag={() => {
              void handleCycleFlag()
            }}
            onToggleCategory={(catId) => {
              void handleToggleCategory(catId)
            }}
            onArchive={() => {
              void handleArchive()
            }}
            onDelete={() => {
              void handleDelete()
            }}
            onRestore={() => {
              void handleRestore()
            }}
            onPrint={() => {
              void handlePrint()
            }}
            onSaveEml={() => {
              void handleSaveEml()
            }}
          />
        )}
      </main>

      <ComposeModal
        isOpen={composeState.isOpen}
        accounts={accounts}
        initialAccountId={composeState.accountId || activeAccount?.id}
        initialTo={composeState.to}
        initialCc={composeState.cc}
        initialSubject={composeState.subject}
        initialBody={composeState.body}
        initialBodyHtml={composeState.bodyHtml}
        onClose={() => setComposeState({ isOpen: false })}
        onSend={(draft) => {
          void handleSendDraft(draft)
        }}
      />
    </div>
  )

  if (isInAppModal) {
    return (
      <div
        className="popout-email-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={email?.subject ? `Đọc thư: ${email.subject}` : 'Popup đọc thư'}
        onClick={() => {
          if (!composeState.isOpen) closePopup()
        }}
      >
        {shellContent}
      </div>
    )
  }

  return shellContent
}
