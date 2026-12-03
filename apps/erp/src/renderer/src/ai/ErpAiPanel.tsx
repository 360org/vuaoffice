import React, { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { AgentLoop, withAttachedSkills, type AgentImage } from '@genoffice/agent-core'
import type { Lang } from '@genoffice/i18n'
import {
  AI_PANEL_WIDTH_DEFAULT,
  ATTACHMENT_IMAGE_EXTS,
  AiComposer,
  AiModelPicker,
  AiPanelSideButton,
  AiScopeQuote,
  AiSkillChips,
  AiSkillsMenu,
  AiTypingIndicator,
  AiUsageChip,
  AttachmentCardIcon,
  Markdown,
  addTokenUsage,
  aiPanelWidthAtPointer,
  clampAiPanelWidth,
  fileImageIcon,
  formatAttachmentSize,
  loadAiPanelWidth,
  saveAiPanelWidth,
  truncateCardName,
  type AiModelPickerBridge,
  type AiScopeQuoteData,
  type AiTokenUsageView,
} from '@genoffice/ui'
import type { ErpAttachmentAddResult, ErpAttachmentMeta } from '../../../shared/types'
import iconUrl from '../assets/vuaoffice-icon.svg'
import sendEnterOn from '../assets/send-enter-on.png'
import sendEnterOff from '../assets/send-enter-off.png'
import sendStop from '../assets/send-stop.png'
import { createErpSkill, type ErpAiDeps } from './erp-skill'
import { createErpTransport } from './erp-transport'

const PANEL_WIDTH_KEY = 'erp-ai-panel-width'

export function VuaAiMark({ size = 22 }: { size?: number }): React.ReactElement {
  return (
    <img
      src={iconUrl}
      width={size}
      height={size}
      alt="Genspark AI"
      style={{
        width: size,
        height: size,
        display: 'inline-block',
        verticalAlign: 'middle',
        objectFit: 'contain',
        flexShrink: 0,
      }}
      aria-hidden
    />
  )
}

function IconNewChat({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      aria-hidden
    >
      <path
        d="M 12.68 7.32 v -2.55 A 1.44 1.44 0 0 0 11.23 3.33 H 4.77 a 1.44 1.44 0 0 0 -1.44 1.44 v 5.19 a 1.44 1.44 0 0 0 1.44 1.44 h 0.94 v 1.7 l 2.21 -1.7 h 1.11"
        strokeLinejoin="round"
      />
      <path d="M 11.57 9.19 v 3.4 M 9.87 10.89 h 3.4" />
    </svg>
  )
}

function IconSidebarCollapse({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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

interface ToolActivity {
  name: string
  summary: string
  running?: boolean
  isError?: boolean
  output?: string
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

  const anyRunning = tools.some((tool) => tool.running)
  const open = userOpen ?? anyRunning
  const label = anyRunning ? 'Đang thực hiện...' : `Đã thực hiện · ${tools.length} bước`

  return (
    <div className="ai-work-group">
      <button
        type="button"
        className={`ai-work-group-summary${anyRunning ? ' running' : ''}`}
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
      >
        {anyRunning && !open && <span className="ai-tool-chip-spinner" aria-hidden />}
        <span className="ai-work-group-label">{label}</span>
        <span className={`ai-tool-chip-caret${open ? ' open' : ''}`} aria-hidden>
          ›
        </span>
      </button>
      <div className={`ai-work-group-body${open ? ' open' : ''}`}>
        <div className="ai-work-group-body-inner">
          {tools.map((tool, j) => {
            const hasOutput = !tool.running && !!tool.output
            const isOpen = expanded.has(j)
            const stepStatus = tool.running ? 'running' : tool.isError ? 'error' : 'done'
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
                      aria-expanded={isOpen}
                      onClick={() => toggle(j)}
                    >
                      {tool.summary}
                    </button>
                  ) : (
                    <span className="ai-step-title">{tool.summary}</span>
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

interface ChatEntry {
  role: 'user' | 'assistant'
  text: string
  error?: string
  streaming?: boolean
  tools?: ToolActivity[]
  usage?: AiTokenUsageView
  scope?: AiScopeQuoteData
  skills?: string[]
  attachments?: ErpAttachmentMeta[]
}

const STARTER_PROMPTS = [
  {
    label: 'Phân tích màn hình hệ thống hiện tại',
    prompt: 'Đọc màn hình VuaHeThong Enterprise đang mở và tóm tắt các thông tin chính cho anh.',
  },
  {
    label: 'Tra cứu khách hàng & cơ hội gần đây',
    prompt: 'Tìm 5 cơ hội kinh doanh mới nhất trên hệ thống CRM và tóm tắt trạng thái.',
  },
  {
    label: 'Mở phân hệ Bán hàng (Sales)',
    prompt: 'Chuyển màn hình Enterprise sang danh sách Đơn bán hàng (Sales).',
  },
  {
    label: 'Đồng bộ dữ liệu ngoại tuyến',
    prompt: 'Kiểm tra và chạy đồng bộ vi sai dữ liệu Enterprise ngay bây giờ.',
  },
]

const MODEL_BRIDGE: AiModelPickerBridge = {
  getSettings: () =>
    window.vuaErpApi?.getAiSettings ? window.vuaErpApi.getAiSettings() : Promise.resolve(null as any),
  setSettings: (s) =>
    window.vuaErpApi?.setAiSettings ? window.vuaErpApi.setAiSettings(s) : Promise.resolve(),
  onSettingsChanged: (h) =>
    window.vuaErpApi?.onAiSettingsChanged ? window.vuaErpApi.onAiSettingsChanged(h) : () => {},
  gskLoggedIn: () =>
    window.vuaErpApi?.gskStatus
      ? window.vuaErpApi.gskStatus().then((s) => !!s?.loggedIn)
      : Promise.resolve(false),
  openModelSettings: () =>
    window.vuaErpApi?.openAiModelSettings
      ? window.vuaErpApi.openAiModelSettings().catch(() => {})
      : Promise.resolve(),
}

export interface ErpAiPanelProps {
  isOpen: boolean
  onClose: () => void
  deps: ErpAiDeps
  lang?: string
}

export const ErpAiPanel: React.FC<ErpAiPanelProps> = ({
  isOpen,
  onClose,
  deps,
  lang = 'vi',
}) => {
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionUsage, setSessionUsage] = useState<AiTokenUsageView | undefined>(undefined)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const preferredWidthRef = useRef(loadAiPanelWidth(PANEL_WIDTH_KEY) ?? AI_PANEL_WIDTH_DEFAULT)
  const [panelWidth, setPanelWidth] = useState(() => clampAiPanelWidth(preferredWidthRef.current))
  const [resizing, setResizing] = useState(false)
  const [attachedSkills, setAttachedSkills] = useState<string[]>([])
  const [attachments, setAttachments] = useState<ErpAttachmentMeta[]>([])
  const [attachmentPreviews, setAttachmentPreviews] = useState<Record<string, string>>({})
  const previewRequestedRef = useRef(new Set<string>())
  const [attachNotice, setAttachNotice] = useState<string | null>(null)

  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const loopRef = useRef<AgentLoop | null>(null)
  const aiSettingsRef = useRef<any>(null)
  const depsRef = useRef(deps)
  depsRef.current = deps
  const runUsageRef = useRef<AiTokenUsageView | undefined>(undefined)
  const lastInstructionRef = useRef('')

  useEffect(() => {
    const alive = new Set(attachments.map((a) => a.path))
    setAttachmentPreviews((prev) => {
      const stale = Object.keys(prev).filter((p) => !alive.has(p))
      if (stale.length === 0) return prev
      const next = { ...prev }
      for (const p of stale) delete next[p]
      return next
    })
    for (const p of previewRequestedRef.current) {
      if (!alive.has(p)) previewRequestedRef.current.delete(p)
    }
    for (const a of attachments) {
      if (!ATTACHMENT_IMAGE_EXTS.has(a.ext) || previewRequestedRef.current.has(a.path)) continue
      previewRequestedRef.current.add(a.path)
      void window.vuaErpApi
        ?.readAttachmentImage?.(a.path)
        .then((r) => {
          if (r?.ok && r.base64 && r.mime) {
            setAttachmentPreviews((prev) => ({
              ...prev,
              [a.path]: `data:${r.mime};base64,${r.base64}`,
            }))
          }
        })
        .catch(() => {
          previewRequestedRef.current.delete(a.path)
        })
    }
  }, [attachments])

  const mergeAttachments = (result: ErpAttachmentAddResult | null | undefined) => {
    if (!result) return
    if (result.accepted.length > 0) {
      setAttachments((prev) => {
        const seen = new Set(prev.map((a) => a.path))
        return [...prev, ...result.accepted.filter((a) => !seen.has(a.path))]
      })
    }
    if (result.rejected.length > 0) {
      setAttachNotice(result.rejected.join(';'))
      window.setTimeout(() => setAttachNotice(null), 5000)
    }
  }

  const pickAttachments = async () => {
    const res = await window.vuaErpApi?.pickAttachments?.()
    mergeAttachments(res)
  }

  const removeAttachment = (path: string) => {
    setAttachments((prev) => prev.filter((a) => a.path !== path))
  }

  const listSkillsForMenu = async () => {
    if (!window.vuaErpApi?.skillsList) return []
    try {
      const list = await window.vuaErpApi.skillsList()
      return list.map(({ name, description }) => ({ name, description }))
    } catch {
      return []
    }
  }

  const toggleSkill = (name: string) => {
    setAttachedSkills((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    )
  }

  const withSkillBodies = async (instruction: string, names: readonly string[]) => {
    if (names.length === 0) return instruction
    const bodies = await Promise.all(
      names.map(async (name) => {
        try {
          const body = await window.vuaErpApi?.skillText?.(name)
          return body ? { name, body } : null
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

  useEffect(() => {
    const onResize = () => setPanelWidth(clampAiPanelWidth(preferredWidthRef.current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const resizer = e.currentTarget
    setResizing(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMove = (ev: PointerEvent) => {
      const w = clampAiPanelWidth(aiPanelWidthAtPointer(ev.clientX))
      preferredWidthRef.current = w
      setPanelWidth(w)
    }

    let done = false
    const cleanup = () => {
      if (done) return
      done = true
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      resizer.removeEventListener('lostpointercapture', cleanup)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      setResizing(false)
      saveAiPanelWidth(PANEL_WIDTH_KEY, preferredWidthRef.current)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
    resizer.addEventListener('lostpointercapture', cleanup)
    resizer.setPointerCapture(e.pointerId)
  }

  useEffect(() => {
    async function loadSettings() {
      if (window.vuaErpApi?.getAiSettings) {
        try {
          aiSettingsRef.current = await window.vuaErpApi.getAiSettings()
        } catch {}
      }
    }
    void loadSettings()
    return window.vuaErpApi?.onAiSettingsChanged?.(() => {
      void loadSettings()
    })
  }, [])

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
    }
  }, [chat])

  const patchLastAssistant = (
    patch: Partial<ChatEntry> | ((last: ChatEntry) => Partial<ChatEntry>),
  ) => {
    setChat((prev) => {
      const next = [...prev]
      const last = next[next.length - 1]
      if (!last || last.role !== 'assistant') return prev
      next[next.length - 1] = { ...last, ...(typeof patch === 'function' ? patch(last) : patch) }
      return next
    })
  }

  useEffect(() => {
    const proxyDeps: ErpAiDeps = {
      getScreenContext: () => depsRef.current.getScreenContext(),
      navigateBackend: (target) => depsRef.current.navigateBackend(target),
      reloadWebview: () => depsRef.current.reloadWebview(),
      syncOffline: () => depsRef.current.syncOffline(),
      callSystemRpc: (req) => depsRef.current.callSystemRpc(req),
    }
    const erpSkill = createErpSkill(proxyDeps)
    const transport = createErpTransport(() => aiSettingsRef.current)

    loopRef.current = new AgentLoop({
      skill: erpSkill,
      transport,
      events: {
        onText: (text: string) => {
          patchLastAssistant({ text })
        },
        onToolStart: (call) => {
          patchLastAssistant((last) => ({
            tools: [
              ...(last.tools || []),
              { name: call.name, summary: `Đang thực hiện ${call.name}...`, running: true },
            ],
          }))
        },
        onToolExecuted: (event) => {
          patchLastAssistant((last) => ({
            tools: (last.tools || []).map((tl) =>
              tl.name === event.call.name && tl.running
                ? {
                    ...tl,
                    summary: event.execution.summary || event.call.name,
                    running: false,
                    isError: event.execution.isError,
                    output:
                      typeof event.execution.output === 'string'
                        ? event.execution.output
                        : undefined,
                  }
                : tl,
            ),
          }))
        },
        onTurnEnd: () => {
          patchLastAssistant({ streaming: false })
          setChat((prev) => [...prev, { role: 'assistant', text: '', streaming: true }])
        },
        onUsage: (usage) => {
          runUsageRef.current = addTokenUsage(runUsageRef.current, usage)
          setSessionUsage((prev) => addTokenUsage(prev, usage))
          patchLastAssistant({ usage: runUsageRef.current })
        },
        onDone: ({ text, cancelled }) => {
          patchLastAssistant((last) => ({
            streaming: false,
            text:
              text ||
              (last.tools?.length
                ? last.text
                : cancelled
                  ? 'Đã dừng xử lý.'
                  : 'Đã hoàn tất tác vụ.'),
            tools: last.tools?.filter((tl) => !tl.running),
          }))
          setBusy(false)
        },
        onError: (error: string) => {
          patchLastAssistant({
            streaming: false,
            error: error || 'Lỗi xử lý yêu cầu.',
          })
          setBusy(false)
        },
      },
    })

    return () => {
      loopRef.current?.cancel()
    }
  }, [])

  const handleSend = async (userPrompt?: string) => {
    const textToSend = (userPrompt ?? input).trim()
    if (!textToSend || busy || !loopRef.current) return

    setInput('')
    setBusy(true)
    lastInstructionRef.current = textToSend
    runUsageRef.current = undefined

    const sentSkills = [...attachedSkills]
    const sentAtts = [...attachments]
    if (sentSkills.length > 0) setAttachedSkills([])
    if (sentAtts.length > 0) setAttachments([])

    const images: AgentImage[] = []
    for (const att of sentAtts.filter((a) => ATTACHMENT_IMAGE_EXTS.has(a.ext))) {
      const prevUrl = attachmentPreviews[att.path]
      if (prevUrl) {
        const comma = prevUrl.indexOf(',')
        if (comma !== -1) {
          images.push({
            mime: prevUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png',
            base64: prevUrl.slice(comma + 1),
          })
        }
      }
    }

    setChat((prev) => [
      ...prev,
      {
        role: 'user',
        text: textToSend,
        scope: { label: 'Ngữ cảnh VuaHeThong Pro (VuaHeThong Enterprise)' },
        skills: sentSkills.length > 0 ? sentSkills : undefined,
        attachments: sentAtts.length > 0 ? sentAtts : undefined,
      },
      { role: 'assistant', text: '', streaming: true },
    ])

    try {
      const enrichedPrompt = await withSkillBodies(textToSend, sentSkills)
      loopRef.current.run(enrichedPrompt, images.length > 0 ? images : undefined)
    } catch (err: any) {
      patchLastAssistant({
        streaming: false,
        error: err?.message || 'Có lỗi xảy ra khi gọi AI.',
      })
      setBusy(false)
    }
  }

  const handleStop = () => {
    loopRef.current?.cancel()
    setBusy(false)
  }

  const handleClear = () => {
    loopRef.current?.cancel()
    setBusy(false)
    setChat([])
  }

  const copyMessage = (text: string, idx: number) => {
    void navigator.clipboard.writeText(text)
    setCopiedIdx(idx)
    window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1200)
  }

  if (!isOpen) return null

  return (
    <aside
      className={`copilot${resizing ? ' ai-panel-resizing' : ''}`}
      style={{ width: panelWidth }}
    >
      <div
        className="ai-panel-resizer"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Đổi độ rộng bảng AI"
      />
      <header className="ai-panel-header">
        <span className="ai-panel-title">
          <VuaAiMark size={22} />
          Genspark
        </span>
        <div className="ai-panel-header-actions">
          <AiPanelSideButton
            lang={lang as Lang}
            onMove={(side) =>
              window.vuaErpApi?.setAiPanelPrefs
                ? window.vuaErpApi.setAiPanelPrefs({ side })
                : Promise.resolve({ side, font: 'medium', fontSize: 14 } as any)
            }
          />
          {chat.length > 0 && (
            <button
              type="button"
              className="ai-header-btn"
              onClick={handleClear}
              data-tip="Cuộc trò chuyện mới"
              aria-label="Cuộc trò chuyện mới"
            >
              <IconNewChat size={16} />
            </button>
          )}
          <button
            type="button"
            className="ai-header-btn ai-panel-collapse"
            onClick={onClose}
            data-tip="Thu gọn bảng điều khiển"
            aria-label="Thu gọn bảng điều khiển"
          >
            <IconSidebarCollapse size={15} />
          </button>
        </div>
      </header>

      <div className="ai-chat" ref={logRef}>
        {chat.length === 0 ? (
          <div className="ai-chat-empty">
            <div className="ai-chat-empty-title">Trợ lý Genspark AI · Enterprise</div>
            <div className="ai-chat-empty-body">
              Hỏi dữ liệu đang mở trên hệ thống hoặc yêu cầu AI điều hướng và đồng bộ hệ thống.
            </div>
            <div className="ai-starter-list">
              {STARTER_PROMPTS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="ai-starter"
                  disabled={busy}
                  onClick={() => {
                    setInput(p.prompt)
                    inputRef.current?.focus()
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          chat.map((msg, i) => {
            if (msg.role === 'user') {
              return (
                <div key={i} className="ai-msg ai-msg-user">
                  {msg.scope && <AiScopeQuote scope={msg.scope} />}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="ai-attachments" style={{ marginBottom: 6 }}>
                      {msg.attachments.map((a) => (
                        <span key={a.path} className="ai-attachment-card" data-tip={a.path}>
                          <span className="ai-attachment-card-icon">
                            <AttachmentCardIcon ext={a.ext} />
                          </span>
                          <span className="ai-attachment-card-meta">
                            <span className="ai-attachment-card-name">
                              {truncateCardName(a.name)}
                            </span>
                            <span className="ai-attachment-card-size">
                              {formatAttachmentSize(a.sizeBytes)}
                            </span>
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                  {msg.skills && msg.skills.length > 0 && (
                    <AiSkillChips lang={lang as Lang} names={msg.skills} />
                  )}
                  <span dir="auto">{msg.text}</span>
                </div>
              )
            }
            const hasTools = (msg.tools?.length ?? 0) > 0
            if (!msg.text && !msg.streaming && !hasTools && !msg.error) return null
            const isLast = i === chat.length - 1
            const showToolbar = !msg.streaming && !busy && !!msg.text && !msg.error

            return (
              <div
                key={i}
                className={`ai-msg ai-msg-assistant${msg.error ? ' ai-msg-error' : ''}${msg.streaming ? ' ai-msg-streaming' : ''}`}
              >
                {hasTools && <ToolChipList tools={msg.tools!} />}
                {!msg.text && msg.streaming ? (
                  <span className="ai-typing-row">
                    <AiTypingIndicator
                      label={hasTools ? 'VuaAI đang thực thi công cụ' : 'VuaAI đang suy nghĩ'}
                    />
                  </span>
                ) : (
                  msg.text && (
                    <div dir="auto">
                      <Markdown text={msg.text} />
                    </div>
                  )
                )}
                {msg.usage && (
                  <div className="ai-message-usage">
                    <AiUsageChip usage={msg.usage} lang={lang as Lang} />
                  </div>
                )}
                {msg.error && (
                  <div className="ai-msg-undelivered">⚠️ {msg.error}</div>
                )}
                {showToolbar && (
                  <div className="ai-msg-toolbar">
                    <button
                      type="button"
                      className="ai-msg-tool-btn"
                      onClick={() => copyMessage(msg.text, i)}
                      aria-label="Sao chép câu trả lời"
                      data-tip="Sao chép câu trả lời"
                    >
                      {copiedIdx === i ? '✓' : '⧉'}
                    </button>
                    {isLast && !busy && lastInstructionRef.current && (
                      <button
                        type="button"
                        className="ai-msg-tool-btn"
                        onClick={() => void handleSend(lastInstructionRef.current)}
                        aria-label="Tạo lại câu trả lời"
                        data-tip="Tạo lại câu trả lời"
                      >
                        ↻
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      <div className="ai-composer">
        {attachNotice && <div className="ai-msg-undelivered">{attachNotice}</div>}
        <AiComposer
          header={
            (attachments.length > 0 || attachedSkills.length > 0) && (
              <>
                <AiSkillChips lang={lang as Lang} names={attachedSkills} onRemove={toggleSkill} />
                {attachments.length > 0 && (
                  <div className="ai-attachments">
                    {attachments.map((a) =>
                      ATTACHMENT_IMAGE_EXTS.has(a.ext) ? (
                        <span key={a.path} className="ai-attachment-thumb" data-tip={a.path}>
                          {attachmentPreviews[a.path] ? (
                            <img src={attachmentPreviews[a.path]} alt={a.name} />
                          ) : (
                            <span className="ai-attachment-thumb-pending" aria-hidden>
                              <img src={fileImageIcon} alt="" />
                            </span>
                          )}
                          <button
                            type="button"
                            className="ai-attachment-thumb-remove"
                            onClick={() => removeAttachment(a.path)}
                            aria-label="Xoá tệp đính kèm"
                          >
                            ×
                          </button>
                        </span>
                      ) : (
                        <span key={a.path} className="ai-attachment-card" data-tip={a.path}>
                          <span className="ai-attachment-card-icon">
                            <AttachmentCardIcon ext={a.ext} />
                          </span>
                          <span className="ai-attachment-card-meta">
                            <span className="ai-attachment-card-name">
                              {truncateCardName(a.name)}
                            </span>
                            <span className="ai-attachment-card-size">
                              {formatAttachmentSize(a.sizeBytes)}
                            </span>
                          </span>
                          <button
                            type="button"
                            className="ai-attachment-thumb-remove"
                            onClick={() => removeAttachment(a.path)}
                            aria-label="Xoá tệp đính kèm"
                          >
                            ×
                          </button>
                        </span>
                      ),
                    )}
                  </div>
                )}
              </>
            )
          }
          value={input}
          busy={busy}
          placeholder="Hỏi VuaAI hoặc ra lệnh làm việc với VuaHeThong Enterprise..."
          hintIdle="Enter để gửi"
          hintBusy="Esc để dừng"
          hintIdleTitle="Enter để gửi · Shift+Enter để xuống dòng"
          sendLabel="Gửi"
          stopLabel="Dừng"
          iconOnly
          sendIconEnabled={<img src={sendEnterOn} alt="" aria-hidden />}
          sendIconDisabled={<img src={sendEnterOff} alt="" aria-hidden />}
          stopIcon={<img src={sendStop} alt="" aria-hidden />}
          textareaRef={inputRef}
          onChange={setInput}
          onSend={() => void handleSend()}
          onStop={handleStop}
          onPasteFiles={(files) => {
            const paths = Array.from(files)
              .map((f: any) => f.path)
              .filter(Boolean)
            if (paths.length > 0 && window.vuaErpApi?.addAttachmentPaths) {
              void window.vuaErpApi.addAttachmentPaths(paths).then((res) => {
                if (res?.accepted?.length) mergeAttachments(res)
              })
            }
          }}
          footerStart={
            <>
              <AiModelPicker bridge={MODEL_BRIDGE} lang={lang as Lang} />
              {sessionUsage && <AiUsageChip usage={sessionUsage} session lang={lang as Lang} />}
              <AiSkillsMenu
                lang={lang as Lang}
                listSkills={listSkillsForMenu}
                selected={attachedSkills}
                onToggle={toggleSkill}
                onAddFile={() => void pickAttachments()}
                onManage={() => void window.vuaErpApi?.openSkillsSettings?.()}
              />
            </>
          }
        />
      </div>
    </aside>
  )
}
