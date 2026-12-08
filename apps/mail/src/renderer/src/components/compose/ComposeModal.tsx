import React, { useState, useEffect, useRef, useMemo } from 'react'
import type {
  ContactGroup,
  ContactInfo,
  EmailAccount,
  EmailAttachment,
  EmailPriority,
  EmailSensitivity,
  MailAppSettings,
  MailAutoCorrectRule,
  MailSignature,
  VuaMailApi,
} from '../../../../shared/types'
import {
  applyAutoCorrectToWord,
  checkComposeAccessibility,
  DEFAULT_AUTOCORRECT_RULES,
  evaluateMailTips,
  predictInlineCompletion,
  SENSITIVITY_LABELS,
} from '../../../../shared/mail-batch24-utils'
import {
  IconSparkles,
  IconX,
  IconLink,
  IconList,
  IconListOrdered,
  IconSend,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconAlignLeft,
  IconAlignCenter,
  IconAlignRight,
  IconAlignJustify,
  IconQuote,
  IconCode,
  IconUndo,
  IconRedo,
  IconImage,
  IconTable,
  IconPaperclip,
  IconSignature,
  IconTemplate,
} from '../common/MailIcons'
import { AttachmentFileIcon } from '../common/AttachmentFileIcon'
import {
  isValidEmailAddress,
  mergeUniqueRecipients,
  parseRecipientInput,
  RecipientChipsInput,
} from './RecipientChipsInput'
import {
  getStoredSignatures,
  getStoredTemplates,
  type EmailTemplate,
} from '../../services/template-store'
import {
  buildHtmlTable,
  detectForgottenAttachment,
  extractMentionsFromHtml,
  replaceOrInsertSignatureHtml,
  resolveDefaultSignatureForAccount,
} from '../../utils/compose-helpers'

const DOC_TEXT_COLORS = [
  '#0f172a', '#334155', '#64748b', '#94a3b8', '#ffffff',
  '#0077cd', '#0284c7', '#2563eb', '#4f46e5', '#7c3aed',
  '#00ce2c', '#16a34a', '#059669', '#0d9488', '#d97706',
  '#dc2626', '#e11d48', '#db2777', '#ea580c', '#854d0e',
]

const DOC_HIGHLIGHT_COLORS = [
  'transparent', '#fef08a', '#bbf7d0', '#bae6fd', '#ddd6fe',
  '#fecdd3', '#fed7aa', '#e2e8f0', '#fde047', '#86efac',
]

const QUICK_EMOJIS = [
  '😀', '😊', '👍', '🙏', '✅', '🎉', '🔥', '💡', '📌', '📎',
  '📅', '📊', '📝', '🚀', '✨', '❤️', '🤝', '👏', '⚠️', '❌',
]

interface ComposeModalProps {
  isOpen: boolean
  accounts?: EmailAccount[]
  initialDraftId?: string
  initialAccountId?: string
  initialTo?: string
  initialCc?: string
  initialBcc?: string
  initialSubject?: string
  initialBody?: string
  initialBodyHtml?: string
  initialAttachments?: EmailAttachment[]
  initialPriority?: EmailPriority
  initialRequestReadReceipt?: boolean
  initialSensitivity?: EmailSensitivity
  initialReplyTo?: string
  initialRedirectFromEmailId?: string
  sendAsAliases?: Record<string, string[]>
  autoCorrectRules?: MailAutoCorrectRule[]
  textPredictionEnabled?: boolean
  signatures?: MailSignature[]
  signatureDefaults?: MailAppSettings['signatureDefaults']
  onOpenSignatureManager?: () => void
  onDraftSaved?: (draftId: string, silent?: boolean) => void
  onDraftDiscarded?: (draftId?: string) => void
  onClose: () => void
  onSend: (draft: {
    draftId?: string
    accountId?: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    attachments?: EmailAttachment[]
    priority?: EmailPriority
    sensitivity?: EmailSensitivity
    replyTo?: string
    sendAsAlias?: string
    redirectFromEmailId?: string
    requestReadReceipt?: boolean
    requestDeliveryReceipt?: boolean
    scheduledSendAtIso?: string
    mentions?: string[]
  }) => void
}

/**
 * Kiểm tra thư đang soạn có nội dung thực sự (loại trừ khối chữ ký tự động chèn)
 * để tránh tạo bản nháp rỗng khi mở rồi đóng ngay mà chưa gõ gì.
 */
