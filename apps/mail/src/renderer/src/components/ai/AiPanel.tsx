import {
  AI_PANEL_WIDTH_DEFAULT,
  AI_QUEUE_LABELS,
  AiComposer,
  AiModelPicker,
  AiPanelSideButton,
  AiQueueStrip,
  AiSkillChips,
  AiSkillsMenu,
  AiTypingIndicator,
  AiUsageChip,
  Markdown,
  addTokenUsage,
  aiPanelWidthAtPointer,
  clampAiPanelWidth,
  createFileNav,
  loadAiPanelWidth,
  saveAiPanelWidth,
  useChatRunQueue,
  type AiModelPickerBridge,
  type AiTokenUsageView,
} from '@genoffice/ui'
import { useEffect, useRef, useState } from 'react'
import type {
  DragEvent as ReactDragEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
} from 'react'
import { AgentLoop, composeSkills, withAttachedSkills } from '@genoffice/agent-core'
import { AttachmentFileIcon } from '../common/AttachmentFileIcon'
import type { AgentImage } from '@genoffice/agent-core'
import type { AiSettings } from '@genoffice/ai-provider/browser'
import { normalizeLang, type Lang } from '@genoffice/i18n'
import sendEnterOff from '../../assets/send-enter-off.png'
import sendEnterOn from '../../assets/send-enter-on.png'
import sendStop from '../../assets/send-stop.png'
import type { AttachmentAddResult, AttachmentMeta, EmailMessage } from '../../../../shared/types'
import { GensparkMark } from '../ribbon/GensparkMark'
import { createFilesSkill, isImageAttachment } from './files-skill'
import { createMailSkill } from './mail-skill'
import { createMailTransport } from './mail-transport'

const PANEL_WIDTH_KEY = 'mail-ai-panel-width'

const PASTE_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
}

interface ToolActivity {
  name: string
  summary: string
  isError?: boolean
  output?: string
}

interface ChatEntry {
  role: 'user' | 'assistant'
  text: string
  streaming?: boolean
  isError?: boolean
  /** Lượt chạy lỗi và tin nhắn người dùng đã được hoàn tác khỏi context của model */
  undelivered?: boolean
  tools?: ToolActivity[]
  attachments?: AttachmentMeta[]
  skills?: string[]
  usage?: AiTokenUsageView
}

type Phase = 'thinking' | 'replying' | 'working'

const MODEL_BRIDGE: AiModelPickerBridge = {
  getSettings: () =>
    window.vuaMail?.getAiSettings?.() ??
    Promise.resolve({ provider: 'gsk', model: '' } as unknown as AiSettings),
  setSettings: (settings) => window.vuaMail?.setAiSettings?.(settings) ?? Promise.resolve(),
  onSettingsChanged: (handler) => window.vuaMail?.onAiSettingsChanged?.(handler) ?? (() => {}),
  gskLoggedIn: () =>
    window.vuaMail?.gskStatus?.().then((s) => !!s?.loggedIn) ?? Promise.resolve(false),
  openModelSettings: () => window.vuaMail?.openAiModelSettings?.().catch(() => {}),
}

export interface AiPanelProps {
  onCollapse: () => void
  selectedEmail: EmailMessage | null
  /** Nút AI trên Ribbon đẩy prompt chạy ngay; nonce mới kích hoạt lượt chạy */
  preset?: { text: string; nonce: number } | null
  onApplyReply: (replyText: string) => void
  onCreateTask?: (title: string) => void
  onCreateCalendar?: (event: {
    title: string
    dateIso: string
    time?: string
    location?: string
  }) => void
}