export function hasMeaningfulDraftContent(input: {
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  bodyHtml: string
  attachmentsCount: number
}): boolean {
  if (input.to.length > 0 || input.cc.length > 0 || input.bcc.length > 0) return true
  if (input.subject.trim().length > 0) return true
  if (input.attachmentsCount > 0) return true
  const withoutSig = (input.bodyHtml || '')
    .replace(/<div[^>]*data-vua-signature=["']1["'][^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return withoutSig.length > 0
}

export function resolvePreferredAccountId(
  accounts: EmailAccount[],
  initialAccountId?: string,
): string {
  return (
    (initialAccountId && accounts.find((a) => a.id === initialAccountId)?.id) ||
    accounts.find((a) => a.isDefault)?.id ||
    accounts.find((a) => Boolean(a.imapHost || a.smtpHost))?.id ||
    accounts[0]?.id ||
    ''
  )
}

export function shouldInitializeComposeSession(wasOpen: boolean, isOpen: boolean): boolean {
  return !wasOpen && isOpen
}

export function formatAiDraftToHtml(rawText: string): { parsedSubject?: string; html: string } {
  const text = rawText
    .trim()
    .replace(/^```(?:html|markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const lines = text.split(/\r?\n/)
  let parsedSubject: string | undefined
  let bodyStart = 0

  for (let i = 0; i < Math.min(lines.length, 3); i++) {
    const m = lines[i].match(/^(?:subject|tiêu đề|chủ đề)\s*:\s*(.+)$/i)
    if (m) {
      parsedSubject = m[1].trim()
      bodyStart = i + 1
      while (bodyStart < lines.length && !lines[bodyStart].trim()) bodyStart++
      break
    }
  }

  const bodyText = lines.slice(bodyStart).join('\n').trim()
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const safe = escapeHtml(p)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br/>')
      return `<p>${safe}</p>`
    })

  return {
    parsedSubject,
    html: paragraphs.join('') || '<p></p>',
  }
}

export function extractQuotedThreadHtml(currentHtml: string): string {
  if (!currentHtml) return ''
  const markers = [
    /<div\b[^>]*data-mail-quote=["']1["'][^>]*>/i,
    /<blockquote\b/i,
    /<div>\s*---\s*<\/div>/i,
    /---<br\s*\/?>/i,
    /----------\s*Thư chuyển tiếp\s*----------/i,
  ]
  for (const re of markers) {
    const match = re.exec(currentHtml)
    if (match && match.index >= 0) {
      return currentHtml.slice(match.index)
    }
  }
  return ''
}

export async function runAiDraftRequest(
  api: Pick<VuaMailApi, 'aiChat' | 'aiStream' | 'onAiStream'>,
  settings: any,
  system: string,
  user: string,
): Promise<{ ok: boolean; content?: string; error?: string }> {
  let primaryError: string | undefined
  if (api.aiChat) {
    try {
      const res = await api.aiChat({ settings, system, user })
      if (res?.ok && res.content?.trim()) {
        return { ok: true, content: res.content.trim() }
      }
      primaryError = res?.error
    } catch (err: any) {
      primaryError = err?.message
    }
  }

  // Fallback sang aiStream khi endpoint/proxy chỉ hỗ trợ SSE streaming (tránh lỗi "AI returned an empty response")
  const streamFn = api.aiStream
  const onStreamFn = api.onAiStream
  if (streamFn && onStreamFn) {
    return new Promise((resolve) => {
      const requestId = `compose_ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      let acc = ''
      let settled = false

      const finish = (result: { ok: boolean; content?: string; error?: string }) => {
        if (settled) return
        settled = true
        off?.()
        resolve(result)
      }

      const off = onStreamFn((chunk: any) => {
        if (!chunk || chunk.requestId !== requestId) return
        if (chunk.type === 'delta' && typeof chunk.text === 'string') {
          acc += chunk.text
        } else if (chunk.type === 'done') {
          const text = acc.trim()
          finish(
            text
              ? { ok: true, content: text }
              : { ok: false, error: primaryError || 'Genspark AI không trả về nội dung.' },
          )
        } else if (chunk.type === 'error') {
          finish({
            ok: false,
            error: chunk.error || primaryError || 'Lỗi gọi Genspark AI.',
          })
        }
      })

      Promise.resolve(
        streamFn({
          requestId,
          settings,
          system,
          messages: [{ role: 'user', content: user }],
        }),
      ).catch((err: any) => {
        finish({ ok: false, error: err?.message || primaryError || 'Lỗi kết nối Genspark AI.' })
      })
    })
  }

  return {
    ok: false,
    error: primaryError || 'Genspark AI không trả về nội dung. Vui lòng kiểm tra Cài đặt AI.',
  }
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  accounts = [],
  initialDraftId,
  initialAccountId,
  initialTo = '',
  initialCc = '',
  initialBcc = '',
  initialSubject = '',
  initialBody = '',
  initialBodyHtml = '',
  initialAttachments,
  initialPriority = 'normal',
  initialRequestReadReceipt = false,
  initialSensitivity = 'normal',
  initialReplyTo = '',
  initialRedirectFromEmailId,
  sendAsAliases = {},
  autoCorrectRules,
  textPredictionEnabled = true,
  signatures: propSignatures,
  signatureDefaults: propSignatureDefaults,
  onOpenSignatureManager,
  onDraftSaved,
  onDraftDiscarded,
  onClose,
  onSend,
}) => {
  const [fromAccountId, setFromAccountId] = useState('')
  const [toList, setToList] = useState<string[]>(() => parseRecipientInput(initialTo))
  const [ccList, setCcList] = useState<string[]>(() => parseRecipientInput(initialCc))
  const [bccList, setBccList] = useState<string[]>(() => parseRecipientInput(initialBcc))
  const [toDraft, setToDraft] = useState('')
  const [ccDraft, setCcDraft] = useState('')
  const [bccDraft, setBccDraft] = useState('')
  const [showCc, setShowCc] = useState(Boolean(initialCc))
  const [showBcc, setShowBcc] = useState(Boolean(initialBcc))
  const [subject, setSubject] = useState(initialSubject)
  const [bodyHtml, setBodyHtml] = useState(
    initialBody ? `<p>${initialBody.replace(/\n/g, '<br/>')}</p>` : '<p></p>',
  )
  const [aiPrompt, setAiPrompt] = useState('')
  const [isGeneratingAi, setIsGeneratingAi] = useState(false)
  const [aiDraftError, setAiDraftError] = useState<string | null>(null)
  const [lastAutoSaved, setLastAutoSaved] = useState<string | null>(null)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const draftIdRef = useRef<string | undefined>(initialDraftId)
  const lastSavedSnapshotRef = useRef<string>('')
  const isDiscardedOrSentRef = useRef(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const [headerCollapsed, setHeaderCollapsed] = useState(false)
  const [toolbarCollapsed, setToolbarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('vua_mail_compose_toolbar_collapsed') === '1'
    } catch {
      return false
    }
  })
  const toggleToolbarCollapsed = () => {
    setToolbarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('vua_mail_compose_toolbar_collapsed', next ? '1' : '0')
      } catch {
        // Bỏ qua nếu storage không khả dụng
      }
      if (next) setActivePopover(null)
      return next
    })
  }
  const [selectedHeading, setSelectedHeading] = useState('p')
  const [selectedFont, setSelectedFont] = useState('Segoe UI, -apple-system, sans-serif')
  const [selectedFontSize, setSelectedFontSize] = useState('3')
  const [lineSpacing, setLineSpacing] = useState('1.65')
  const [activePopover, setActivePopover] = useState<
    | null
    | 'signature'
    | 'template'
    | 'textColor'
    | 'highlight'
    | 'table'
    | 'link'
    | 'image'
    | 'emoji'
    | 'schedule'
  >(null)
  const [tableHover, setTableHover] = useState<{ r: number; c: number }>({ r: 3, c: 3 })
  const [linkUrlInput, setLinkUrlInput] = useState('')
  const [linkLabelInput, setLinkLabelInput] = useState('')
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [copiedFormat, setCopiedFormat] = useState<{
    fontFamily?: string
    fontSize?: string
    color?: string
    backgroundColor?: string
    fontWeight?: string
    fontStyle?: string
    textDecoration?: string
  } | null>(null)
  const [signatures, setSignatures] = useState<MailSignature[]>([])
  const [signatureDefaults, setSignatureDefaults] = useState<MailAppSettings['signatureDefaults']>({})
  const [activeSignatureId, setActiveSignatureId] = useState<string>('')
  const [templates, setTemplates] = useState<EmailTemplate[]>([])
  const [contactSuggestions, setContactSuggestions] = useState<ContactInfo[]>([])
  const [contactGroups, setContactGroups] = useState<ContactGroup[]>([])
  const [attachments, setAttachments] = useState<EmailAttachment[]>([])
  const [priority, setPriority] = useState<EmailPriority>('normal')
  const [sensitivity, setSensitivity] = useState<EmailSensitivity>(initialSensitivity)
  const [requestReadReceipt, setRequestReadReceipt] = useState(false)
  const [requestDeliveryReceipt, setRequestDeliveryReceipt] = useState(false)
  const [showReplyTo, setShowReplyTo] = useState(Boolean(initialReplyTo))
  const [replyToInput, setReplyToInput] = useState(initialReplyTo)
  const [selectedAlias, setSelectedAlias] = useState<string>('')
  const [inlinePrediction, setInlinePrediction] = useState<string | null>(null)
  const [a11yIssues, setA11yIssues] = useState<ReturnType<typeof checkComposeAccessibility> | null>(null)
  const [scheduledSendAtIso, setScheduledSendAtIso] = useState<string>('')
  const [customScheduleInput, setCustomScheduleInput] = useState<string>('')
  const [forgottenAttachmentWarning, setForgottenAttachmentWarning] = useState(false)
  const [oversizeLimitWarning, setOversizeLimitWarning] = useState(false)
  const [lastPasteInfo, setLastPasteInfo] = useState<{
    beforeHtml: string
    rawHtml: string
    plainText: string
    mode: 'source' | 'match' | 'plain'
  } | null>(null)
  const [selectedInlineImg, setSelectedInlineImg] = useState<HTMLImageElement | null>(null)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const imageFileInputRef = useRef<HTMLInputElement>(null)
  const savedRangeRef = useRef<Range | null>(null)
  const wasOpenRef = useRef(false)
  const isOpenRef = useRef(isOpen)
  const bodyHtmlRef = useRef(bodyHtml)
  const isReplyOrForwardRef = useRef(false)

  isOpenRef.current = isOpen

  const syncEditorContent = (nextHtml: string) => {
    bodyHtmlRef.current = nextHtml
    setBodyHtml(nextHtml)
    if (editorRef.current && editorRef.current.innerHTML !== nextHtml) {
      editorRef.current.innerHTML = nextHtml
    }
  }

  const saveSelectionRange = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange()
    }
  }

  const restoreSelectionRange = () => {
    if (!editorRef.current) return
    editorRef.current.focus()
    if (savedRangeRef.current) {
      const sel = window.getSelection()
      if (sel) {
        sel.removeAllRanges()
        sel.addRange(savedRangeRef.current)
      }
    }
  }

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    if (window.vuaMail?.getContacts) {
      void window.vuaMail
        .getContacts(fromAccountId || 'all_accounts')
        .then((list) => {
          if (!cancelled) setContactSuggestions(list)
        })
        .catch(() => {})
    }
    if (window.vuaMail?.getContactGroups) {
      void window.vuaMail
        .getContactGroups()
        .then((groups) => {
          if (!cancelled) setContactGroups(groups)
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [isOpen, fromAccountId])

  // Đồng bộ danh sách chữ ký từ props khi người dùng vừa chỉnh trong Cài đặt Chữ ký
  useEffect(() => {
    if (propSignatures && propSignatures.length > 0) {
      setSignatures(propSignatures)
    }
  }, [propSignatures])

  useEffect(() => {
    if (propSignatureDefaults) {
      setSignatureDefaults(propSignatureDefaults)
    }
  }, [propSignatureDefaults])

  // Chỉ khởi tạo lại biểu mẫu đúng 1 lần khi modal chuyển từ đóng -> mở.
  // Tránh việc background sync (cập nhật mảng accounts) hay thao tác phóng to/thu nhỏ
  // làm mất tiêu đề và nội dung nháp (kể cả nội dung VuaAI Pro vừa soạn xong).
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false
      return
    }
    if (!shouldInitializeComposeSession(wasOpenRef.current, isOpen)) {
      return
    }
    wasOpenRef.current = true

    const preferredAccountId = resolvePreferredAccountId(accounts, initialAccountId)
    const isReplyOrForward = Boolean(initialBodyHtml || initialBody) && !initialDraftId
    isReplyOrForwardRef.current = isReplyOrForward
    draftIdRef.current = initialDraftId || undefined
    lastSavedSnapshotRef.current = ''
    isDiscardedOrSentRef.current = false

    setFromAccountId(preferredAccountId)
    setValidationError(null)
    setAiDraftError(null)
    setAiPrompt('')
    setLastAutoSaved(initialDraftId ? 'đã nạp từ Thư nháp' : null)
    setIsSavingDraft(false)
    setIsExpanded(false)
    setIsMinimized(false)
    setHeaderCollapsed(false)
    setActivePopover(null)
    setCopiedFormat(null)
    setAttachments(initialAttachments ? [...initialAttachments] : [])
    setPriority(initialPriority || 'normal')
    setSensitivity(initialSensitivity || 'normal')
    setRequestReadReceipt(Boolean(initialRequestReadReceipt))
    setRequestDeliveryReceipt(false)
    setShowReplyTo(Boolean(initialReplyTo))
    setReplyToInput(initialReplyTo || '')
    setSelectedAlias('')
    setInlinePrediction(null)
    setA11yIssues(null)
    setScheduledSendAtIso('')
    setCustomScheduleInput('')
    setForgottenAttachmentWarning(false)
    setMentionQuery(null)
    setToList(parseRecipientInput(initialTo))
    setCcList(parseRecipientInput(initialCc))
    setBccList(parseRecipientInput(initialBcc))
    setToDraft('')
    setCcDraft('')
    setBccDraft('')
    setShowCc(Boolean(initialCc))
    setShowBcc(Boolean(initialBcc))
    setSubject(initialSubject)
    setTemplates(getStoredTemplates())

    const baseContent = initialBodyHtml
      ? initialBodyHtml
      : initialBody
        ? `<p>${initialBody.replace(/\n/g, '<br/>')}</p>`
        : '<p><br/></p>'

    const fallbackLocalSigs: MailSignature[] = getStoredSignatures().map((s) => ({
      id: s.id,
      name: s.name,
      html: s.contentHtml,
      updatedAtIso: new Date().toISOString(),
    }))

    const applyInitialSignatures = (
      loadedSigs: MailSignature[],
      loadedDefaults: MailAppSettings['signatureDefaults'] | undefined,
    ) => {
      const effectiveSigs = loadedSigs.length > 0 ? loadedSigs : fallbackLocalSigs
      setSignatures(effectiveSigs)
      if (loadedDefaults) setSignatureDefaults(loadedDefaults)
      // Khi mở lại bản nháp đã lưu từ Thư nháp, giữ nguyên nội dung bản nháp không chèn trùng chữ ký
      if (initialDraftId) {
        setActiveSignatureId('')
        syncEditorContent(baseContent)
        return
      }
      const defaultSig = resolveDefaultSignatureForAccount(
        effectiveSigs,
        loadedDefaults,
        preferredAccountId,
        isReplyOrForward,
      )
      setActiveSignatureId(defaultSig?.id || '')
      const withSig = defaultSig
        ? replaceOrInsertSignatureHtml(baseContent, defaultSig)
        : baseContent
      syncEditorContent(withSig)
    }

    if (propSignatures && propSignatures.length > 0) {
      applyInitialSignatures(propSignatures, propSignatureDefaults)
    } else if (window.vuaMail?.getSignatures) {
      syncEditorContent(baseContent)
      Promise.all([
        window.vuaMail.getSignatures().catch(() => [] as MailSignature[]),
        window.vuaMail.getMailSettings?.().catch(() => null),
      ])
        .then(([sigs, settings]) => {
          if (!isOpenRef.current) return
          applyInitialSignatures(sigs || [], settings?.signatureDefaults || propSignatureDefaults)
        })
        .catch(() => {
          if (!isOpenRef.current) return
          applyInitialSignatures(fallbackLocalSigs, propSignatureDefaults)
        })
    } else {
      applyInitialSignatures(fallbackLocalSigs, propSignatureDefaults)
    }
  }, [
    isOpen,
    initialAccountId,
    accounts,
    initialTo,
    initialCc,
    initialBcc,
    initialSubject,
    initialBody,
    initialBodyHtml,
    propSignatures,
    propSignatureDefaults,
  ])

  // Nếu danh sách tài khoản nạp trễ sau khi mở modal thì chỉ điền fromAccountId, không reset nháp.
  useEffect(() => {
    if (!isOpen || fromAccountId || accounts.length === 0) return
    const fallback = resolvePreferredAccountId(accounts, initialAccountId)
    if (fallback) setFromAccountId(fallback)
  }, [isOpen, fromAccountId, accounts, initialAccountId])

  // Đảm bảo nội dung vùng soạn thảo luôn nguyên vẹn khi phóng to / thu nhỏ cửa sổ.
  useEffect(() => {
    if (!isOpen || !editorRef.current) return
    if (bodyHtmlRef.current && editorRef.current.innerHTML !== bodyHtmlRef.current) {
      editorRef.current.innerHTML = bodyHtmlRef.current
    }
  }, [isOpen, isExpanded])

  const buildCurrentDraftPayload = () => {
    const finalHtml = editorRef.current ? editorRef.current.innerHTML : bodyHtmlRef.current
    const finalTo = mergeUniqueRecipients(toList, parseRecipientInput(toDraft))
    const finalCc = mergeUniqueRecipients(ccList, parseRecipientInput(ccDraft))
    const finalBcc = mergeUniqueRecipients(bccList, parseRecipientInput(bccDraft))
    const effectiveAccountId =
      fromAccountId || resolvePreferredAccountId(accounts, initialAccountId) || 'acc_primary'
    return {
      draftId: draftIdRef.current,
      accountId: effectiveAccountId,
      to: finalTo,
      cc: finalCc,
      bcc: finalBcc,
      subject,
      bodyHtml: finalHtml,
      attachments,
      priority,
      requestReadReceipt,
      scheduledAtIso: scheduledSendAtIso || undefined,
    }
  }

  const persistDraftNow = async (opts?: { force?: boolean; silent?: boolean }): Promise<string | null> => {
    if (isDiscardedOrSentRef.current) return null
    const api = window.vuaMail
    if (!api?.saveDraft) return null

    const payload = buildCurrentDraftPayload()
    const meaningful =
      Boolean(draftIdRef.current) ||
      hasMeaningfulDraftContent({
        to: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        bodyHtml: payload.bodyHtml,
        attachmentsCount: payload.attachments.length,
      })

    if (!meaningful) return null

    const snapshot = JSON.stringify({
      accountId: payload.accountId,
      to: payload.to,
      cc: payload.cc,
      bcc: payload.bcc,
      subject: payload.subject,
      bodyHtml: payload.bodyHtml,
      att: payload.attachments.map((a) => `${a.filename}:${a.sizeBytes}`),
      priority: payload.priority,
      rr: payload.requestReadReceipt,
      sched: payload.scheduledAtIso || '',
    })
    if (!opts?.force && snapshot === lastSavedSnapshotRef.current) {
      return draftIdRef.current || null
    }

    setIsSavingDraft(true)
    try {
      const saved = await api.saveDraft({
        draftId: payload.draftId,
        accountId: payload.accountId,
        to: payload.to,
        cc: payload.cc.length > 0 ? payload.cc : undefined,
        bcc: payload.bcc.length > 0 ? payload.bcc : undefined,
        subject: payload.subject,
        bodyHtml: payload.bodyHtml,
        attachments: payload.attachments.length > 0 ? payload.attachments : undefined,
        priority: payload.priority,
        requestReadReceipt: payload.requestReadReceipt,
        scheduledAtIso: payload.scheduledAtIso,
      })
      if (saved?.id) {
        draftIdRef.current = saved.id
        lastSavedSnapshotRef.current = snapshot
        const timeStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
        if (isOpenRef.current) {
          setLastAutoSaved(timeStr)
        }
        onDraftSaved?.(saved.id, opts?.silent ?? true)
        return saved.id
      }
      return null
    } catch {
      return null
    } finally {
      if (isOpenRef.current) {
        setIsSavingDraft(false)
      }
    }
  }

  const handleCloseWithDraftSave = async () => {
    const savedId = await persistDraftNow({ force: false, silent: false })
    if (!savedId && draftIdRef.current) {
      // Đã lưu từ trước nhưng chưa đổi thêm → vẫn nhắc nhẹ người dùng nếu đóng cửa sổ
      onDraftSaved?.(draftIdRef.current, false)
    }
    onClose()
  }

  const handleDiscardDraft = async () => {
    isDiscardedOrSentRef.current = true
    const existingId = draftIdRef.current
    draftIdRef.current = undefined
    if (existingId && window.vuaMail?.deleteDraft) {
      try {
        await window.vuaMail.deleteDraft(existingId)
      } catch {}
    }
    onDraftDiscarded?.(existingId)
    onClose()
  }

  // Real debounced Auto-Save vào thư mục Thư nháp (chuẩn Outlook: lưu thật vào SQLite sau 2.5s ngừng gõ)
  useEffect(() => {
    if (!isOpen || isDiscardedOrSentRef.current) return
    const timer = setTimeout(() => {
      void persistDraftNow({ force: false, silent: true })
    }, 2500)
    return () => clearTimeout(timer)
  }, [
    isOpen,
    fromAccountId,
    toList,
    toDraft,
    ccList,
    ccDraft,
    bccList,
    bccDraft,
    subject,
    bodyHtml,
    attachments,
    priority,
    requestReadReceipt,
    scheduledSendAtIso,
  ])

  // Phím Escape tự động lưu nháp rồi đóng cửa sổ soạn thư (giống Outlook)
  useEffect(() => {
    if (!isOpen || isMinimized) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !activePopover) {
        e.preventDefault()
        void handleCloseWithDraftSave()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, isMinimized, activePopover, fromAccountId, toList, toDraft, ccList, ccDraft, bccList, bccDraft, subject, bodyHtml, attachments, priority, requestReadReceipt, scheduledSendAtIso])

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === fromAccountId) || accounts[0],
    [accounts, fromAccountId],
  )

  const accountAliases = useMemo(
    () => (fromAccountId ? sendAsAliases[fromAccountId] || [] : []),
    [sendAsAliases, fromAccountId],
  )

  const effectiveAutoCorrectRules = useMemo<MailAutoCorrectRule[]>(
    () =>
      autoCorrectRules && autoCorrectRules.length > 0
        ? autoCorrectRules
        : [...DEFAULT_AUTOCORRECT_RULES],
    [autoCorrectRules],
  )

  const mailTips = useMemo(
    () =>
      evaluateMailTips({
        senderEmail: activeAccount?.email || '',
        to: toList,
        cc: ccList,
        bcc: bccList,
        isReplyAllFromBcc:
          isReplyOrForwardRef.current && bccList.length > 0 && toList.length + ccList.length >= 2,
      }),
    [activeAccount?.email, toList, ccList, bccList],
  )

  if (!isOpen) return null

  const execCmd = (command: string, value: string | undefined = undefined) => {
    restoreSelectionRange()
    document.execCommand(command, false, value)
    if (editorRef.current) {
      bodyHtmlRef.current = editorRef.current.innerHTML
      setBodyHtml(editorRef.current.innerHTML)
    }
    saveSelectionRange()
  }

  const handleStepFontSize = (delta: number) => {
    const cur = Math.max(1, Math.min(7, Number(selectedFontSize) || 3))
    const next = Math.max(1, Math.min(7, cur + delta))
    setSelectedFontSize(String(next))
    execCmd('fontSize', String(next))
  }

  const handleToggleFormatPainter = () => {
    if (copiedFormat) {
      setCopiedFormat(null)
      return
    }
    const sel = window.getSelection()
    const node = sel?.anchorNode
    const el =
      node instanceof HTMLElement
        ? node
        : node?.parentElement || editorRef.current
    if (!el) return
    const cs = window.getComputedStyle(el)
    setCopiedFormat({
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle,
      textDecoration: cs.textDecorationLine,
    })
  }

  const handleEditorMouseUp = () => {
    saveSelectionRange()
    if (!copiedFormat) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) return
    const range = sel.getRangeAt(0)
    const span = document.createElement('span')
    if (copiedFormat.fontFamily) span.style.fontFamily = copiedFormat.fontFamily
    if (copiedFormat.fontSize) span.style.fontSize = copiedFormat.fontSize
    if (copiedFormat.color) span.style.color = copiedFormat.color
    if (copiedFormat.backgroundColor && copiedFormat.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      span.style.backgroundColor = copiedFormat.backgroundColor
    }
    if (copiedFormat.fontWeight) span.style.fontWeight = copiedFormat.fontWeight
    if (copiedFormat.fontStyle) span.style.fontStyle = copiedFormat.fontStyle
    if (copiedFormat.textDecoration && copiedFormat.textDecoration !== 'none') {
      span.style.textDecoration = copiedFormat.textDecoration
    }
    try {
      range.surroundContents(span)
    } catch {
      const frag = range.extractContents()
      span.appendChild(frag)
      range.insertNode(span)
    }
    if (editorRef.current) {
      bodyHtmlRef.current = editorRef.current.innerHTML
      setBodyHtml(editorRef.current.innerHTML)
    }
    setCopiedFormat(null)
  }

  const handleMoveChipToField = (
    fromField: 'to' | 'cc' | 'bcc',
    toField: 'to' | 'cc' | 'bcc',
    email: string,
  ) => {
    if (fromField === toField) return
    const removeFrom = (prev: string[]) =>
      prev.filter((e) => e.toLowerCase() !== email.toLowerCase())
    if (fromField === 'to') setToList(removeFrom)
    if (fromField === 'cc') setCcList(removeFrom)
    if (fromField === 'bcc') setBccList(removeFrom)
    if (toField === 'to') setToList((prev) => mergeUniqueRecipients(prev, [email]))
    if (toField === 'cc') {
      setShowCc(true)
      setCcList((prev) => mergeUniqueRecipients(prev, [email]))
    }
    if (toField === 'bcc') {
      setShowBcc(true)
      setBccList((prev) => mergeUniqueRecipients(prev, [email]))
    }
  }

  const handleEditorInput = () => {
    if (!editorRef.current) return
    bodyHtmlRef.current = editorRef.current.innerHTML
    setBodyHtml(editorRef.current.innerHTML)
    saveSelectionRange()

    const sel = window.getSelection()
    if (sel && sel.isCollapsed && sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
      const node = sel.anchorNode
      const fullText = node.textContent || ''
      const offset = sel.anchorOffset
      const textBefore = fullText.slice(0, offset)

      // C5: AutoCorrect ngay khi người dùng gõ dấu cách sau từ viết tắt
      if (textBefore.endsWith(' ') && textBefore.length >= 2) {
        const wordMatch = /([^\s]+)\s$/.exec(textBefore)
        if (wordMatch) {
          const corrected = applyAutoCorrectToWord(wordMatch[1], effectiveAutoCorrectRules)
          if (corrected && corrected !== wordMatch[1]) {
            const start = offset - wordMatch[0].length
            const updated = `${fullText.slice(0, start)}${corrected} ${fullText.slice(offset)}`
            node.textContent = updated
            const range = document.createRange()
            range.setStart(node, start + corrected.length + 1)
            range.collapse(true)
            sel.removeAllRanges()
            sel.addRange(range)
            bodyHtmlRef.current = editorRef.current.innerHTML
            setBodyHtml(editorRef.current.innerHTML)
          }
        }
      }

      // C5: Inline Text Prediction (gợi ý hoàn thiện câu, bấm Tab để nhận)
      if (textPredictionEnabled) {
        const predicted = predictInlineCompletion(textBefore)
        setInlinePrediction(predicted)
      } else {
        setInlinePrediction(null)
      }

      // Phát hiện @mention tại vị trí con trỏ
      const match = /(?:^|\s)@([^\s@]{0,30})$/.exec(textBefore)
      if (match) {
        setMentionQuery(match[1])
        return
      }
    } else {
      setInlinePrediction(null)
    }
    if (mentionQuery !== null) setMentionQuery(null)
  }

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab' && inlinePrediction) {
      e.preventDefault()
      document.execCommand('insertText', false, inlinePrediction)
      setInlinePrediction(null)
      if (editorRef.current) {
        bodyHtmlRef.current = editorRef.current.innerHTML
        setBodyHtml(editorRef.current.innerHTML)
      }
    }
  }

  const insertMentionContact = (contact: ContactInfo) => {
    const sel = window.getSelection()
    if (sel && sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
      const node = sel.anchorNode
      const text = node.textContent || ''
      const offset = sel.anchorOffset
      const before = text.slice(0, offset)
      const match = /@([^\s@]{0,30})$/.exec(before)
      if (match) {
        const range = document.createRange()
        range.setStart(node, offset - match[0].length)
        range.setEnd(node, offset)
        sel.removeAllRanges()
        sel.addRange(range)
      }
    }
    const label = (contact.name || contact.email.split('@')[0]).replace(/</g, '&lt;')
    const safeEmail = contact.email.replace(/"/g, '&quot;')
    document.execCommand(
      'insertHTML',
      false,
      `<span data-mention-email="${safeEmail}" style="color:#0077cd;background:#e0f2fe;padding:1px 5px;border-radius:4px;font-weight:600;">@${label}</span>&nbsp;`,
    )
    if (editorRef.current) {
      bodyHtmlRef.current = editorRef.current.innerHTML
      setBodyHtml(editorRef.current.innerHTML)
    }
    // Tự động thêm người được @mention vào trường Đến nếu chưa có
    setToList((prev) =>
      prev.some((addr) => addr.toLowerCase() === contact.email.toLowerCase())
        ? prev
        : [...prev, contact.email],
    )
    setMentionQuery(null)
  }

  const handleAccountChange = (nextAccountId: string) => {
    setFromAccountId(nextAccountId)
    const nextSig = resolveDefaultSignatureForAccount(
      signatures,
      signatureDefaults,
      nextAccountId,
      isReplyOrForwardRef.current,
    )
    const curHtml = editorRef.current ? editorRef.current.innerHTML : bodyHtmlRef.current
    setActiveSignatureId(nextSig?.id || '')
    syncEditorContent(replaceOrInsertSignatureHtml(curHtml, nextSig))
  }

  const handleSelectSignature = (sig: MailSignature | null) => {
    const curHtml = editorRef.current ? editorRef.current.innerHTML : bodyHtmlRef.current
    setActiveSignatureId(sig?.id || '')
    syncEditorContent(replaceOrInsertSignatureHtml(curHtml, sig))
    setActivePopover(null)
  }

  const handleInsertLink = () => {
    const rawUrl = linkUrlInput.trim()
    if (!rawUrl) return
    const url = /^https?:\/\/|^mailto:/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`
    restoreSelectionRange()
    const sel = window.getSelection()
    if (linkLabelInput.trim() || !sel || sel.isCollapsed) {
      const label = (linkLabelInput.trim() || url).replace(/</g, '&lt;')
      const safeHref = url.replace(/"/g, '&quot;')
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`,
      )
      if (editorRef.current) {
        bodyHtmlRef.current = editorRef.current.innerHTML
        setBodyHtml(editorRef.current.innerHTML)
      }
    } else {
      execCmd('createLink', url)
    }
    setLinkUrlInput('')
    setLinkLabelInput('')
    setActivePopover(null)
  }

  const handleInsertImageUrl = () => {
    const url = imageUrlInput.trim()
    if (!url) return
    restoreSelectionRange()
    const safeSrc = url.replace(/"/g, '&quot;')
    execCmd(
      'insertHTML',
      `<img src="${safeSrc}" alt="Hình ảnh" style="max-width:100%;height:auto;border-radius:4px;margin:6px 0;" />`,
    )
    setImageUrlInput('')
    setActivePopover(null)
  }

  const MAX_MAIL_ATTACHMENT_BYTES = 25 * 1024 * 1024

  const estimateTotalPayloadBytes = (atts: EmailAttachment[], html: string): number => {
    const attBytes = atts.reduce((sum, a) => sum + (a.sizeBytes || 0), 0)
    // Ước lượng dung lượng ảnh data:image/*;base64,... chèn inline trong nội dung thư
    let inlineBytes = 0
    const re = /data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(html)) !== null) {
      inlineBytes += Math.floor((m[1].length * 3) / 4)
    }
    return attBytes + inlineBytes
  }

  const totalPayloadBytes = estimateTotalPayloadBytes(attachments, bodyHtml)
  const isOverAttachmentLimit = totalPayloadBytes > MAX_MAIL_ATTACHMENT_BYTES

  const compressImageDataUrl = (
    dataUrl: string,
    maxWidth = 1280,
    quality = 0.82,
  ): Promise<string> =>
    new Promise((resolve) => {
      if (dataUrl.length < 350_000) {
        resolve(dataUrl)
        return
      }
      const img = new Image()
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1
          const w = Math.max(1, Math.round(img.width * scale))
          const h = Math.max(1, Math.round(img.height * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            resolve(dataUrl)
            return
          }
          ctx.drawImage(img, 0, 0, w, h)
          const compressed = canvas.toDataURL('image/jpeg', quality)
          resolve(compressed.length < dataUrl.length ? compressed : dataUrl)
        } catch {
          resolve(dataUrl)
        }
      }
      img.onerror = () => resolve(dataUrl)
      img.src = dataUrl
    })

  const cleanHtmlMatchDestination = (rawHtml: string): string => {
    const container = document.createElement('div')
    container.innerHTML = rawHtml
    container.querySelectorAll('script,style,meta,link,iframe,object').forEach((n) => n.remove())
    container.querySelectorAll<HTMLElement>('*').forEach((el) => {
      el.removeAttribute('class')
      el.removeAttribute('id')
      el.style.removeProperty('font-family')
      el.style.removeProperty('font-size')
      el.style.removeProperty('color')
      el.style.removeProperty('background')
      el.style.removeProperty('background-color')
      if (!el.getAttribute('style')?.trim()) el.removeAttribute('style')
    })
    return container.innerHTML
  }

  const handleInsertImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!rawUrl) return
      const dataUrl = await compressImageDataUrl(rawUrl)
      restoreSelectionRange()
      const safeAlt = file.name.replace(/"/g, '&quot;')
      execCmd(
        'insertHTML',
        `<img src="${dataUrl}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:4px;margin:6px 0;" />`,
      )
      setActivePopover(null)
    }
    reader.readAsDataURL(file)
  }

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const dt = e.clipboardData
    if (!dt) return
    const imageItem = Array.from(dt.items || []).find((it) => it.type.startsWith('image/'))
    if (imageItem) {
      const file = imageItem.getAsFile()
      if (file) {
        e.preventDefault()
        const reader = new FileReader()
        reader.onload = async () => {
          const rawUrl = typeof reader.result === 'string' ? reader.result : ''
          if (!rawUrl) return
          const compressed = await compressImageDataUrl(rawUrl)
          execCmd(
            'insertHTML',
            `<img src="${compressed}" alt="Ảnh dán" style="max-width:100%;height:auto;border-radius:4px;margin:6px 0;" />`,
          )
        }
        reader.readAsDataURL(file)
        return
      }
    }

    const rawHtml = dt.getData('text/html')
    const plainText = dt.getData('text/plain')
    if (rawHtml && rawHtml.trim() && editorRef.current) {
      const beforeHtml = editorRef.current.innerHTML
      setLastPasteInfo({
        beforeHtml,
        rawHtml,
        plainText,
        mode: 'source',
      })
    } else {
      setLastPasteInfo(null)
    }
  }

  const applySmartPasteMode = (mode: 'source' | 'match' | 'plain') => {
    if (!lastPasteInfo || !editorRef.current) return
    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\r?\n/g, '<br/>')
    const insertion =
      mode === 'source'
        ? lastPasteInfo.rawHtml
        : mode === 'match'
          ? cleanHtmlMatchDestination(lastPasteInfo.rawHtml)
          : escapeHtml(lastPasteInfo.plainText)
    const nextHtml = `${lastPasteInfo.beforeHtml}${insertion}`
    syncEditorContent(nextHtml)
    setLastPasteInfo({ ...lastPasteInfo, mode })
  }

  const resizeSelectedInlineImage = async (widthPct: number | 'compress') => {
    if (!selectedInlineImg || !editorRef.current) return
    if (widthPct === 'compress') {
      const src = selectedInlineImg.getAttribute('src') || ''
      if (src.startsWith('data:image/')) {
        const compressed = await compressImageDataUrl(src, 960, 0.72)
        selectedInlineImg.setAttribute('src', compressed)
      }
    } else {
      selectedInlineImg.style.width = `${widthPct}%`
      selectedInlineImg.style.maxWidth = '100%'
      selectedInlineImg.style.height = 'auto'
    }
    syncEditorContent(editorRef.current.innerHTML)
  }

  const computeSchedulePreset = (preset: '1h' | 'tomorrow8' | 'nextMon8'): string => {
    const now = new Date()
    if (preset === '1h') {
      return new Date(now.getTime() + 60 * 60 * 1000).toISOString()
    }
    if (preset === 'tomorrow8') {
      const d = new Date(now)
      d.setDate(d.getDate() + 1)
      d.setHours(8, 0, 0, 0)
      return d.toISOString()
    }
    const d = new Date(now)
    const daysToMon = ((8 - d.getDay()) % 7) || 7
    d.setDate(d.getDate() + daysToMon)
    d.setHours(8, 0, 0, 0)
    return d.toISOString()
  }

  const handleSend = (skipAttachmentCheck = false) => {
    const finalHtml = editorRef.current ? editorRef.current.innerHTML : bodyHtml
    const finalTo = mergeUniqueRecipients(toList, parseRecipientInput(toDraft))
    const finalCc = mergeUniqueRecipients(ccList, parseRecipientInput(ccDraft))
    const finalBcc = mergeUniqueRecipients(bccList, parseRecipientInput(bccDraft))

    if (toDraft.trim()) {
      setToList(finalTo)
      setToDraft('')
    }
    if (ccDraft.trim()) {
      setCcList(finalCc)
      setCcDraft('')
    }
    if (bccDraft.trim()) {
      setBccList(finalBcc)
      setBccDraft('')
    }

    if (finalTo.length === 0 && finalCc.length === 0 && finalBcc.length === 0) {
      setValidationError('Vui lòng nhập ít nhất một địa chỉ email người nhận.')
      return
    }

    const invalidAddresses = [...finalTo, ...finalCc, ...finalBcc].filter(
      (addr) => !isValidEmailAddress(addr),
    )
    if (invalidAddresses.length > 0) {
      setValidationError(
        `Địa chỉ email không hợp lệ: ${invalidAddresses.join(', ')} — vui lòng kiểm tra lại trước khi gửi.`,
      )
      return
    }
    setValidationError(null)

    if (!skipAttachmentCheck && detectForgottenAttachment(subject, finalHtml, attachments.length)) {
      setForgottenAttachmentWarning(true)
      return
    }
    setForgottenAttachmentWarning(false)

    if (!skipAttachmentCheck && estimateTotalPayloadBytes(attachments, finalHtml) > MAX_MAIL_ATTACHMENT_BYTES) {
      setOversizeLimitWarning(true)
      return
    }
    setOversizeLimitWarning(false)

    const mentions = extractMentionsFromHtml(finalHtml)
    isDiscardedOrSentRef.current = true
    const currentDraftId = draftIdRef.current
    draftIdRef.current = undefined
    onSend({
      draftId: currentDraftId,
      accountId: fromAccountId || undefined,
      to: finalTo,
      cc: finalCc.length > 0 ? finalCc : undefined,
      bcc: finalBcc.length > 0 ? finalBcc : undefined,
      subject: subject || '(Không có chủ đề)',
      bodyHtml: finalHtml,
      attachments: attachments.length > 0 ? attachments : undefined,
      priority,
      sensitivity,
      replyTo: showReplyTo && replyToInput.trim() ? replyToInput.trim() : undefined,
      sendAsAlias: selectedAlias || undefined,
      redirectFromEmailId: initialRedirectFromEmailId || undefined,
      requestReadReceipt,
      requestDeliveryReceipt,
      scheduledSendAtIso: scheduledSendAtIso || undefined,
      mentions: mentions.length > 0 ? mentions : undefined,
    })
    onClose()
  }

  const handlePickAttachments = async () => {
    const api = window.vuaMail
    if (!api?.pickMailAttachments) return
    try {
      const picked = await api.pickMailAttachments()
      if (picked && picked.length > 0) {
        setAttachments((prev) => [...prev, ...picked])
        setForgottenAttachmentWarning(false)
      }
    } catch (err: any) {
      setValidationError(err?.message || 'Không thể chọn tệp đính kèm.')
    }
  }

  const handleAiDraft = async () => {
    const prompt = aiPrompt.trim()
    if (!prompt || isGeneratingAi) return
    setAiDraftError(null)

    const api = window.vuaMail
    if (!api?.getAiSettings || (!api?.aiChat && !api?.aiStream)) {
      setAiDraftError('Chưa kết nối được hệ thống VuaAI Pro của VuaOffice.')
      return
    }

    setIsGeneratingAi(true)
    try {
      const settings = await api.getAiSettings()
      if (!settings) {
        setAiDraftError('Chưa cấu hình mô hình AI. Vui lòng thiết lập trong Cài đặt AI của VuaOffice.')
        return
      }

      const activeAcc = accounts.find((a) => a.id === fromAccountId) || accounts[0]
      const currentHtml = editorRef.current ? editorRef.current.innerHTML : bodyHtmlRef.current
      const currentPlainText = (
        editorRef.current?.innerText ||
        currentHtml.replace(/<[^>]+>/g, ' ')
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 6000)

      const toSummary = mergeUniqueRecipients(toList, parseRecipientInput(toDraft)).join(', ')
      const contextLines = [
        activeAcc ? `Người gửi: ${activeAcc.name} <${activeAcc.email}>` : '',
        toSummary ? `Người nhận: ${toSummary}` : '',
        subject.trim() ? `Tiêu đề hiện tại: ${subject.trim()}` : '',
        currentPlainText ? `Nội dung thư hiện tại / thư đang phản hồi:\n${currentPlainText}` : '',
      ].filter(Boolean)

      const systemPrompt =
        'Bạn là trợ lý soạn thảo email chuyên nghiệp VuaAI Pro trong VuaOffice. Viết email rõ ràng, tự nhiên, đúng ngôn ngữ người dùng yêu cầu (mặc định tiếng Việt nếu yêu cầu bằng tiếng Việt). Nếu người dùng chưa có tiêu đề, dòng đầu tiên ghi đúng dạng "Tiêu đề: <tiêu đề ngắn gọn>", tiếp theo là một dòng trống rồi đến nội dung email thuần văn bản. Không dùng thẻ HTML hay markdown phức tạp.'
      const userPrompt = `${contextLines.length ? `${contextLines.join('\n')}\n\n` : ''}Yêu cầu soạn thư: ${prompt}`

      const response = await runAiDraftRequest(api, settings, systemPrompt, userPrompt)

      if (!isOpenRef.current) return

      if (!response?.ok || !response.content?.trim()) {
        setAiDraftError(
          response?.error ||
            'VuaAI Pro không trả về nội dung. Vui lòng kiểm tra cấu hình nhà cung cấp AI.',
        )
        return
      }

      const { parsedSubject, html } = formatAiDraftToHtml(response.content)
      if (parsedSubject) {
        setSubject((prev) => (prev.trim() ? prev : parsedSubject))
      }
      const activeSig =
        signatures.find((s) => s.id === activeSignatureId) ||
        resolveDefaultSignatureForAccount(
          signatures,
          signatureDefaults,
          fromAccountId,
          isReplyOrForwardRef.current,
        )
      const quotedTail = extractQuotedThreadHtml(currentHtml)
      const combined = quotedTail ? `${html}<p><br/></p>${quotedTail}` : html
      syncEditorContent(replaceOrInsertSignatureHtml(combined, activeSig))
    } catch (err: any) {
      if (isOpenRef.current) {
        setAiDraftError(err?.message || 'Lỗi khi gọi hệ thống VuaAI Pro.')
      }
    } finally {
      setIsGeneratingAi(false)
    }
  }

  const applyTemplate = (tpl: EmailTemplate) => {
    setSubject((prev) => (prev.trim() ? prev : tpl.subject))
    const activeSig =
      signatures.find((s) => s.id === activeSignatureId) ||
      resolveDefaultSignatureForAccount(
        signatures,
        signatureDefaults,
        fromAccountId,
        isReplyOrForwardRef.current,
      )
    syncEditorContent(replaceOrInsertSignatureHtml(tpl.bodyHtml, activeSig))
    setActivePopover(null)
  }

  const handleMinimizeToDock = () => {
    if (editorRef.current) {
      bodyHtmlRef.current = editorRef.current.innerHTML
      setBodyHtml(editorRef.current.innerHTML)
    }
    setIsMinimized(true)
  }

  return (
    <>
      {isMinimized && (
        <div
          className="compose-minimized-dock"
          role="region"
          aria-label="Cửa sổ soạn thư đang thu nhỏ"
        >
          <button
            type="button"
            className="compose-dock-main"
            onClick={() => setIsMinimized(false)}
            title="Mở lại cửa sổ soạn thư"
          >
            <span className="compose-dock-title">{subject.trim() || 'Thư mới'}</span>
            {isGeneratingAi ? (
              <span className="compose-dock-badge is-ai">VuaAI đang viết...</span>
            ) : lastAutoSaved ? (
              <span className="compose-dock-badge">Nháp {lastAutoSaved}</span>
            ) : null}
          </button>
          <div className="compose-dock-actions">
            <button
              type="button"
              className="compose-dock-btn"
              onClick={() => setIsMinimized(false)}
              title="Mở lại cửa sổ soạn thư"
              aria-label="Mở lại cửa sổ soạn thư"
            >
              <IconMaximize size={14} />
            </button>
            <button
              type="button"
              className="compose-dock-btn"
              onClick={() => void handleCloseWithDraftSave()}
              title="Đóng & tự động lưu vào Thư nháp"
              aria-label="Đóng và lưu thư nháp"
            >
              <IconX size={15} />
            </button>
          </div>
        </div>
      )}
      <div
        className="compose-modal-overlay"
        aria-hidden={isMinimized}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'var(--mail-overlay-bg)',
          backdropFilter: 'blur(3px)',
          display: isMinimized ? 'none' : 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: isExpanded ? '0' : '24px',
          transition: 'all 0.2s ease',
        }}
      >
      <div
        className="compose-modal"
        style={{
          width: isExpanded ? '100%' : '860px',
          height: isExpanded ? '100%' : 'min(760px, 90vh)',
          maxWidth: '100%',
          maxHeight: isExpanded ? '100%' : '92vh',
          backgroundColor: 'var(--surface)',
          color: 'var(--text-primary)',
          borderRadius: isExpanded ? '0' : '10px',
          boxShadow: isExpanded ? 'none' : 'var(--shadow-md)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: isExpanded ? 'none' : '1px solid var(--border)',
          transition: 'width 0.2s ease, height 0.2s ease',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            backgroundColor: 'var(--surface-subtle, #f6f7f9)',
            borderBottom: '1px solid var(--border, #e3e6ea)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span
              style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--text-primary, #232425)' }}
            >
              {draftIdRef.current ? 'Soạn tiếp thư nháp (GenOffice Mail)' : 'Soạn thư mới (GenOffice Mail)'}
            </span>
            {isSavingDraft ? (
              <span style={{ fontSize: '11px', color: 'var(--text-muted, #878e96)' }}>
                • Đang lưu vào Thư nháp...
              </span>
            ) : lastAutoSaved ? (
              <span style={{ fontSize: '11px', color: 'var(--text-muted, #878e96)' }}>
                • Đã lưu Thư nháp ({lastAutoSaved})
              </span>
            ) : null}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className={`compose-header-toggle-btn ${headerCollapsed ? 'is-active' : ''}`}
              onClick={() => setHeaderCollapsed((prev) => !prev)}
              title={
                headerCollapsed
                  ? 'Mở rộng phần người nhận, tiêu đề & AI'
                  : 'Thu gọn phần người nhận, tiêu đề & AI để tăng vùng soạn thảo'
              }
              aria-expanded={!headerCollapsed}
            >
              <span>{headerCollapsed ? '▾ Hiện header' : '▴ Thu gọn header'}</span>
            </button>
            <button
              type="button"
              className={`compose-header-toggle-btn ${!toolbarCollapsed ? 'is-active' : ''}`}
              onClick={toggleToolbarCollapsed}
              title={
                toolbarCollapsed
                  ? 'Hiện thanh công cụ định dạng văn bản'
                  : 'Ẩn thanh công cụ định dạng để tăng vùng soạn thảo'
              }
              aria-pressed={!toolbarCollapsed}
            >
              <span>{toolbarCollapsed ? 'Aa Hiện định dạng' : 'Aa Ẩn định dạng'}</span>
            </button>
            <button
              type="button"
              className="compose-header-icon-btn"
              onClick={handleMinimizeToDock}
              title="Thu nhỏ xuống góc để làm việc khác"
              aria-label="Thu nhỏ cửa sổ soạn thư"
            >
              <IconMinus size={15} />
            </button>
            <button
              type="button"
              className="compose-header-icon-btn"
              onClick={() => {
                if (editorRef.current) {
                  bodyHtmlRef.current = editorRef.current.innerHTML
                  setBodyHtml(editorRef.current.innerHTML)
                }
                setIsExpanded((prev) => !prev)
              }}
              title={isExpanded ? 'Thu về kích thước mặc định' : 'Phóng to toàn màn hình'}
              aria-label={isExpanded ? 'Thu về kích thước mặc định' : 'Phóng to toàn màn hình'}
            >
              {isExpanded ? <IconMinimize size={15} /> : <IconMaximize size={15} />}
            </button>
            <button
              type="button"
              className="compose-header-icon-btn"
              onClick={() => void handleCloseWithDraftSave()}
              title="Đóng & tự động lưu vào Thư nháp (Esc)"
              aria-label="Đóng và tự động lưu vào Thư nháp"
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

          {/* Modal Form Body */}
        <div
          style={{
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            backgroundColor: 'var(--surface, #ffffff)',
          }}
        >
          {validationError && (
            <div
              role="alert"
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                backgroundColor: 'var(--mail-notice-error-bg)',
                border: '1px solid var(--mail-notice-error-border)',
                color: 'var(--mail-notice-error-ink)',
                fontSize: '12px',
                fontWeight: 500,
              }}
            >
              {validationError}
            </div>
          )}
          {headerCollapsed ? (
            <button
              type="button"
              className="compose-header-summary"
              onClick={() => setHeaderCollapsed(false)}
              title="Nhấn để mở rộng lại đầy đủ trường Từ, Đến, Cc, Bcc, Tiêu đề & VuaAI"
            >
              <span className="compose-header-summary-main">
                <span className="compose-header-summary-item">
                  <strong>Đến:</strong>{' '}
                  {toList.length > 0
                    ? `${toList[0]}${toList.length > 1 ? ` +${toList.length - 1}` : ''}`
                    : toDraft.trim() || '(chưa nhập)'}
                </span>
                {ccList.length > 0 && (
                  <span className="compose-header-summary-pill">Cc ({ccList.length})</span>
                )}
                {bccList.length > 0 && (
                  <span className="compose-header-summary-pill">Bcc ({bccList.length})</span>
                )}
                <span className="compose-header-summary-sep">·</span>
                <span className="compose-header-summary-subject">
                  {subject.trim() || '(Chưa có tiêu đề)'}
                </span>
                {mailTips.length > 0 && (
                  <span
                    className="compose-header-summary-warn"
                    title={mailTips.map((t) => t.message).join(' • ')}
                  >
                    ⚠ {mailTips.length} cảnh báo
                  </span>
                )}
              </span>
              <span className="compose-header-summary-action">Mở rộng ▾</span>
            </button>
          ) : (
            <div className="compose-header-fields">
              {/* AI Drafting Prompt */}
              <div
                style={{
                  display: 'flex',
                  gap: '8px',
                  backgroundColor: 'var(--surface-subtle, #f6f7f9)',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border, #e3e6ea)',
                  alignItems: 'center',
                }}
              >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1 }}>
              <IconSparkles size={14} color="var(--mail-primary-blue, #0077cd)" />
              <input
                type="text"
                placeholder="Yêu cầu Genspark AI viết nháp thư..."
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAiDraft()}
                style={{
                  flex: 1,
                  border: 'none',
                  background: 'transparent',
                  outline: 'none',
                  fontSize: '12.5px',
                  color: 'var(--text-primary, #232425)',
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleAiDraft()}
              disabled={isGeneratingAi || !aiPrompt.trim()}
              style={{
                backgroundColor: 'var(--mail-primary-blue, #0077cd)',
                color: 'var(--mail-on-accent, #ffffff)',
                border: 'none',
                borderRadius: '4px',
                padding: '5px 12px',
                fontSize: '11.5px',
                cursor: isGeneratingAi ? 'wait' : 'pointer',
                fontWeight: 600,
              }}
            >
              {isGeneratingAi ? 'Đang viết...' : 'Tạo nháp AI'}
            </button>
          </div>
          {aiDraftError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '6px 10px',
                borderRadius: '6px',
                backgroundColor: 'var(--mail-notice-error-bg)',
                border: '1px solid var(--mail-notice-error-border)',
                color: 'var(--mail-notice-error-ink)',
                fontSize: '12px',
              }}
            >
              <span>{aiDraftError}</span>
              <button
                type="button"
                onClick={() => void window.vuaMail?.openAiModelSettings?.()}
                style={{
                  border: '1px solid var(--mail-notice-error-border)',
                  background: 'var(--surface)',
                  color: 'var(--mail-notice-error-ink)',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Mở Cài đặt AI
              </button>
            </div>
          )}

          {/* C3 Redirect banner & C4 MailTips Banner */}
          {initialRedirectFromEmailId && (
            <div className="mail-info-banner" role="status">
              <span>
                ↪ <strong>Chế độ Chuyển hướng (Redirect RFC 5322)</strong> — Thư sẽ giữ nguyên người gửi gốc và đính kèm header Resent-From / Resent-To.
              </span>
            </div>
          )}
          {mailTips.length > 0 && (
            <div className="compose-mailtips-banner" role="status" aria-label="Cảnh báo MailTips">
              {mailTips.map((tip) => (
                <div key={tip.id} className={`compose-mailtip-item is-${tip.severity}`}>
                  <span>{tip.severity === 'warning' ? '⚠' : 'ℹ'}</span>
                  <span>{tip.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Sender & Recipients: From, To, Cc, Bcc */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {accounts.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    width: '56px',
                    fontSize: '12.5px',
                    color: 'var(--text-secondary, #606366)',
                    fontWeight: 600,
                  }}
                >
                  Từ:
                </span>
                <select
                  value={fromAccountId}
                  onChange={(e) => {
                    handleAccountChange(e.target.value)
                    setSelectedAlias('')
                  }}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: '5px',
                    border: '1px solid var(--border, #e3e6ea)',
                    background: 'var(--surface, #ffffff)',
                    color: 'var(--text-primary, #232425)',
                    outline: 'none',
                    fontSize: '12.5px',
                  }}
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} &lt;{acc.email}&gt;{acc.isDefault ? ' (Mặc định)' : ''}
                    </option>
                  ))}
                </select>
                {accountAliases.length > 0 && (
                  <select
                    aria-label="Gửi dưới bí danh (Send As Alias)"
                    value={selectedAlias}
                    onChange={(e) => setSelectedAlias(e.target.value)}
                    className="compose-tb-select"
                    title="Chọn địa chỉ bí danh gửi thay (Send As Alias)"
                  >
                    <option value="">Địa chỉ chính</option>
                    {accountAliases.map((aliasEmail) => (
                      <option key={aliasEmail} value={aliasEmail}>
                        Bí danh: {aliasEmail}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                style={{
                  width: '56px',
                  fontSize: '12.5px',
                  color: 'var(--text-secondary, #606366)',
                  fontWeight: 600,
                }}
              >
                Đến:
              </span>
              <RecipientChipsInput
                fieldKey="to"
                ariaLabel="Người nhận (Đến)"
                values={toList}
                draftText={toDraft}
                onDraftTextChange={setToDraft}
                onChange={(next) => {
                  setToList(next)
                  setValidationError(null)
                }}
                onMoveChipToField={handleMoveChipToField}
                contacts={contactSuggestions}
                contactGroups={contactGroups}
                placeholder="nguoinhan@company.com (Enter hoặc dấu phẩy để thêm)"
              />
              <div style={{ display: 'flex', gap: '6px' }}>
                {!showCc && (
                  <button
                    type="button"
                    onClick={() => setShowCc(true)}
                    style={{
                      padding: '4px 8px',
                      background: 'var(--surface-subtle, #f6f7f9)',
                      border: '1px solid var(--border, #e3e6ea)',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--text-secondary, #606366)',
                      cursor: 'pointer',
                    }}
                  >
                    + Cc
                  </button>
                )}
                {!showBcc && (
                  <button
                    type="button"
                    onClick={() => setShowBcc(true)}
                    style={{
                      padding: '4px 8px',
                      background: 'var(--surface-subtle, #f6f7f9)',
                      border: '1px solid var(--border, #e3e6ea)',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--text-secondary, #606366)',
                      cursor: 'pointer',
                    }}
                  >
                    + Bcc
                  </button>
                )}
                {!showReplyTo && (
                  <button
                    type="button"
                    onClick={() => setShowReplyTo(true)}
                    title="Chỉ định địa chỉ nhận phản hồi khác (Reply-To)"
                    style={{
                      padding: '4px 8px',
                      background: 'var(--surface-subtle, #f6f7f9)',
                      border: '1px solid var(--border, #e3e6ea)',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--text-secondary, #606366)',
                      cursor: 'pointer',
                    }}
                  >
                    + Reply-To
                  </button>
                )}
              </div>
            </div>

            {showCc && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '56px',
                    fontSize: '12.5px',
                    color: 'var(--text-secondary, #606366)',
                    fontWeight: 600,
                  }}
                >
                  Cc:
                </span>
                <RecipientChipsInput
                  fieldKey="cc"
                  ariaLabel="Người nhận bản sao (Cc)"
                  values={ccList}
                  draftText={ccDraft}
                  onDraftTextChange={setCcDraft}
                  onChange={(next) => {
                    setCcList(next)
                    setValidationError(null)
                  }}
                  onMoveChipToField={handleMoveChipToField}
                  contacts={contactSuggestions}
                  contactGroups={contactGroups}
                  placeholder="nguoicc@company.com (nhận bản sao công khai)"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowCc(false)
                    setCcList([])
                    setCcDraft('')
                  }}
                  title="Ẩn trường Cc"
                  style={{
                    border: 'none',
                    background: 'none',
                    color: 'var(--text-muted, #878e96)',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  <IconX size={13} />
                </button>
              </div>
            )}

            {showBcc && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '56px',
                    fontSize: '12.5px',
                    color: 'var(--text-secondary, #606366)',
                    fontWeight: 600,
                  }}
                >
                  Bcc:
                </span>
                <RecipientChipsInput
                  fieldKey="bcc"
                  ariaLabel="Người nhận bản sao ẩn danh (Bcc)"
                  values={bccList}
                  draftText={bccDraft}
                  onDraftTextChange={setBccDraft}
                  onChange={(next) => {
                    setBccList(next)
                    setValidationError(null)
                  }}
                  onMoveChipToField={handleMoveChipToField}
                  contacts={contactSuggestions}
                  contactGroups={contactGroups}
                  placeholder="nguoibcc@company.com (nhận bản sao ẩn danh)"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowBcc(false)
                    setBccList([])
                    setBccDraft('')
                  }}
                  title="Ẩn trường Bcc"
                  style={{
                    border: 'none',
                    background: 'none',
                    color: 'var(--text-muted, #878e96)',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  <IconX size={13} />
                </button>
              </div>
            )}

            {showReplyTo && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '56px',
                    fontSize: '12.5px',
                    color: 'var(--text-secondary, #606366)',
                    fontWeight: 600,
                  }}
                >
                  Reply-To:
                </span>
                <input
                  type="email"
                  value={replyToInput}
                  onChange={(e) => setReplyToInput(e.target.value)}
                  placeholder="support@company.com (địa chỉ nhận thư trả lời)"
                  className="mail-inline-input"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowReplyTo(false)
                    setReplyToInput('')
                  }}
                  title="Ẩn trường Reply-To"
                  style={{
                    border: 'none',
                    background: 'none',
                    color: 'var(--text-muted, #878e96)',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  <IconX size={13} />
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                width: '56px',
                fontSize: '12.5px',
                color: 'var(--text-secondary, #606366)',
                fontWeight: 600,
              }}
            >
              Tiêu đề:
            </span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Chủ đề thư..."
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: '5px',
                border: '1px solid var(--border, #e3e6ea)',
                background: 'var(--surface, #ffffff)',
                color: 'var(--text-primary, #232425)',
                outline: 'none',
                fontSize: '12.5px',
              }}
            />
            <button
              type="button"
              className="compose-header-inline-collapse-btn"
              onClick={() => setHeaderCollapsed(true)}
              title="Thu gọn phần Từ, Đến, Cc, Bcc & Tiêu đề để mở rộng vùng soạn thảo"
              aria-label="Thu gọn phần người nhận và tiêu đề"
            >
              ▴ Thu gọn
            </button>
          </div>
            </div>
          )}

          <input
            ref={imageFileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleInsertImageFile}
          />

          {/* VuaOffice Outlook-Parity Rich-Text Ribbon Toolbar (có thể ẩn/hiện) */}
          {!toolbarCollapsed && (
          <div className="compose-toolbar" onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'SELECT') {
              saveSelectionRange()
            }
          }}>

            {/* Undo / Redo / Format Painter / Clear Format */}
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('undo')} title="Hoàn tác (Ctrl+Z)">
              <IconUndo size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('redo')} title="Làm lại (Ctrl+Y)">
              <IconRedo size={13} />
            </button>
            <button
              type="button"
              className={`compose-tb-btn ${copiedFormat ? 'active' : ''}`}
              onClick={handleToggleFormatPainter}
              title={copiedFormat ? 'Quét chọn chữ cần áp định dạng (nhấn lại để huỷ)' : 'Sao chép định dạng (Format Painter)'}
            >
              🖌
            </button>
            <button
              type="button"
              className="compose-tb-btn"
              onClick={() => execCmd('removeFormat')}
              title="Xoá toàn bộ định dạng (Clear Formatting)"
            >
              Tₓ
            </button>

            <div className="compose-tb-sep" />

            {/* Heading / Style Selector */}
            <select
              aria-label="Kiểu đoạn văn"
              className="compose-tb-select"
              value={selectedHeading}
              onChange={(e) => {
                setSelectedHeading(e.target.value)
                execCmd('formatBlock', e.target.value)
              }}
              style={{ width: '82px' }}
            >
              <option value="p">Đoạn văn</option>
              <option value="h1">Tiêu đề 1</option>
              <option value="h2">Tiêu đề 2</option>
              <option value="h3">Tiêu đề 3</option>
            </select>

            {/* Font Family Selector */}
            <select
              aria-label="Phông chữ"
              className="compose-tb-select"
              value={selectedFont}
              onChange={(e) => {
                setSelectedFont(e.target.value)
                execCmd('fontName', e.target.value)
              }}
            >
              <option value="Segoe UI, -apple-system, sans-serif">Segoe UI</option>
              <option value="Inter, -apple-system, sans-serif">Inter / Aptos</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="Calibri, sans-serif">Calibri</option>
              <option value="Helvetica Neue, Helvetica, sans-serif">Helvetica</option>
              <option value="Times New Roman, serif">Times New Roman</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="Tahoma, sans-serif">Tahoma</option>
              <option value="Courier New, monospace">Courier New</option>
              <option value="Roboto, sans-serif">Roboto</option>
            </select>

            {/* Font Size + Step Up/Down */}
            <select
              aria-label="Cỡ chữ"
              className="compose-tb-select"
              value={selectedFontSize}
              onChange={(e) => {
                setSelectedFontSize(e.target.value)
                execCmd('fontSize', e.target.value)
              }}
              style={{ width: '56px' }}
            >
              <option value="1">10px</option>
              <option value="2">12px</option>
              <option value="3">14px</option>
              <option value="4">16px</option>
              <option value="5">18px</option>
              <option value="6">24px</option>
              <option value="7">32px</option>
            </select>
            <button type="button" className="compose-tb-btn" onClick={() => handleStepFontSize(1)} title="Tăng cỡ chữ (A↑)">
              A↑
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => handleStepFontSize(-1)} title="Giảm cỡ chữ (A↓)">
              A↓
            </button>

            <div className="compose-tb-sep" />

            {/* Bold, Italic, Underline, Strikethrough, Sub/Sup */}
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('bold')} title="Đậm (Ctrl+B)">
              <strong>B</strong>
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('italic')} title="Nghiêng (Ctrl+I)">
              <em>I</em>
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('underline')} title="Gạch chân (Ctrl+U)">
              <span style={{ textDecoration: 'underline' }}>U</span>
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('strikeThrough')} title="Gạch ngang">
              <span style={{ textDecoration: 'line-through' }}>S</span>
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('superscript')} title="Chỉ số trên (X²)">
              X²
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('subscript')} title="Chỉ số dưới (X₂)">
              X₂
            </button>

            {/* Text Color Popover */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'textColor' ? 'active' : ''}`}
                onClick={() => setActivePopover((p) => (p === 'textColor' ? null : 'textColor'))}
                title="Màu chữ"
              >
                <span style={{ fontWeight: 700, borderBottom: '2px solid var(--accent)' }}>A</span>
              </button>
              {activePopover === 'textColor' && (
                <div className="compose-popover" style={{ width: '176px' }}>
                  <div className="compose-popover-title">MÀU CHỮ</div>
                  <div className="compose-color-grid">
                    {DOC_TEXT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className="compose-color-swatch"
                        style={{ backgroundColor: hex }}
                        title={hex}
                        onClick={() => {
                          execCmd('foreColor', hex)
                          setActivePopover(null)
                        }}
                      />
                    ))}
                  </div>
                  <label className="compose-color-custom">
                    <span>Tuỳ chọn:</span>
                    <input
                      type="color"
                      defaultValue="#0f172a"
                      onChange={(e) => execCmd('foreColor', e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Highlight Color Popover */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'highlight' ? 'active' : ''}`}
                onClick={() => setActivePopover((p) => (p === 'highlight' ? null : 'highlight'))}
                title="Màu nền nổi bật (Highlight)"
              >
                🖍
              </button>
              {activePopover === 'highlight' && (
                <div className="compose-popover" style={{ width: '176px' }}>
                  <div className="compose-popover-title">MÀU NỀN (HIGHLIGHT)</div>
                  <div className="compose-color-grid">
                    {DOC_HIGHLIGHT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className="compose-color-swatch"
                        style={{ backgroundColor: hex === 'transparent' ? 'var(--surface)' : hex }}
                        title={hex === 'transparent' ? 'Không màu nền' : hex}
                        onClick={() => {
                          execCmd('hiliteColor', hex)
                          setActivePopover(null)
                        }}
                      >
                        {hex === 'transparent' ? '×' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="compose-tb-sep" />

            {/* Alignment + Line Spacing */}
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('justifyLeft')} title="Căn trái">
              <IconAlignLeft size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('justifyCenter')} title="Căn giữa">
              <IconAlignCenter size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('justifyRight')} title="Căn phải">
              <IconAlignRight size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('justifyFull')} title="Căn đều 2 bên">
              <IconAlignJustify size={13} />
            </button>
            <select
              aria-label="Giãn dòng"
              className="compose-tb-select"
              value={lineSpacing}
              onChange={(e) => setLineSpacing(e.target.value)}
              title="Giãn dòng (Line Spacing)"
              style={{ width: '54px' }}
            >
              <option value="1.15">1.15×</option>
              <option value="1.4">1.4×</option>
              <option value="1.65">1.65×</option>
              <option value="2">2.0×</option>
            </select>

            <div className="compose-tb-sep" />

            {/* Lists + Indent/Outdent + Quote + Code + HR */}
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('insertUnorderedList')} title="Danh sách dấu chấm">
              <IconList size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('insertOrderedList')} title="Danh sách số">
              <IconListOrdered size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('outdent')} title="Giảm thụt lề (Outdent)">
              ⇤
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('indent')} title="Tăng thụt lề (Indent)">
              ⇥
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('formatBlock', 'blockquote')} title="Khối trích dẫn">
              <IconQuote size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('formatBlock', 'pre')} title="Khối mã nguồn">
              <IconCode size={13} />
            </button>
            <button type="button" className="compose-tb-btn" onClick={() => execCmd('insertHorizontalRule')} title="Đường kẻ ngang">
              ―
            </button>

            <div className="compose-tb-sep" />

            {/* Link / Unlink Popover */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'link' ? 'active' : ''}`}
                onClick={() => {
                  saveSelectionRange()
                  setActivePopover((p) => (p === 'link' ? null : 'link'))
                }}
                title="Chèn / Gỡ liên kết"
              >
                <IconLink size={13} />
              </button>
              {activePopover === 'link' && (
                <div className="compose-popover" style={{ width: '250px' }}>
                  <div className="compose-popover-title">CHÈN LIÊN KẾT</div>
                  <input
                    type="url"
                    className="compose-popover-input"
                    placeholder="https://vuaoffice.com"
                    value={linkUrlInput}
                    onChange={(e) => setLinkUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleInsertLink()}
                  />
                  <input
                    type="text"
                    className="compose-popover-input"
                    placeholder="Văn bản hiển thị (tuỳ chọn)"
                    value={linkLabelInput}
                    onChange={(e) => setLinkLabelInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleInsertLink()}
                  />
                  <div className="compose-popover-actions">
                    <button
                      type="button"
                      className="compose-popover-btn"
                      onClick={() => {
                        execCmd('unlink')
                        setActivePopover(null)
                      }}
                    >
                      Gỡ link
                    </button>
                    <button
                      type="button"
                      className="compose-popover-btn primary"
                      onClick={handleInsertLink}
                      disabled={!linkUrlInput.trim()}
                    >
                      Chèn liên kết
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Table 6×6 Grid Picker */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'table' ? 'active' : ''}`}
                onClick={() => {
                  saveSelectionRange()
                  setActivePopover((p) => (p === 'table' ? null : 'table'))
                }}
                title="Chèn bảng dữ liệu (chọn kích thước)"
              >
                <IconTable size={13} />
              </button>
              {activePopover === 'table' && (
                <div className="compose-popover" style={{ width: '176px' }}>
                  <div className="compose-popover-title">
                    CHÈN BẢNG ({tableHover.r} × {tableHover.c})
                  </div>
                  <div className="compose-table-grid">
                    {Array.from({ length: 6 }, (_, rIdx) =>
                      Array.from({ length: 6 }, (_, cIdx) => {
                        const r = rIdx + 1
                        const c = cIdx + 1
                        const active = r <= tableHover.r && c <= tableHover.c
                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            className={`compose-table-cell ${active ? 'active' : ''}`}
                            onMouseEnter={() => setTableHover({ r, c })}
                            onClick={() => {
                              execCmd('insertHTML', buildHtmlTable(r, c))
                              setActivePopover(null)
                            }}
                            aria-label={`Bảng ${r} hàng ${c} cột`}
                          />
                        )
                      }),
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Image Popover (Upload from file OR URL) */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'image' ? 'active' : ''}`}
                onClick={() => {
                  saveSelectionRange()
                  setActivePopover((p) => (p === 'image' ? null : 'image'))
                }}
                title="Chèn hình ảnh (từ máy tính hoặc URL)"
              >
                <IconImage size={13} />
              </button>
              {activePopover === 'image' && (
                <div className="compose-popover" style={{ width: '250px' }}>
                  <div className="compose-popover-title">CHÈN HÌNH ẢNH</div>
                  <button
                    type="button"
                    className="compose-popover-btn primary"
                    style={{ width: '100%', marginBottom: '8px' }}
                    onClick={() => imageFileInputRef.current?.click()}
                  >
                    📁 Tải ảnh từ máy tính...
                  </button>
                  <input
                    type="url"
                    className="compose-popover-input"
                    placeholder="Hoặc dán URL hình ảnh (https://...)"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleInsertImageUrl()}
                  />
                  <div className="compose-popover-actions">
                    <button
                      type="button"
                      className="compose-popover-btn primary"
                      onClick={handleInsertImageUrl}
                      disabled={!imageUrlInput.trim()}
                    >
                      Chèn từ URL
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Emoji Picker */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn ${activePopover === 'emoji' ? 'active' : ''}`}
                onClick={() => {
                  saveSelectionRange()
                  setActivePopover((p) => (p === 'emoji' ? null : 'emoji'))
                }}
                title="Chèn biểu tượng cảm xúc (Emoji)"
              >
                😊
              </button>
              {activePopover === 'emoji' && (
                <div className="compose-popover" style={{ width: '204px' }}>
                  <div className="compose-popover-title">BIỂU TƯỢNG CẢM XÚC</div>
                  <div className="compose-emoji-grid">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className="compose-emoji-btn"
                        onClick={() => {
                          execCmd('insertText', em)
                          setActivePopover(null)
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="compose-tb-sep" />

            {/* Professional Signature Dropdown */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn compose-tb-labeled ${activePopover === 'signature' ? 'active' : ''}`}
                onClick={() => setActivePopover((p) => (p === 'signature' ? null : 'signature'))}
                title="Chọn hoặc quản lý chữ ký email chuyên nghiệp"
              >
                <IconSignature size={13} />
                <span>Chữ ký</span>
              </button>

              {activePopover === 'signature' && (
                <div className="compose-popover" style={{ width: '250px', padding: '4px 0' }}>
                  <div className="compose-popover-title" style={{ padding: '6px 12px' }}>
                    CHỮ KÝ EMAIL
                  </div>
                  <button
                    type="button"
                    className={`compose-popover-item ${activeSignatureId === '' ? 'selected' : ''}`}
                    onClick={() => handleSelectSignature(null)}
                  >
                    <span>🚫 Không dùng chữ ký</span>
                    {activeSignatureId === '' && <span className="compose-popover-tag">Đang chọn</span>}
                  </button>
                  {signatures.map((sig) => {
                    const isSelected = activeSignatureId === sig.id
                    const accAssign = signatureDefaults?.[fromAccountId]
                    const isDefaultForMode = isReplyOrForwardRef.current
                      ? accAssign?.replyForwardSignatureId === sig.id
                      : accAssign?.newMailSignatureId === sig.id
                    return (
                      <button
                        key={sig.id}
                        type="button"
                        className={`compose-popover-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectSignature(sig)}
                      >
                        <span className="compose-popover-item-label">{sig.name}</span>
                        {isSelected ? (
                          <span className="compose-popover-tag">Đang dùng</span>
                        ) : isDefaultForMode ? (
                          <span className="compose-popover-tag muted">Mặc định</span>
                        ) : null}
                      </button>
                    )
                  })}
                  {onOpenSignatureManager && (
                    <>
                      <div className="mail-ctx-sep" />
                      <button
                        type="button"
                        className="compose-popover-item action"
                        onClick={() => {
                          setActivePopover(null)
                          onOpenSignatureManager()
                        }}
                      >
                        <span>⚙ Quản lý chữ ký...</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Templates Dropdown */}
            <div className="compose-tb-anchor">
              <button
                type="button"
                className={`compose-tb-btn compose-tb-labeled ${activePopover === 'template' ? 'active' : ''}`}
                onClick={() => setActivePopover((p) => (p === 'template' ? null : 'template'))}
                title="Chọn mẫu email có sẵn (Email Templates)"
              >
                <IconTemplate size={13} />
                <span>Mẫu thư</span>
              </button>

              {activePopover === 'template' && (
                <div className="compose-popover" style={{ width: '260px', padding: '4px 0' }}>
                  <div className="compose-popover-title" style={{ padding: '6px 12px' }}>
                    MẪU EMAIL CHUẨN
                  </div>
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className="compose-popover-item col"
                      onClick={() => applyTemplate(tpl)}
                    >
                      <span className="compose-popover-item-label">{tpl.title}</span>
                      <span className="compose-popover-item-sub">
                        {tpl.category ? `[${tpl.category}] ` : ''}
                        {tpl.subject}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {/* VuaOffice Mail Document Writing Canvas */}
          <div
            className="compose-canvas-shell"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
              padding: isExpanded ? '16px 24px' : '12px 16px',
            }}
          >
            <div
              ref={editorRef}
              contentEditable
              onInput={handleEditorInput}
              onKeyDown={handleEditorKeyDown}
              onPaste={handleEditorPaste}
              onClick={(e) => {
                const target = e.target as HTMLElement | null
                if (target && target.tagName === 'IMG') {
                  setSelectedInlineImg(target as HTMLImageElement)
                } else {
                  setSelectedInlineImg(null)
                }
              }}
              onMouseUp={handleEditorMouseUp}
              onKeyUp={saveSelectionRange}
              className={`compose-editor-paper ${copiedFormat ? 'format-painter-active' : ''}`}
              style={{
                flex: '1 0 auto',
                padding: isExpanded ? '28px 36px' : '20px 24px',
                lineHeight: lineSpacing,
                fontFamily: selectedFont,
              }}
            />

            {/* C5: Inline Text Prediction Hint (Tab để chèn nhanh) */}
            {inlinePrediction && (
              <div className="compose-prediction-bar" role="status">
                <span>
                  ✨ Gợi ý gõ nhanh: <strong>“{inlinePrediction}”</strong>
                </span>
                <button
                  type="button"
                  className="compose-popover-btn primary"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    document.execCommand('insertText', false, inlinePrediction)
                    setInlinePrediction(null)
                    if (editorRef.current) {
                      bodyHtmlRef.current = editorRef.current.innerHTML
                      setBodyHtml(editorRef.current.innerHTML)
                    }
                  }}
                >
                  Tab — Chèn
                </button>
                <button
                  type="button"
                  className="compose-popover-btn"
                  onClick={() => setInlinePrediction(null)}
                >
                  ×
                </button>
              </div>
            )}

            {/* C5: Accessibility Checker Results */}
            {a11yIssues && (
              <div className="compose-a11y-panel" role="region" aria-label="Kiểm tra khả năng tiếp cận">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>
                    ♿ Kiểm tra khả năng tiếp cận (Accessibility):{' '}
                    {a11yIssues.length === 0 ? 'Đạt chuẩn 100%!' : `${a11yIssues.length} gợi ý cải thiện`}
                  </strong>
                  <button
                    type="button"
                    className="compose-popover-btn"
                    onClick={() => setA11yIssues(null)}
                  >
                    Đóng
                  </button>
                </div>
                {a11yIssues.map((iss, idx) => (
                  <div key={`${iss.code}-${idx}`} style={{ fontSize: '11.5px', marginTop: '4px' }}>
                    • {iss.message}
                  </div>
                ))}
              </div>
            )}

            {/* Smart Paste 3-option bar (C2) */}
            {lastPasteInfo && (
              <div className="compose-smart-paste-bar" role="toolbar" aria-label="Tùy chọn dán thông minh">
                <span>📋 Tùy chọn dán:</span>
                <button
                  type="button"
                  className={`compose-popover-btn${lastPasteInfo.mode === 'source' ? ' primary' : ''}`}
                  onClick={() => applySmartPasteMode('source')}
                >
                  Giữ nguyên nguồn
                </button>
                <button
                  type="button"
                  className={`compose-popover-btn${lastPasteInfo.mode === 'match' ? ' primary' : ''}`}
                  onClick={() => applySmartPasteMode('match')}
                >
                  Khớp kiểu đích
                </button>
                <button
                  type="button"
                  className={`compose-popover-btn${lastPasteInfo.mode === 'plain' ? ' primary' : ''}`}
                  onClick={() => applySmartPasteMode('plain')}
                >
                  Thuần văn bản
                </button>
                <button
                  type="button"
                  className="compose-popover-btn"
                  onClick={() => setLastPasteInfo(null)}
                  title="Ẩn thanh dán"
                >
                  ×
                </button>
              </div>
            )}

            {/* Inline Image Resize / Compress Bar (C2) */}
            {selectedInlineImg && (
              <div className="compose-smart-paste-bar" role="toolbar" aria-label="Điều chỉnh ảnh inline">
                <span>🖼️ Kích thước ảnh:</span>
                <button type="button" className="compose-popover-btn" onClick={() => void resizeSelectedInlineImage(40)}>
                  Nhỏ (40%)
                </button>
                <button type="button" className="compose-popover-btn" onClick={() => void resizeSelectedInlineImage(70)}>
                  Vừa (70%)
                </button>
                <button type="button" className="compose-popover-btn" onClick={() => void resizeSelectedInlineImage(100)}>
                  Gốc (100%)
                </button>
                <button type="button" className="compose-popover-btn primary" onClick={() => void resizeSelectedInlineImage('compress')}>
                  Nén nhẹ
                </button>
                <button type="button" className="compose-popover-btn" onClick={() => setSelectedInlineImg(null)}>
                  ×
                </button>
              </div>
            )}

            {/* @mention autocomplete dropdown */}
            {mentionQuery !== null && (() => {
              const q = mentionQuery.toLowerCase()
              const matches = contactSuggestions
                .filter(
                  (c) =>
                    !q ||
                    (c.name || '').toLowerCase().includes(q) ||
                    c.email.toLowerCase().includes(q),
                )
                .slice(0, 6)
              if (matches.length === 0) return null
              return (
                <div className="compose-mention-menu" role="listbox" aria-label="Gợi ý gắn thẻ người nhận">
                  <div className="compose-popover-title" style={{ padding: '4px 10px' }}>
                    GẮN THẺ (@MENTION) — TỰ THÊM VÀO ĐẾN:
                  </div>
                  {matches.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="compose-popover-item col"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertMentionContact(c)
                      }}
                    >
                      <span className="compose-popover-item-label">{c.name || c.email}</span>
                      <span className="compose-popover-item-sub">{c.email}</span>
                    </button>
                  ))}
                </div>
              )
            })()}
          </div>

          {/* Forgotten Attachment Warning Banner */}
          {forgottenAttachmentWarning && (
            <div className="compose-attachment-warn" role="alert">
              <span>
                📎 Thư của bạn có nhắc tới tệp đính kèm nhưng chưa có tệp nào được chọn. Bạn có muốn đính kèm ngay không?
              </span>
              <div className="compose-attachment-warn-actions">
                <button
                  type="button"
                  className="compose-popover-btn primary"
                  onClick={() => void handlePickAttachments()}
                >
                  Đính kèm tệp
                </button>
                <button
                  type="button"
                  className="compose-popover-btn"
                  onClick={() => handleSend(true)}
                >
                  Vẫn gửi thư
                </button>
              </div>
            </div>
          )}

          {/* 25MB Attachment / Inline Image Limit Warning Banner (C2) */}
          {(isOverAttachmentLimit || oversizeLimitWarning) && (
            <div className="compose-attachment-warn is-danger" role="alert">
              <span>
                ⚠️ Tổng dung lượng tệp & ảnh inline ({(totalPayloadBytes / (1024 * 1024)).toFixed(1)} MB) vượt quá giới hạn chuẩn 25 MB của hầu hết máy chủ SMTP. Hãy gỡ bớt tệp hoặc nén ảnh.
              </span>
              <div className="compose-attachment-warn-actions">
                <button
                  type="button"
                  className="compose-popover-btn"
                  onClick={() => handleSend(true)}
                >
                  Vẫn thử gửi
                </button>
              </div>
            </div>
          )}

          {/* Danh sách tệp đính kèm thật */}
          {attachments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {attachments.map((att, idx) => (
                <span key={`${att.filename}-${idx}`} className="mail-attach-chip">
                  <AttachmentFileIcon
                    filename={att.filename}
                    contentType={att.mimeType}
                    size={16}
                  />
                  <span>{att.filename}</span>
                  <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                  </span>
                  <button
                    type="button"
                    className="mail-attach-chip-remove"
                    title="Gỡ tệp đính kèm"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="compose-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="compose-footer-btn"
              onClick={() => void handlePickAttachments()}
            >
              <IconPaperclip size={13} />
              <span>Đính kèm tệp{attachments.length > 0 ? ` (${attachments.length})` : ''}</span>
            </button>

            <label className="compose-footer-field">
              <span>Ưu tiên:</span>
              <select
                aria-label="Mức ưu tiên thư"
                className="compose-tb-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as EmailPriority)}
              >
                <option value="normal">Bình thường</option>
                <option value="high">Cao (!)</option>
                <option value="low">Thấp</option>
              </select>
            </label>

            <label className="compose-footer-field">
              <span>Độ mật:</span>
              <select
                aria-label="Phân loại độ mật thư"
                className="compose-tb-select"
                value={sensitivity}
                onChange={(e) => setSensitivity(e.target.value as EmailSensitivity)}
              >
                <option value="normal">{SENSITIVITY_LABELS.normal}</option>
                <option value="personal">{SENSITIVITY_LABELS.personal}</option>
                <option value="private">{SENSITIVITY_LABELS.private}</option>
                <option value="confidential">{SENSITIVITY_LABELS.confidential}</option>
              </select>
            </label>

            <label className="compose-footer-field" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={requestReadReceipt}
                onChange={(e) => setRequestReadReceipt(e.target.checked)}
              />
              <span>Xác nhận đã đọc</span>
            </label>

            <label className="compose-footer-field" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={requestDeliveryReceipt}
                onChange={(e) => setRequestDeliveryReceipt(e.target.checked)}
              />
              <span>Báo đã chuyển (DSN)</span>
            </label>

            <button
              type="button"
              className="compose-footer-btn"
              title="Kiểm tra khả năng tiếp cận (alt ảnh, bảng, tương phản)"
              onClick={() => {
                const html = editorRef.current ? editorRef.current.innerHTML : bodyHtmlRef.current
                setA11yIssues(checkComposeAccessibility(html))
              }}
            >
              ♿ Kiểm tra A11y
            </button>

            {scheduledSendAtIso && (
              <span className="compose-schedule-pill">
                ⏰ Hẹn gửi: {new Date(scheduledSendAtIso).toLocaleString('vi-VN')}
                <button
                  type="button"
                  className="mail-attach-chip-remove"
                  title="Bỏ hẹn giờ (gửi ngay)"
                  onClick={() => setScheduledSendAtIso('')}
                >
                  ×
                </button>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="compose-footer-btn"
              title="Xoá bản nháp và đóng cửa sổ"
              onClick={() => void handleDiscardDraft()}
            >
              Bỏ nháp
            </button>
            <button
              type="button"
              className="compose-footer-btn"
              disabled={isSavingDraft}
              title="Lưu ngay vào thư mục Thư nháp"
              onClick={() => void persistDraftNow({ force: true, silent: false })}
            >
              {isSavingDraft ? 'Đang lưu...' : 'Lưu nháp'}
            </button>
            <div className="compose-send-split">
              <button
                type="button"
                className="compose-send-main-btn"
                onClick={() => handleSend(false)}
              >
                <IconSend size={14} color="var(--mail-on-accent)" />
                <span>{scheduledSendAtIso ? 'Hẹn giờ gửi' : 'Gửi thư (Send)'}</span>
              </button>
              <button
                type="button"
                className="compose-send-caret-btn"
                title="Hẹn giờ gửi thư (Scheduled Send)"
                aria-label="Tuỳ chọn hẹn giờ gửi thư"
                onClick={() => setActivePopover((p) => (p === 'schedule' ? null : 'schedule'))}
              >
                ▾
              </button>
              {activePopover === 'schedule' && (
                <div className="compose-popover compose-popover-up" style={{ width: '248px' }}>
                  <div className="compose-popover-title">HẸN GIỜ GỬI THƯ</div>
                  <button
                    type="button"
                    className="compose-popover-item"
                    onClick={() => {
                      setScheduledSendAtIso(computeSchedulePreset('1h'))
                      setActivePopover(null)
                    }}
                  >
                    <span>⏱ Sau 1 giờ nữa</span>
                  </button>
                  <button
                    type="button"
                    className="compose-popover-item"
                    onClick={() => {
                      setScheduledSendAtIso(computeSchedulePreset('tomorrow8'))
                      setActivePopover(null)
                    }}
                  >
                    <span>🌅 Sáng mai 08:00</span>
                  </button>
                  <button
                    type="button"
                    className="compose-popover-item"
                    onClick={() => {
                      setScheduledSendAtIso(computeSchedulePreset('nextMon8'))
                      setActivePopover(null)
                    }}
                  >
                    <span>📅 Thứ Hai tới 08:00</span>
                  </button>
                  <div className="mail-ctx-sep" />
                  <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <input
                      type="datetime-local"
                      className="compose-popover-input"
                      value={customScheduleInput}
                      onChange={(e) => setCustomScheduleInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="compose-popover-btn primary"
                      disabled={!customScheduleInput}
                      onClick={() => {
                        const dt = new Date(customScheduleInput)
                        if (!Number.isNaN(dt.getTime())) {
                          setScheduledSendAtIso(dt.toISOString())
                          setActivePopover(null)
                        }
                      }}
                    >
                      Chọn thời điểm này
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      </div>
    </>
  )
}