export function AiPanel({
  onCollapse,
  selectedEmail,
  preset,
  onApplyReply,
  onCreateTask,
  onCreateCalendar,
}: AiPanelProps): ReactElement {
  const [lang, setLang] = useState<Lang>(() =>
    normalizeLang(typeof document !== 'undefined' ? document.documentElement.lang : 'vi'),
  )
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [prompt, setPrompt] = useState('')
  const [attachedSkills, setAttachedSkills] = useState<string[]>([])
  const attachedSkillsRef = useRef(attachedSkills)
  attachedSkillsRef.current = attachedSkills
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState<Phase>('thinking')
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([])
  const [attachNotice, setAttachNotice] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const chatRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)

  const msgQueue = useChatRunQueue<void>({
    busy,
    submit: (text) => {
      const loop = loopRef.current
      if (!loop || loop.busy) return false
      send(text)
      return true
    },
  })

  useEffect(() => {
    let alive = true
    void window.vuaMail
      ?.getLanguage?.()
      .then((l) => {
        if (alive && l) setLang(l)
      })
      .catch(() => {})
    const off = window.vuaMail?.onLanguageChanged?.((l) => {
      if (alive && l) setLang(l)
    })
    return () => {
      alive = false
      off?.()
    }
  }, [])

  const attachmentsRef = useRef(attachments)
  attachmentsRef.current = attachments
  const sentAttachmentsRef = useRef<AttachmentMeta[]>([])
  const availableAttachments = (): AttachmentMeta[] => {
    const seen = new Set<string>()
    return [...sentAttachmentsRef.current, ...attachmentsRef.current].filter((a) =>
      seen.has(a.path) ? false : (seen.add(a.path), true),
    )
  }

  const runUsageRef = useRef<AiTokenUsageView | undefined>(undefined)
  const [sessionUsage, setSessionUsage] = useState<AiTokenUsageView | undefined>(undefined)

  // Chiều rộng ưu tiên (lưu localStorage) và chiều rộng hiển thị khớp cửa sổ hiện tại
  const preferredWidthRef = useRef(loadAiPanelWidth(PANEL_WIDTH_KEY) ?? AI_PANEL_WIDTH_DEFAULT)
  const [panelWidth, setPanelWidth] = useState(() => clampAiPanelWidth(preferredWidthRef.current))
  const [resizing, setResizing] = useState(false)
  const asideRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const dock = asideRef.current?.closest('.ai-dock') as HTMLElement | null
    dock?.style.setProperty('--ai-panel-width', `${panelWidth}px`)
  }, [panelWidth])

  const settingsRef = useRef<AiSettings | null>(null)
  const selectedEmailRef = useRef(selectedEmail)
  selectedEmailRef.current = selectedEmail
  const onApplyReplyRef = useRef(onApplyReply)
  onApplyReplyRef.current = onApplyReply
  const onCreateTaskRef = useRef(onCreateTask)
  onCreateTaskRef.current = onCreateTask
  const onCreateCalendarRef = useRef(onCreateCalendar)
  onCreateCalendarRef.current = onCreateCalendar

  const patchLast = (patch: Partial<ChatEntry> | ((last: ChatEntry) => Partial<ChatEntry>)) => {
    setChat((prev) => {
      const next = [...prev]
      const last = next[next.length - 1]
      if (!last || last.role !== 'assistant') return prev
      next[next.length - 1] = { ...last, ...(typeof patch === 'function' ? patch(last) : patch) }
      return next
    })
  }

  // Khởi tạo AgentLoop đúng một lần; mọi giá trị thay đổi đều đi qua ref getter
  const loopRef = useRef<AgentLoop | null>(null)
  if (!loopRef.current) {
    loopRef.current = new AgentLoop({
      transport: createMailTransport(() => settingsRef.current!),
      skill: composeSkills('mail+files', '', [
        createMailSkill({
          getSelectedEmail: () => selectedEmailRef.current,
          getEmailBody: async (emailId) => {
            if (!window.vuaMail) return null
            return window.vuaMail.getEmailBody(emailId)
          },
          onDraftReply: (replyText) => onApplyReplyRef.current(replyText),
          onCreateTodo: (title) => onCreateTaskRef.current?.(title),
          onCreateCalendarEvent: (ev) => onCreateCalendarRef.current?.(ev),
        }),
        createFilesSkill(availableAttachments),
      ]),
      events: {
        onText: (text) => {
          setPhase('replying')
          patchLast({ text })
        },
        onToolExecuted: ({ call, execution }) => {
          setPhase('working')
          patchLast((last) => ({
            tools: [
              ...(last.tools ?? []),
              {
                name: call.name,
                summary: execution.summary,
                isError: execution.isError,
                output: execution.output?.slice(0, 2000),
              },
            ],
          }))
        },
        onTurnEnd: () => {
          setPhase('thinking')
          patchLast({ streaming: false })
          setChat((prev) => [...prev, { role: 'assistant', text: '', streaming: true }])
        },
        onUsage: (usage) => {
          runUsageRef.current = addTokenUsage(runUsageRef.current, usage)
          setSessionUsage((prev) => addTokenUsage(prev, usage))
          patchLast({ usage: runUsageRef.current })
        },
        onDone: ({ text, cancelled, turnLimit, truncated }) => {
          const base = turnLimit
            ? [text, 'Đã đạt giới hạn lượt xử lý.'].filter(Boolean).join('\n\n')
            : text || (cancelled ? 'Đã dừng phản hồi.' : '')
          const final = truncated
            ? [base, 'Phản hồi bị cắt ngắn do chạm giới hạn độ dài đầu ra.']
                .filter(Boolean)
                .join('\n\n')
            : base
          patchLast((last) => ({
            streaming: false,
            text: final || (last.tools?.length ? last.text : '(Không có phản hồi)'),
          }))
          setBusy(false)
        },
        onError: (error) => {
          setChat((prev) => {
            const next = [...prev]
            for (let i = next.length - 1; i >= 0; i--) {
              const entry = next[i]!
              if (entry.role === 'user') {
                next[i] = { ...entry, undelivered: true }
                break
              }
            }
            const last = next.at(-1)
            if (last?.role === 'assistant') {
              next[next.length - 1] = { ...last, streaming: false, text: error, isError: true }
            }
            return next
          })
          setBusy(false)
        },
      },
    })
  }

  useEffect(() => {
    if (stickToBottomRef.current) {
      chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight })
    }
  }, [chat, busy])

  const onChatScroll = (): void => {
    const el = chatRef.current
    if (!el) return
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
  }

  const withSkillBodies = async (instruction: string, names: readonly string[]) => {
    if (names.length === 0) return instruction
    const bodies = await Promise.all(
      names.map(async (name) => {
        try {
          const body = await window.vuaMail?.skillText?.(name)
          return body != null ? { name, body } : null
        } catch {
          return null
        }
      }),
    )
    return withAttachedSkills(
      instruction,
      bodies.filter((b): b is { name: string; body: string } => b !== null),
    )
  }

  const collectAgentImages = async (atts: AttachmentMeta[]): Promise<AgentImage[]> => {
    const out: AgentImage[] = []
    for (const a of atts) {
      if (!isImageAttachment(a.ext)) continue
      const img = await window.vuaMail?.readAttachmentImage?.(a.path)
      if (img?.ok && img.base64 && img.mime) out.push({ base64: img.base64, mime: img.mime })
    }
    return out
  }

  const send = (text: string, attachSkills = false): void => {
    const instruction = text.trim()
    const loop = loopRef.current
    if (!instruction || !loop || loop.busy) return
    const sentAttachments = [...attachmentsRef.current]
    stickToBottomRef.current = true
    sentAttachmentsRef.current = availableAttachments()
    runUsageRef.current = undefined
    const sentSkills = attachSkills ? attachedSkillsRef.current : []
    if (sentSkills.length > 0) setAttachedSkills([])
    setChat((prev) => [
      ...prev,
      {
        role: 'user',
        text: instruction,
        attachments: sentAttachments,
        ...(sentSkills.length > 0 ? { skills: sentSkills } : {}),
      },
      { role: 'assistant', text: '', streaming: true },
    ])
    setAttachments([])
    setPrompt('')
    setBusy(true)
    setPhase('thinking')
    void (async () => {
      try {
        settingsRef.current = (await window.vuaMail?.getAiSettings?.()) ?? null
        const images = await collectAgentImages(sentAttachments)
        await loop.run(await withSkillBodies(instruction, sentSkills), images)
      } catch (err) {
        patchLast({
          streaming: false,
          text: err instanceof Error ? err.message : String(err),
          isError: true,
        })
        setBusy(false)
      }
    })()
  }

  const stop = (): void => {
    msgQueue.hold()
    loopRef.current?.cancel()
  }

  const listSkillsForMenu = async () =>
    ((await window.vuaMail?.skillsList?.()) ?? []).map(({ name, description }) => ({
      name,
      description,
    }))

  const toggleSkill = (name: string) =>
    setAttachedSkills((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    )

  const enqueueDraft = () => {
    const text = prompt.trim()
    if (!text) return
    msgQueue.enqueue(text, undefined)
    setPrompt('')
  }

  const mergeAttachments = (result: AttachmentAddResult | null | undefined): void => {
    if (!result) return
    if (result.accepted.length > 0) {
      setAttachments((prev) => {
        const seen = new Set(prev.map((a) => a.path))
        return [...prev, ...result.accepted.filter((a) => !seen.has(a.path))]
      })
    }
    if (result.rejected.length > 0) {
      setAttachNotice(result.rejected.join('; '))
      window.setTimeout(() => setAttachNotice(null), 5000)
    }
  }

  const pickAttachments = async (): Promise<void> =>
    mergeAttachments(await window.vuaMail?.pickAttachments?.())

  const onDrop = async (e: ReactDragEvent): Promise<void> => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.vuaMail?.getPathForFile?.(f) ?? '')
      .filter(Boolean)
    if (paths.length > 0) mergeAttachments(await window.vuaMail?.addAttachmentPaths?.(paths))
  }

  const onPasteFiles = async (files: File[]): Promise<void> => {
    const paths: string[] = []
    for (const f of files) {
      const path = window.vuaMail?.getPathForFile?.(f)
      if (path) {
        paths.push(path)
        continue
      }
      const ext = PASTE_MIME_EXT[f.type] ?? f.name.split('.').pop()?.toLowerCase() ?? 'bin'
      mergeAttachments(await window.vuaMail?.addPastedImage?.(await f.arrayBuffer(), ext))
    }
    if (paths.length > 0) mergeAttachments(await window.vuaMail?.addAttachmentPaths?.(paths))
  }

  const removeAttachment = (path: string): void =>
    setAttachments((prev) => prev.filter((a) => a.path !== path))

  useEffect(() => {
    if (!preset) return
    if (loopRef.current?.busy) setPrompt(preset.text)
    else send(preset.text)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chạy đúng một lần cho mỗi nonce
  }, [preset?.nonce])

  useEffect(() => {
    const onResize = (): void => setPanelWidth(clampAiPanelWidth(preferredWidthRef.current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const resizeCleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => () => resizeCleanupRef.current?.(), [])

  const startResize = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const resizer = e.currentTarget
    setResizing(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const onMove = (ev: PointerEvent): void => {
      const w = clampAiPanelWidth(aiPanelWidthAtPointer(ev.clientX))
      preferredWidthRef.current = w
      setPanelWidth(w)
    }
    let done = false
    const cleanup = (): void => {
      if (done) return
      done = true
      resizeCleanupRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      resizer.removeEventListener('lostpointercapture', cleanup)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      setResizing(false)
      saveAiPanelWidth(PANEL_WIDTH_KEY, preferredWidthRef.current)
    }
    resizeCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
    resizer.addEventListener('lostpointercapture', cleanup)
    resizer.setPointerCapture(e.pointerId)
  }

  const typingLabel =
    phase === 'replying'
      ? 'Đang trả lời…'
      : phase === 'working'
        ? 'Đang xử lý…'
        : 'Đang suy nghĩ…'

  const fileNav = createFileNav((path) => {
    void window.vuaMail?.openSourcePath?.(path)
  })

  return (
    <aside
      ref={asideRef}
      className={`copilot${dragOver ? ' ai-panel-dragover' : ''}${resizing ? ' ai-panel-resizing' : ''}`}
      style={{ width: '100%' }}
      dir={lang === 'ar' || lang === 'he' ? 'rtl' : undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          e.stopPropagation()
          setDragOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
      }}
      onDrop={onDrop}
    >
      <div
        className="ai-panel-resizer"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Genspark AI"
      />
      <header className="ai-panel-header">
        <span className="ai-panel-title">
          <GensparkMark size={22} />
          Genspark
        </span>
        <div className="ai-panel-header-actions">
          <AiPanelSideButton
            lang={lang}
            onMove={(side) =>
              window.vuaMail?.setAiPanelPrefs
                ? window.vuaMail.setAiPanelPrefs({ side })
                : Promise.resolve({
                    side,
                    fontSize: 'default',
                    customFontSize: 14,
                    spellcheck: true,
                    showAiSidebar: true,
                    showAiAskTrigger: true,
                    openInNewDocs: true,
                  })
            }
          />
          {chat.length > 0 && (
            <button
              type="button"
              className="ai-header-btn"
              onClick={() => {
                stop()
                loopRef.current?.reset()
                msgQueue.clear()
                setBusy(false)
                setChat([])
                setAttachedSkills([])
              }}
              data-tip="Cuộc trò chuyện mới"
              aria-label="Cuộc trò chuyện mới"
            >
              <IconNewChat />
            </button>
          )}
          <button
            type="button"
            className="ai-header-btn ai-panel-collapse"
            onClick={onCollapse}
            data-tip="Thu gọn bảng AI"
            aria-label="Thu gọn bảng AI"
          >
            <IconCollapse />
          </button>
        </div>
      </header>

      <div className="ai-chat" ref={chatRef} onScroll={onChatScroll}>
        {chat.length === 0 && (
          <div className="ai-chat-empty">
            <div className="ai-chat-empty-title">Trợ lý Genspark AI</div>
            <div className="ai-chat-empty-body">
              {selectedEmail
                ? `Đang chọn thư: "${selectedEmail.subject}". Yêu cầu tóm tắt, soạn phản hồi hoặc trích xuất công việc.`
                : 'Chọn một email hoặc đặt câu hỏi để tóm tắt thư, soạn phản hồi, tạo việc làm và lên lịch họp.'}
            </div>
            <div className="ai-quick-actions">
              <button
                type="button"
                className="ai-quick-btn"
                onClick={() => send('Tóm tắt các ý chính và hành động cần làm từ email đang chọn.')}
              >
                Tóm tắt email
              </button>
              <button
                type="button"
                className="ai-quick-btn"
                onClick={() =>
                  send('Soạn thư phản hồi chuyên nghiệp cho email đang chọn và đưa vào khung soạn thảo.')
                }
              >
                Soạn phản hồi
              </button>
              <button
                type="button"
                className="ai-quick-btn"
                onClick={() => send('Trích xuất các công việc cần làm từ email đang chọn vào To-Do.')}
              >
                Trích xuất To-Do
              </button>
            </div>
          </div>
        )}
        {chat.map((entry, i) => {
          if (entry.role === 'user') {
            return (
              <div key={i} className="ai-msg ai-msg-user">
                {entry.attachments && entry.attachments.length > 0 && (
                  <SentAttachments atts={entry.attachments} />
                )}
                {entry.skills && <AiSkillChips lang={lang} names={entry.skills} />}
                <span dir="auto">{entry.text}</span>
                {entry.undelivered && (
                  <div className="ai-msg-undelivered">
                    Chưa gửi được
                    {!busy && (
                      <button
                        type="button"
                        className="ai-retry-btn"
                        onClick={() => send(entry.text)}
                      >
                        Thử lại
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          }
          const hasTools = (entry.tools?.length ?? 0) > 0
          if (!entry.text && !hasTools) return null
          return (
            <div
              key={i}
              className={`ai-msg ai-msg-assistant${entry.isError ? ' ai-msg-error' : ''}`}
            >
              {hasTools && <ToolChipList tools={entry.tools!} />}
              {entry.usage && (
                <div className="ai-message-usage">
                  <AiUsageChip usage={entry.usage} lang={lang} />
                </div>
              )}
              {entry.text && (
                <div dir="auto">
                  <Markdown text={entry.text} navs={[fileNav]} />
                </div>
              )}
            </div>
          )
        })}
        {busy && <AiTypingIndicator label={typingLabel} />}
      </div>

      <div className="ai-composer">
        {attachNotice && <div className="ai-attach-notice">{attachNotice}</div>}
        {attachments.length > 0 && (
          <div className="ai-attachments">
            {attachments.map((a) => (
              <span key={a.path} className="ai-attachment-chip" title={a.path}>
                <AttachmentFileIcon filename={a.name} size={14} />
                <span>{a.name}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(a.path)}
                  aria-label={`Remove ${a.name}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <AiComposer
          queueStrip={
            <AiQueueStrip
              items={msgQueue.queued}
              labels={AI_QUEUE_LABELS[lang]}
              onUpdate={msgQueue.update}
              onRemove={msgQueue.remove}
              onClear={msgQueue.clear}
              paused={msgQueue.paused}
              onTogglePause={msgQueue.togglePaused}
              onMove={msgQueue.move}
            />
          }
          onQueue={enqueueDraft}
          queuePlaceholder={AI_QUEUE_LABELS[lang].queuePlaceholder}
          value={prompt}
          busy={busy}
          header={
            attachedSkills.length > 0 ? (
              <AiSkillChips lang={lang} names={attachedSkills} onRemove={toggleSkill} />
            ) : undefined
          }
          placeholder="Hỏi Genspark AI bất cứ điều gì về email…"
          hintIdle="Enter để gửi · Shift+Enter xuống dòng"
          hintBusy="Đang trả lời… Nhấn Enter để xếp hàng"
          sendLabel="Gửi"
          stopLabel="Dừng"
          iconOnly
          footerStart={
            <>
              <button
                type="button"
                className="ai-attach-btn"
                onClick={pickAttachments}
                aria-label="Đính kèm tệp"
              >
                +
              </button>
              <AiModelPicker bridge={MODEL_BRIDGE} lang={lang} />
              {sessionUsage && <AiUsageChip usage={sessionUsage} session lang={lang} />}
              <AiSkillsMenu
                lang={lang}
                listSkills={listSkillsForMenu}
                selected={attachedSkills}
                onToggle={toggleSkill}
                onManage={() => void window.vuaMail?.openSkillsSettings?.().catch(() => {})}
              />
            </>
          }
          sendIconEnabled={<img src={sendEnterOn} alt="" aria-hidden />}
          sendIconDisabled={<img src={sendEnterOff} alt="" aria-hidden />}
          stopIcon={<img src={sendStop} alt="" aria-hidden />}
          onPasteFiles={onPasteFiles}
          onChange={setPrompt}
          onSend={() => send(prompt, true)}
          onStop={stop}
        />
      </div>
    </aside>
  )
}

function SentAttachments({ atts }: { atts: AttachmentMeta[] }) {
  return (
    <div className="ai-msg-attachments">
      {atts.map((a) => (
        <span key={a.path} className="ai-attachment-chip sent" title={a.path}>
          <AttachmentFileIcon filename={a.name} size={14} />
          <span>{a.name}</span>
        </span>
      ))}
    </div>
  )
}

function StepIcon({ status }: { status: 'running' | 'done' | 'error' }) {
  if (status === 'running') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M6.5 3.5h11M6.5 20.5h11M8 3.5v3.2c0 2.6 4 4.2 4 5.3 0 1.1 4 2.7 4 5.3v3.2M16 3.5v3.2c0 2.6-4 4.2-4 5.3 0 1.1-4 2.7-4 5.3v3.2" />
      </svg>
    )
  }
  if (status === 'error') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
      </svg>
    )
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.4 2.4 2.4 4.6-5" />
    </svg>
  )
}

function ToolChipList({ tools }: { tools: ToolActivity[] }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [userOpen, setUserOpen] = useState<boolean | null>(null)

  const toggle = (j: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(j)) next.delete(j)
      else next.add(j)
      return next
    })
  }

  const open = userOpen ?? false
  const label = `Đã thực hiện · ${tools.length} bước`

  return (
    <div className="ai-work-group">
      <button
        type="button"
        className="ai-work-group-summary"
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
      >
        <span className="ai-work-group-label">{label}</span>
        <span className={`ai-tool-chip-caret${open ? ' open' : ''}`} aria-hidden>
          ›
        </span>
      </button>
      <div className={`ai-work-group-body${open ? ' open' : ''}`}>
        <div className="ai-work-group-body-inner">
          {tools.map((tool, j) => {
            const hasOutput = !!tool.output
            const isOpen = expanded.has(j)
            const stepStatus = tool.isError ? 'error' : 'done'
            return (
              <div key={j} className="ai-step-row">
                <span className={`ai-step-icon ${stepStatus}`} aria-hidden>
                  <StepIcon status={stepStatus} />
                </span>
                <div className="ai-step-content">
                  {hasOutput ? (
                    <button
                      type="button"
                      className="ai-step-title clickable"
                      data-tip={tool.name}
                      aria-expanded={isOpen}
                      onClick={() => toggle(j)}
                    >
                      {tool.summary}
                    </button>
                  ) : (
                    <span className="ai-step-title" data-tip={tool.name}>
                      {tool.summary}
                    </span>
                  )}
                  {hasOutput && isOpen && (
                    <div className="ai-step-detail">
                      <div className="ai-tool-output">
                        <div className="ai-tool-output-pre">{tool.output}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Svg({ children }: { children: ReactNode }): ReactElement {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

function IconNewChat(): ReactElement {
  return (
    <Svg>
      <path
        d="M13.5 7.2v-3A1.7 1.7 0 0 0 11.8 2.5H4.2a1.7 1.7 0 0 0-1.7 1.7v6.1a1.7 1.7 0 0 0 1.7 1.7h1.1v2l2.6-2h1.3"
        strokeLinejoin="round"
      />
      <path d="M12.2 9.4v4M10.2 11.4h4" />
    </Svg>
  )
}

function IconCollapse(): ReactElement {
  return (
    <svg
      width={15}
      height={15}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      aria-hidden
    >
      <rect x="1.5" y="2.5" width="13" height="11" rx="1" />
      <path d="M5.5 2.5v11" />
      <path d="M12.5 8H8.1M9.8 5.9 7.7 8l2.1 2.1" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}
