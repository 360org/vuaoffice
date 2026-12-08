import React, { useEffect, useRef, useState } from 'react'
import type {
  CalDavConfig,
  CardDavConfig,
  CustomMailCategory,
  EmailAccount,
  FocusProfile,
  MailAppSettings,
  MailAutoCorrectRule,
  MailFolder,
  MailRule,
  MailSignature,
  OrgDirectoryConfig,
} from '../../../../shared/types'
import {
  IconSettings,
  IconUsers,
  IconEdit,
  IconX,
  IconLock,
  IconMicrosoft,
  IconGoogle,
  IconGlobe,
  IconApple,
  IconServer,
  IconBell,
  IconTag,
  IconType,
  IconMailOpen,
  IconSliders,
  IconJunk,
  IconCalendar,
  IconContact,
  IconShield,
  IconPlus,
  IconTrash,
} from '../common/MailIcons'
import { AccountConfigForm } from './AccountConfigForm'
import { OAuthWaitingModal } from './OAuthWaitingModal'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
  accounts: EmailAccount[]
  activeAccountId: string
  onAccountsUpdated: () => void
  initialSection?: SettingsSection
  folders?: MailFolder[]
  onSettingsUpdated?: (settings: MailAppSettings) => void
  onSignaturesUpdated?: (signatures: MailSignature[]) => void
  onOpenExchangeMigration?: () => void
}

export type SettingsSection =
  | 'grid'
  | 'general'
  | 'accounts'
  | 'notifications'
  | 'categories'
  | 'fonts'
  | 'reading'
  | 'composing'
  | 'signatures'
  | 'rules'
  | 'junk'
  | 'calendar'
  | 'contacts'
  | 'privacy'

type AddAccountStep = 'input_email' | 'choose_provider' | 'manual_imap'

const DEFAULT_SETTINGS: MailAppSettings = {
  focusedInboxEnabled: true,
  notificationsEnabled: true,
  notificationSound: true,
  autoMarkReadSeconds: 3,
  undoSendSeconds: 10,
  aiAutoSummarize: true,
  aiSmartReplyEnabled: true,
  attachReminderEnabled: true,
  blockExternalImages: true,
  trustedExternalImageSenders: [],
  signatureDefaults: {},
  spamFilterLevel: 'standard',
  defaultComposeFont: 'Segoe UI',
  defaultFontSize: '14px',
}

const SIGNATURE_PRESETS: Array<{ label: string; html: string }> = [
  {
    label: 'Doanh nghiệp 360 CORP',
    html: `<table cellpadding="0" cellspacing="0" style="font-family:'Segoe UI',Arial,sans-serif;font-size:13px;color:#0f172a;border-collapse:collapse;"><tr><td style="padding-right:12px;border-right:3px solid #0077cd;vertical-align:top;"><div style="font-weight:700;font-size:14px;color:#0077cd;">Họ và Tên</div><div style="font-size:12px;color:#475569;margin-top:2px;">Chức danh | 360 CORP</div></td><td style="padding-left:12px;vertical-align:top;font-size:12px;color:#334155;line-height:1.5;"><div>Email: <a href="mailto:name@360.org.vn" style="color:#0077cd;text-decoration:none;">name@360.org.vn</a></div><div>Điện thoại: (+84) 0900 000 000</div><div>Website: <a href="https://360.org.vn" style="color:#0077cd;text-decoration:none;">https://360.org.vn</a></div></td></tr></table>`,
  },
  {
    label: 'Chuyên nghiệp tối giản',
    html: `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:13px;color:#0f172a;line-height:1.5;"><div>Trân trọng,</div><div style="font-weight:700;margin-top:4px;">Họ và Tên</div><div style="font-size:12px;color:#64748b;">GenOffice Mail — Văn phòng thông minh thời đại AI</div></div>`,
  },
  {
    label: 'Ngắn gọn (Trả lời nhanh)',
    html: `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:12.5px;color:#334155;">Trân trọng,<br/><strong>Họ và Tên</strong></div>`,
  },
]

const RULE_FIELD_LABELS: Record<MailRule['conditionField'], string> = {
  from: 'Người gửi (From)',
  to: 'Người nhận (To)',
  subject: 'Tiêu đề (Subject)',
  body: 'Nội dung (Body)',
  has_attachment: 'Có tệp đính kèm',
}

const RULE_ACTION_LABELS: Record<MailRule['actionType'], string> = {
  move_folder: 'Chuyển vào thư mục',
  mark_read: 'Đánh dấu đã đọc',
  flag: 'Gắn cờ / Sao',
  category: 'Gắn nhãn màu (Category)',
  archive: 'Lưu trữ (Archive)',
  delete: 'Chuyển vào Thùng rác',
  junk: 'Chuyển vào Thư rác',
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  accounts,
  activeAccountId,
  onAccountsUpdated,
  initialSection,
  folders = [],
  onSettingsUpdated,
  onSignaturesUpdated,
  onOpenExchangeMigration,
}) => {
  const [currentSection, setCurrentSection] = useState<SettingsSection>(initialSection || 'grid')
  const [isAddingAccount, setIsAddingAccount] = useState(false)
  const [addStep, setAddStep] = useState<AddAccountStep>('input_email')
  const [editingAccount, setEditingAccount] = useState<EmailAccount | null>(null)

  const [accEmail, setAccEmail] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [authStatus, setAuthStatus] = useState<string | null>(null)
  const [oauthProvider, setOauthProvider] = useState<string>('')
  const [oauthEmailHint, setOauthEmailHint] = useState<string>('')
  const [inlineToast, setInlineToast] = useState<string | null>(null)

  // Persisted MailAppSettings
  const [settings, setSettings] = useState<MailAppSettings>(DEFAULT_SETTINGS)

  // Signatures state (persisted via IPC)
  const [signatures, setSignatures] = useState<MailSignature[]>([])
  const [selectedSigId, setSelectedSigId] = useState<string>('')
  const [sigNameDraft, setSigNameDraft] = useState('')
  const [sigAccountDraft, setSigAccountDraft] = useState<string>('')
  const [sigAssignAccountId, setSigAssignAccountId] = useState<string>(activeAccountId || '')
  const [showSigLinkBar, setShowSigLinkBar] = useState(false)

  // Batch 2.4 drafts: D6 Custom Categories, C5 AutoCorrect, C3 Send-As, E3 CalDAV, F3 CardDAV/OrgDir, H3 Focus Profiles
  const [newCatLabel, setNewCatLabel] = useState('')
  const [newCatColorKey, setNewCatColorKey] = useState<
    'blue' | 'green' | 'red' | 'orange' | 'purple' | 'teal'
  >('blue')
  const [acFromDraft, setAcFromDraft] = useState('')
  const [acToDraft, setAcToDraft] = useState('')
  const [aliasAccountId, setAliasAccountId] = useState<string>(activeAccountId || accounts[0]?.id || '')
  const [aliasEmailDraft, setAliasEmailDraft] = useState('')
  const [calDavName, setCalDavName] = useState('')
  const [calDavUrl, setCalDavUrl] = useState('')
  const [calDavUser, setCalDavUser] = useState('')
  const [calDavPass, setCalDavPass] = useState('')
  const [cardDavName, setCardDavName] = useState('')
  const [cardDavUrl, setCardDavUrl] = useState('')
  const [cardDavUser, setCardDavUser] = useState('')
  const [cardDavPass, setCardDavPass] = useState('')
  const [focusNameDraft, setFocusNameDraft] = useState('')
  const [focusAccountIdsDraft, setFocusAccountIdsDraft] = useState<string[]>([])
  const [sigLinkUrl, setSigLinkUrl] = useState('https://')
  const sigEditorRef = useRef<HTMLDivElement>(null)
  const sigImgInputRef = useRef<HTMLInputElement>(null)

  // Blocked senders state (persisted via IPC)
  const [blockedSenders, setBlockedSenders] = useState<string[]>([])
  const [newBlockedInput, setNewBlockedInput] = useState('')
  const [newTrustedImageInput, setNewTrustedImageInput] = useState('')

  // Mail Rules state (persisted via IPC)
  const [rules, setRules] = useState<MailRule[]>([])
  const [isCreatingRule, setIsCreatingRule] = useState(false)
  const [ruleNameDraft, setRuleNameDraft] = useState('')
  const [ruleFieldDraft, setRuleFieldDraft] = useState<MailRule['conditionField']>('from')
  const [ruleValueDraft, setRuleValueDraft] = useState('')
  const [ruleActionDraft, setRuleActionDraft] = useState<MailRule['actionType']>('flag')
  const [ruleActionValueDraft, setRuleActionValueDraft] = useState('')

  // Categories state
  const [categories, setCategories] = useState([
    { id: 'cat_red', name: 'Khẩn cấp / Quan trọng', color: '#e11d48' },
    { id: 'cat_blue', name: 'Dự án Genspark', color: '#0077cd' },
    { id: 'cat_green', name: 'Tài chính & Hợp đồng', color: '#10b981' },
    { id: 'cat_yellow', name: 'Khách hàng 360 CORP', color: '#f59e0b' },
    { id: 'cat_purple', name: 'Hội thảo & Sự kiện', color: '#8b5cf6' },
  ])

  const flashToast = (msg: string) => {
    setInlineToast(msg)
    window.setTimeout(() => {
      setInlineToast((prev) => (prev === msg ? null : prev))
    }, 2600)
  }

  useEffect(() => {
    if (!isOpen) return
    setCurrentSection(initialSection || 'grid')
    setSigAssignAccountId(activeAccountId || accounts[0]?.id || '')

    const loadAll = async () => {
      if (!window.vuaMail) return
      try {
        const [loadedSettings, loadedSigs, loadedBlocked, loadedRules] = await Promise.all([
          window.vuaMail.getMailSettings?.() ?? Promise.resolve(DEFAULT_SETTINGS),
          window.vuaMail.getSignatures?.() ?? Promise.resolve([]),
          window.vuaMail.getBlockedSenders?.() ?? Promise.resolve([]),
          window.vuaMail.getMailRules?.() ?? Promise.resolve([]),
        ])
        if (loadedSettings) {
          setSettings({ ...DEFAULT_SETTINGS, ...loadedSettings })
        }
        const sigList = Array.isArray(loadedSigs) ? loadedSigs : []
        setSignatures(sigList)
        if (sigList.length > 0) {
          setSelectedSigId((prev) =>
            prev && sigList.some((s) => s.id === prev) ? prev : sigList[0].id,
          )
        }
        setBlockedSenders(Array.isArray(loadedBlocked) ? loadedBlocked : [])
        setRules(Array.isArray(loadedRules) ? loadedRules : [])
      } catch (err) {
        console.warn('[SettingsModal] Không tải được cài đặt từ IPC:', err)
      }
    }
    void loadAll()
  }, [isOpen, initialSection, activeAccountId, accounts])

  const activeSig = signatures.find((s) => s.id === selectedSigId) || signatures[0] || null

  useEffect(() => {
    if (!isOpen || currentSection !== 'signatures') return
    if (activeSig) {
      setSigNameDraft(activeSig.name)
      setSigAccountDraft(activeSig.accountId || '')
      if (sigEditorRef.current && sigEditorRef.current.innerHTML !== activeSig.html) {
        sigEditorRef.current.innerHTML = activeSig.html
      }
    } else {
      setSigNameDraft('')
      setSigAccountDraft('')
      if (sigEditorRef.current) sigEditorRef.current.innerHTML = ''
    }
  }, [activeSig?.id, currentSection, isOpen])

  const persistSettings = async (patch: Partial<MailAppSettings>) => {
    const optimistic = { ...settings, ...patch }
    setSettings(optimistic)
    try {
      if (window.vuaMail?.updateMailSettings) {
        const saved = await window.vuaMail.updateMailSettings(patch)
        if (saved) {
          setSettings(saved)
          onSettingsUpdated?.(saved)
          return
        }
      }
      onSettingsUpdated?.(optimistic)
    } catch (err) {
      console.warn('[SettingsModal] Lưu cài đặt thất bại:', err)
    }
  }

  if (!isOpen) return null

  const handleStartOAuthLogin = async (
    selectedService: 'google' | 'microsoft' | '360' | 'icloud' | 'yahoo' | 'exchange' | 'auto',
    emailHintInput?: string,
  ) => {
    setIsSaving(true)
    const emailToUse = emailHintInput || accEmail
    setOauthProvider(selectedService)
    setOauthEmailHint(emailToUse)
    setAuthStatus(`Đang chờ hoàn tất đăng nhập ${selectedService.toUpperCase()} trên trình duyệt...`)

    try {
      if (window.vuaMail) {
        const result = await window.vuaMail.startOAuthFlow(selectedService, emailToUse)
        if (result && result.success) {
          setAuthStatus('Xác thực và kết nối tài khoản thành công!')
          onAccountsUpdated()
          setTimeout(() => {
            setIsAddingAccount(false)
            setAddStep('input_email')
            setIsSaving(false)
            setAuthStatus(null)
            setOauthProvider('')
          }, 600)
        } else {
          setAuthStatus(result?.error || 'Xác thực không thành công')
          setIsSaving(false)
          setOauthProvider('')
        }
      }
    } catch (err: any) {
      setAuthStatus(`Lỗi xác thực: ${err.message || 'Không thể đăng nhập'}`)
      setIsSaving(false)
      setOauthProvider('')
    }
  }

  const handleCancelOAuth = async () => {
    if (window.vuaMail) {
      await window.vuaMail.cancelOAuthFlow()
    }
    setIsSaving(false)
    setAuthStatus(null)
    setOauthProvider('')
  }

  const handleEmailContinue = () => {
    const raw = accEmail.trim().toLowerCase()
    if (!raw) return

    if (raw.endsWith('@gmail.com') || raw.endsWith('@googlemail.com')) {
      handleStartOAuthLogin('google', raw)
    } else if (
      raw.endsWith('@outlook.com') ||
      raw.endsWith('@hotmail.com') ||
      raw.endsWith('@live.com') ||
      raw.endsWith('@microsoft.com') ||
      raw.endsWith('@office365.com')
    ) {
      handleStartOAuthLogin('microsoft', raw)
    } else if (raw.endsWith('@icloud.com') || raw.endsWith('@me.com') || raw.endsWith('@mac.com')) {
      handleStartOAuthLogin('icloud', raw)
    } else if (raw.endsWith('@yahoo.com') || raw.endsWith('@ymail.com')) {
      handleStartOAuthLogin('yahoo', raw)
    } else if (
      raw.endsWith('@360.org.vn') ||
      raw.endsWith('@vuahethong.com') ||
      raw.endsWith('@vuaai.net')
    ) {
      handleStartOAuthLogin('360', raw)
    } else {
      setAddStep('choose_provider')
    }
  }

  const handleRemoveAccount = async (id: string) => {
    if (!window.vuaMail) return
    if (confirm('Sếp có chắc chắn muốn ngắt kết nối tài khoản email này?')) {
      await window.vuaMail.removeAccount(id)
      onAccountsUpdated()
    }
  }

  const handleSetPrimary = async (id: string) => {
    if (!window.vuaMail) return
    await window.vuaMail.setPrimaryAccount(id)
    onAccountsUpdated()
  }

  const handleCreateSignature = async () => {
    const newSig: MailSignature = {
      id: `sig_${Date.now()}`,
      name: `Chữ ký mới ${signatures.length + 1}`,
      accountId: sigAssignAccountId || undefined,
      html: SIGNATURE_PRESETS[0].html,
      updatedAtIso: new Date().toISOString(),
    }
    const saved = (await window.vuaMail?.upsertSignature?.(newSig)) || newSig
    const next = [...signatures, saved]
    setSignatures(next)
    setSelectedSigId(saved.id)
    onSignaturesUpdated?.(next)
    flashToast('Đã tạo chữ ký mới.')
  }

  const handleSaveSignature = async () => {
    if (!activeSig) return
    const html = sigEditorRef.current?.innerHTML || activeSig.html
    const updated: MailSignature = {
      ...activeSig,
      name: sigNameDraft.trim() || 'Chữ ký không tên',
      accountId: sigAccountDraft || undefined,
      html,
      updatedAtIso: new Date().toISOString(),
    }
    const saved = (await window.vuaMail?.upsertSignature?.(updated)) || updated
    const next = signatures.map((s) => (s.id === saved.id ? saved : s))
    setSignatures(next)
    onSignaturesUpdated?.(next)
    flashToast('Đã lưu chữ ký thành công!')
  }

  const handleDeleteSignature = async (id: string) => {
    await window.vuaMail?.deleteSignature?.(id)
    const next = signatures.filter((s) => s.id !== id)
    setSignatures(next)
    setSelectedSigId(next[0]?.id || '')
    onSignaturesUpdated?.(next)
    flashToast('Đã xóa chữ ký.')
  }

  const handleSignatureLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string' && sigEditorRef.current) {
        sigEditorRef.current.focus()
        document.execCommand(
          'insertHTML',
          false,
          `<img src="${reader.result}" alt="logo" style="max-height:48px;width:auto;vertical-align:middle;margin:4px 0;" />`,
        )
      }
    }
    reader.readAsDataURL(file)
  }

  const handleUpdateAccountSigDefault = (
    accountId: string,
    field: 'newMailSignatureId' | 'replyForwardSignatureId',
    sigId: string,
  ) => {
    const current = settings.signatureDefaults || {}
    const accCfg = current[accountId] || {}
    void persistSettings({
      signatureDefaults: {
        ...current,
        [accountId]: {
          ...accCfg,
          [field]: sigId,
        },
      },
    })
    flashToast('Đã cập nhật chữ ký mặc định theo tài khoản.')
  }

  const handleSaveNewRule = async () => {
    if (!ruleNameDraft.trim()) return
    const newRule: MailRule = {
      id: `rule_${Date.now()}`,
      accountId: activeAccountId || undefined,
      name: ruleNameDraft.trim(),
      enabled: true,
      conditionField: ruleFieldDraft,
      conditionValue: ruleFieldDraft === 'has_attachment' ? 'true' : ruleValueDraft.trim(),
      actionType: ruleActionDraft,
      actionValue: ruleActionValueDraft.trim() || undefined,
    }
    const saved = (await window.vuaMail?.upsertMailRule?.(newRule)) || newRule
    setRules((prev) => [...prev, saved])
    setRuleNameDraft('')
    setRuleValueDraft('')
    setRuleActionValueDraft('')
    setIsCreatingRule(false)
    flashToast('Đã thêm quy tắc lọc thư mới.')
  }

  const handleToggleRule = async (rule: MailRule, enabled: boolean) => {
    const updated = { ...rule, enabled }
    setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)))
    await window.vuaMail?.upsertMailRule?.(updated)
  }

  const handleDeleteRule = async (id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id))
    await window.vuaMail?.deleteMailRule?.(id)
    flashToast('Đã xóa quy tắc lọc thư.')
  }

  const handleRunRulesNow = async () => {
    if (!window.vuaMail?.runMailRules) return
    const res = await window.vuaMail.runMailRules(activeAccountId || undefined)
    flashToast(`Đã áp dụng quy tắc lọc cho ${res?.matchedCount ?? 0} email.`)
  }

  const handleAddBlocked = async () => {
    const email = newBlockedInput.trim().toLowerCase()
    if (!email) return
    const updated = await window.vuaMail?.addBlockedSender?.(email)
    setBlockedSenders(Array.isArray(updated) ? updated : Array.from(new Set([...blockedSenders, email])))
    setNewBlockedInput('')
    flashToast(`Đã chặn người gửi ${email}.`)
  }

  const handleRemoveBlocked = async (email: string) => {
    const updated = await window.vuaMail?.removeBlockedSender?.(email)
    setBlockedSenders(Array.isArray(updated) ? updated : blockedSenders.filter((e) => e !== email))
  }

  const handleAddTrustedSender = () => {
    const val = newTrustedImageInput.trim().toLowerCase()
    if (!val) return
    const next = Array.from(new Set([...(settings.trustedExternalImageSenders || []), val]))
    void persistSettings({ trustedExternalImageSenders: next })
    setNewTrustedImageInput('')
  }

  const handleRemoveTrustedSender = (val: string) => {
    const next = (settings.trustedExternalImageSenders || []).filter((s) => s !== val)
    void persistSettings({ trustedExternalImageSenders: next })
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        style={{
          width: '820px',
          height: '620px',
          backgroundColor: 'var(--surface, #ffffff)',
          borderRadius: '12px',
          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--border, #e3e6ea)',
        }}
      >
        {/* Top Header Bar */}
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid var(--border, #e3e6ea)',
            backgroundColor: 'var(--surface-subtle, #f6f7f9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            userSelect: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {currentSection !== 'grid' && (
              <button
                type="button"
                onClick={() => setCurrentSection('grid')}
                style={{
                  border: '1px solid var(--border, #e3e6ea)',
                  backgroundColor: 'var(--surface, #ffffff)',
                  borderRadius: '5px',
                  padding: '4px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--mail-primary-blue, #0077cd)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>‹</span>
                <span>Tất cả cài đặt</span>
              </button>
            )}

            <div
              style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary, #232425)' }}
            >
              {currentSection === 'grid' && 'Cài đặt GenOffice Mail (Outlook Preferences)'}
              {currentSection === 'general' && 'Cài đặt Chung (General)'}
              {currentSection === 'accounts' && 'Tài khoản Mail (Accounts)'}
              {currentSection === 'notifications' && 'Thông báo & Âm thanh (Notifications)'}
              {currentSection === 'categories' && 'Danh mục & Nhãn màu (Categories)'}
              {currentSection === 'fonts' && 'Phông chữ & Định dạng (Fonts)'}
              {currentSection === 'reading' && 'Đọc thư & Chế độ xem (Reading)'}
              {currentSection === 'composing' && 'Soạn thư & Gửi đi (Composing)'}
              {currentSection === 'signatures' && 'Chữ ký điện tử (Signatures)'}
              {currentSection === 'rules' && 'Quy tắc lọc thư (Rules)'}
              {currentSection === 'junk' && 'Thư rác & Bảo vệ (Junk Email)'}
              {currentSection === 'calendar' && 'Lịch & Cuộc hẹn (Calendar)'}
              {currentSection === 'contacts' && 'Danh bạ & Gợi ý (Contacts)'}
              {currentSection === 'privacy' && 'Quyền riêng tư & AI (Privacy)'}
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted, #878e96)',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
          {/* ===================== VIEW 1: OUTLOOK PREFERENCES GRID ===================== */}
          {currentSection === 'grid' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '26px' }}>
              {/* Group 1: Personal Settings */}
              <div>
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--text-muted, #878e96)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                    marginBottom: '12px',
                  }}
                >
                  Cài đặt Cá nhân (Personal Settings)
                </div>
                <div
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}
                >
                  <button
                    type="button"
                    onClick={() => setCurrentSection('general')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#0078d4' }}>
                      <IconSettings size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Chung</span>
                    <span style={tileSubStyle}>General</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('accounts')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#0077cd' }}>
                      <IconUsers size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Tài khoản</span>
                    <span style={tileSubStyle}>Accounts ({accounts.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('notifications')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#e11d48' }}>
                      <IconBell size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Thông báo</span>
                    <span style={tileSubStyle}>Notifications</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('categories')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#f59e0b' }}>
                      <IconTag size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Danh mục</span>
                    <span style={tileSubStyle}>Categories</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('fonts')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#8b5cf6' }}>
                      <IconType size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Phông chữ</span>
                    <span style={tileSubStyle}>Fonts</span>
                  </button>
                </div>
              </div>

              {/* Group 2: Email Settings */}
              <div>
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--text-muted, #878e96)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                    marginBottom: '12px',
                  }}
                >
                  Hộp thư & Thao tác Email (Email)
                </div>
                <div
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}
                >
                  <button
                    type="button"
                    onClick={() => setCurrentSection('reading')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#10b981' }}>
                      <IconMailOpen size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Đọc thư</span>
                    <span style={tileSubStyle}>Reading</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('composing')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#0284c7' }}>
                      <IconEdit size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Soạn thảo</span>
                    <span style={tileSubStyle}>Composing</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('signatures')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#059669' }}>
                      <IconEdit size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Chữ ký</span>
                    <span style={tileSubStyle}>Signatures</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('rules')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#4f46e5' }}>
                      <IconSliders size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Quy tắc</span>
                    <span style={tileSubStyle}>Rules</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('junk')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#dc2626' }}>
                      <IconJunk size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Thư rác</span>
                    <span style={tileSubStyle}>Junk Email</span>
                  </button>
                </div>
              </div>

              {/* Group 3: Other / System Settings */}
              <div>
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--text-muted, #878e96)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                    marginBottom: '12px',
                  }}
                >
                  Khác & Hệ thống (Other)
                </div>
                <div
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px' }}
                >
                  <button
                    type="button"
                    onClick={() => setCurrentSection('calendar')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#2563eb' }}>
                      <IconCalendar size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Lịch họp</span>
                    <span style={tileSubStyle}>Calendar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('contacts')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#0d9488' }}>
                      <IconContact size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Danh bạ</span>
                    <span style={tileSubStyle}>People</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentSection('privacy')}
                    className="pref-tile"
                    style={tileStyle}
                  >
                    <div style={{ ...iconWrapperStyle, backgroundColor: '#475569' }}>
                      <IconShield size={22} color="#fff" />
                    </div>
                    <span style={tileLabelStyle}>Bảo mật & AI</span>
                    <span style={tileSubStyle}>Privacy & AI</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 2: ACCOUNTS SETTINGS ===================== */}
          {currentSection === 'accounts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'var(--text-primary, #232425)',
                    }}
                  >
                    Danh sách tài khoản ({accounts.length})
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #878e96)' }}>
                    Hỗ trợ tài khoản Microsoft 365, Google Workspace, 360 CORP SSO và Custom
                    IMAP/SMTP.
                  </div>
                </div>

                {!isAddingAccount && !editingAccount && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {onOpenExchangeMigration && (
                      <button
                        type="button"
                        onClick={onOpenExchangeMigration}
                        style={{
                          backgroundColor: 'var(--surface)',
                          color: 'var(--accent)',
                          border: '1px solid var(--accent)',
                          borderRadius: '5px',
                          padding: '7px 12px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <IconServer size={14} />
                        <span>Chuyển Exchange → IMAP</span>
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditingAccount(null)
                        setIsAddingAccount(true)
                        setAddStep('input_email')
                      }}
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--mail-on-accent)',
                        border: 'none',
                        borderRadius: '5px',
                        padding: '7px 14px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <IconPlus size={14} />
                      <span>Thêm tài khoản</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Add Account Flow */}
              {isAddingAccount && (
                <div
                  style={{
                    backgroundColor: 'var(--surface-subtle, #f6f7f9)',
                    border: '1px solid var(--border, #e3e6ea)',
                    borderRadius: '8px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: 'var(--mail-primary-blue, #0077cd)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <IconLock size={14} color="var(--mail-primary-blue, #0077cd)" />
                      <span>Xác thực tài khoản Microsoft Outlook / Google / IMAP</span>
                    </div>

                    {addStep !== 'input_email' && (
                      <button
                        type="button"
                        onClick={() => setAddStep('input_email')}
                        style={{
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: 600,
                          border: '1px solid var(--border)',
                          borderRadius: '3px',
                          backgroundColor: 'var(--surface)',
                          cursor: 'pointer',
                        }}
                      >
                        ← Quay lại
                      </button>
                    )}
                  </div>

                  {addStep === 'input_email' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          padding: '12px',
                          backgroundColor: 'var(--surface)',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <label
                          style={{
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                          }}
                        >
                          Nhập địa chỉ Email của bạn:
                        </label>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="email"
                            placeholder="chau.le@outlook.com, name@gmail.com, ceo@360.org.vn..."
                            value={accEmail}
                            onChange={(e) => setAccEmail(e.target.value)}
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: '4px',
                              border: '1px solid var(--border)',
                              fontSize: '12px',
                              outline: 'none',
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && accEmail.trim()) {
                                handleEmailContinue()
                              }
                            }}
                          />
                          <button
                            type="button"
                            disabled={!accEmail.trim() || isSaving}
                            onClick={handleEmailContinue}
                            style={{
                              backgroundColor: 'var(--outlook-blue, #0078d4)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '7px 16px',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: accEmail.trim() ? 'pointer' : 'not-allowed',
                            }}
                          >
                            {isSaving ? 'Đang mở...' : 'Tiếp tục →'}
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: '10px',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleStartOAuthLogin('microsoft')}
                          disabled={isSaving}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '12px',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface)',
                            cursor: 'pointer',
                          }}
                        >
                          <IconMicrosoft size={24} />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            Microsoft Outlook
                          </span>
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            Office 365 / Exchange
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartOAuthLogin('google')}
                          disabled={isSaving}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '12px',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface)',
                            cursor: 'pointer',
                          }}
                        >
                          <IconGoogle size={24} />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            Google Workspace
                          </span>
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            Gmail / Workspace
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartOAuthLogin('360')}
                          disabled={isSaving}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '12px',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface)',
                            cursor: 'pointer',
                          }}
                        >
                          <IconGlobe size={24} color="var(--mail-primary-blue, #0077cd)" />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>360 CORP SSO</span>
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            360.org.vn Server
                          </span>
                        </button>
                      </div>

                      {authStatus && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--mail-primary-blue-soft, #e5f3fc)',
                            color: 'var(--mail-primary-blue, #0077cd)',
                            fontSize: '12px',
                            fontWeight: 500,
                          }}
                        >
                          <span>⏳ {authStatus}</span>
                          {isSaving && (
                            <button
                              type="button"
                              onClick={handleCancelOAuth}
                              style={{
                                border: '1px solid var(--mail-primary-blue)',
                                background: 'var(--surface)',
                                color: 'var(--mail-primary-blue)',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Hủy
                            </button>
                          )}
                        </div>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSaving) handleCancelOAuth()
                            setIsAddingAccount(false)
                          }}
                          style={{
                            backgroundColor: 'transparent',
                            border: '1px solid var(--border)',
                            padding: '5px 12px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          Đóng
                        </button>
                      </div>
                    </div>
                  )}

                  {addStep === 'choose_provider' && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, 1fr)',
                        gap: '10px',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartOAuthLogin('microsoft', accEmail)}
                        style={providerCardStyle}
                      >
                        <IconMicrosoft size={24} />
                        <span style={{ fontSize: '11px', fontWeight: 600 }}>Microsoft 365</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartOAuthLogin('google', accEmail)}
                        style={providerCardStyle}
                      >
                        <IconGoogle size={24} />
                        <span style={{ fontSize: '11px', fontWeight: 600 }}>Google</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartOAuthLogin('icloud', accEmail)}
                        style={providerCardStyle}
                      >
                        <IconApple size={24} color="var(--text-primary)" />
                        <span style={{ fontSize: '11px', fontWeight: 600 }}>iCloud</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddStep('manual_imap')}
                        style={providerCardStyle}
                      >
                        <IconServer size={24} color="#10b981" />
                        <span style={{ fontSize: '11px', fontWeight: 600 }}>IMAP / POP</span>
                      </button>
                    </div>
                  )}

                  {addStep === 'manual_imap' && (
                    <AccountConfigForm
                      mode="add"
                      initialEmail={accEmail}
                      onCancel={() => setAddStep('choose_provider')}
                      onSaved={() => {
                        setIsAddingAccount(false)
                        setAddStep('input_email')
                        setAccEmail('')
                        onAccountsUpdated()
                      }}
                    />
                  )}
                </div>
              )}

              {/* Edit Account Panel */}
              {editingAccount && (
                <div
                  style={{
                    backgroundColor: 'var(--surface-subtle, #f6f7f9)',
                    border: '1px solid var(--mail-primary-blue, #0077cd)',
                    borderRadius: '8px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--mail-primary-blue, #0077cd)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <IconServer size={14} color="var(--mail-primary-blue, #0077cd)" />
                    <span>Chỉnh sửa cấu hình: {editingAccount.email}</span>
                  </div>
                  <AccountConfigForm
                    key={editingAccount.id}
                    mode="edit"
                    initialAccount={editingAccount}
                    onCancel={() => setEditingAccount(null)}
                    onSaved={() => {
                      setEditingAccount(null)
                      onAccountsUpdated()
                    }}
                  />
                </div>
              )}

              {/* Accounts list */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {accounts.map((acc) => {
                  const isPrimary = Boolean(acc.isDefault)
                  const isCurrentViewing = acc.id === activeAccountId
                  const initial = (acc.name || acc.email).charAt(0).toUpperCase()
                  const protoLabel = (acc.incomingProtocol || 'imap').toUpperCase()
                  const serverInfo = acc.imapHost
                    ? `${protoLabel}: ${acc.imapHost}:${acc.imapPort || (acc.incomingProtocol === 'pop3' ? 995 : 993)}${acc.smtpHost ? ` • SMTP: ${acc.smtpHost}:${acc.smtpPort || 587}` : ''}`
                    : acc.provider.toUpperCase()

                  return (
                    <div
                      key={acc.id}
                      style={{
                        border: isCurrentViewing
                          ? '1px solid var(--outlook-blue, #0078d4)'
                          : '1px solid var(--border, #e3e6ea)',
                        borderRadius: '6px',
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: 'var(--surface, #ffffff)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '50%',
                            backgroundColor: 'var(--outlook-blue, #0078d4)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: '13px',
                          }}
                        >
                          {initial}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                fontWeight: 600,
                                fontSize: '13px',
                                color: 'var(--text-primary)',
                              }}
                            >
                              {acc.name}
                            </span>
                            {isPrimary && (
                              <span
                                style={{
                                  fontSize: '9px',
                                  fontWeight: 600,
                                  backgroundColor: 'var(--mail-primary-blue-soft, #e5f3fc)',
                                  color: 'var(--mail-primary-blue, #0077cd)',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                }}
                              >
                                Mặc định
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {acc.email} • {serverInfo}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingAccount(false)
                            setEditingAccount(acc)
                          }}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '3px',
                            border: '1px solid var(--mail-primary-blue, #0077cd)',
                            backgroundColor: 'var(--surface)',
                            color: 'var(--mail-primary-blue, #0077cd)',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Sửa cấu hình
                        </button>
                        {!isPrimary && (
                          <button
                            onClick={() => handleSetPrimary(acc.id)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '3px',
                              border: '1px solid var(--border)',
                              backgroundColor: 'var(--surface)',
                              fontSize: '11px',
                              cursor: 'pointer',
                            }}
                          >
                            Đặt mặc định
                          </button>
                        )}
                        <button
                          onClick={() => handleRemoveAccount(acc.id)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '3px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface)',
                            color: '#ef4444',
                            fontSize: '11px',
                            cursor: 'pointer',
                          }}
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ===================== VIEW 3: GENERAL SETTINGS ===================== */}
          {currentSection === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Hộp thư Đến có tiêu điểm (Focused Inbox)</div>
                <label style={checkboxRowStyle}>
                  <input
                    type="checkbox"
                    checked={settings.focusedInboxEnabled}
                    onChange={(e) => void persistSettings({ focusedInboxEnabled: e.target.checked })}
                  />
                  <span>
                    Tự động phân loại email quan trọng vào tab Ưu tiên (Focused) và email khác vào
                    Khác (Other)
                  </span>
                </label>
              </div>

              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Khởi động & Đồng bộ</div>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    fontSize: '12.5px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Thư mục mở khi khởi động:</span>
                    <select style={selectStyle} defaultValue="f_inbox">
                      <option value="f_inbox">Hộp thư Đến (Inbox)</option>
                      <option value="f_starred">Có gắn dấu sao</option>
                      <option value="all">Tất cả thư</option>
                    </select>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Tần suất đồng bộ thư ngầm:</span>
                    <select style={selectStyle} defaultValue="1">
                      <option value="1">Mỗi 1 phút (Real-time)</option>
                      <option value="5">Mỗi 5 phút</option>
                      <option value="15">Mỗi 15 phút</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* H3: Hồ sơ Tập trung (Focus Profiles) */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Hồ sơ Tập trung (Focus Profiles)</div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  Chuyển nhanh giữa các nhóm tài khoản (VD: Công việc, Cá nhân) để tập trung và lọc thông báo.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <span style={{ fontSize: '12.5px' }}>Hồ sơ đang bật:</span>
                  <select
                    style={selectStyle}
                    value={settings.activeFocusProfileId || ''}
                    onChange={(e) =>
                      void persistSettings({ activeFocusProfileId: e.target.value || null })
                    }
                  >
                    <option value="">Tất cả tài khoản (Mặc định)</option>
                    {(settings.focusProfiles || []).map((fp) => (
                      <option key={fp.id} value={fp.id}>
                        {fp.name} ({fp.accountIds.length} tài khoản)
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                  {(settings.focusProfiles || []).map((fp) => (
                    <div
                      key={fp.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        fontSize: '12px',
                      }}
                    >
                      <span>
                        <strong>{fp.name}</strong> · {fp.accountIds.length} tài khoản
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = (settings.focusProfiles || []).filter((x) => x.id !== fp.id)
                          void persistSettings({
                            focusProfiles: next,
                            activeFocusProfileId:
                              settings.activeFocusProfileId === fp.id
                                ? null
                                : settings.activeFocusProfileId,
                          })
                        }}
                        style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên hồ sơ (VD: Công việc)"
                    value={focusNameDraft}
                    onChange={(e) => setFocusNameDraft(e.target.value)}
                    style={{ flex: 1, minWidth: '150px' }}
                  />
                  <button
                    type="button"
                    className="mail-privacy-btn is-primary"
                    onClick={() => {
                      const name = focusNameDraft.trim()
                      if (!name) return
                      const chosen =
                        focusAccountIdsDraft.length > 0
                          ? focusAccountIdsDraft
                          : accounts.slice(0, 1).map((a) => a.id)
                      const nextProfile: FocusProfile = {
                        id: `fp_${Date.now()}`,
                        name,
                        accountIds: chosen,
                        muteNotifications: true,
                      }
                      void persistSettings({
                        focusProfiles: [...(settings.focusProfiles || []), nextProfile],
                      })
                      setFocusNameDraft('')
                      setFocusAccountIdsDraft([])
                    }}
                  >
                    + Tạo hồ sơ
                  </button>
                </div>
                {accounts.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px', fontSize: '11.5px' }}>
                    {accounts.map((a) => {
                      const checked = focusAccountIdsDraft.includes(a.id)
                      return (
                        <label key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setFocusAccountIdsDraft((prev) =>
                                e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id),
                              )
                            }
                          />
                          <span>{a.email}</span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== VIEW 4: NOTIFICATIONS ===================== */}
          {currentSection === 'notifications' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Thông báo tin nhắn mới</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <label style={checkboxRowStyle}>
                    <input
                      type="checkbox"
                      checked={settings.notificationsEnabled}
                      onChange={(e) =>
                        void persistSettings({ notificationsEnabled: e.target.checked })
                      }
                    />
                    <span>Hiển thị thông báo hệ thống (macOS/Windows Notification) khi có thư mới</span>
                  </label>
                  <label style={checkboxRowStyle}>
                    <input
                      type="checkbox"
                      checked={settings.notificationSound}
                      onChange={(e) =>
                        void persistSettings({ notificationSound: e.target.checked })
                      }
                    />
                    <span>Phát âm thanh khi có email mới gửi đến (Chime sound)</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 5: CATEGORIES ===================== */}
          {currentSection === 'categories' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                Tạo và quản lý các nhãn màu (Category Tags) để tổ chức hộp thư hiệu quả theo chuẩn
                Outlook.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      backgroundColor: 'var(--surface-subtle, #f6f7f9)',
                      border: '1px solid var(--border, #e3e6ea)',
                      borderRadius: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '14px',
                          height: '14px',
                          borderRadius: '3px',
                          backgroundColor: cat.color,
                        }}
                      />
                      <span style={{ fontSize: '13px', fontWeight: 600 }}>{cat.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCategories(categories.filter((c) => c.id !== cat.id))}
                      style={{
                        border: 'none',
                        background: 'none',
                        color: 'var(--danger, #d13438)',
                        cursor: 'pointer',
                      }}
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                ))}
              </div>

              {/* D6: Nhãn màu tuỳ chỉnh lưu bền vững (Custom Categories CRUD) */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Nhãn màu tuỳ chỉnh của bạn (Custom Categories)</div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '10px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên nhãn mới (VD: Dự án VIP, Hoá đơn)"
                    value={newCatLabel}
                    onChange={(e) => setNewCatLabel(e.target.value)}
                    style={{ flex: 1, minWidth: '160px' }}
                  />
                  <select
                    style={selectStyle}
                    value={newCatColorKey}
                    onChange={(e) =>
                      setNewCatColorKey(
                        e.target.value as 'blue' | 'green' | 'red' | 'orange' | 'purple' | 'teal',
                      )
                    }
                  >
                    <option value="blue">Xanh dương</option>
                    <option value="green">Xanh lá</option>
                    <option value="red">Đỏ</option>
                    <option value="orange">Cam</option>
                    <option value="purple">Tím</option>
                    <option value="teal">Ngọc lam</option>
                  </select>
                  <button
                    type="button"
                    className="mail-privacy-btn is-primary"
                    onClick={() => {
                      const label = newCatLabel.trim()
                      if (!label) return
                      const item: CustomMailCategory = {
                        id: `custom_${Date.now()}`,
                        label,
                        colorVar: `var(--mail-cat-${newCatColorKey})`,
                        softBgVar: `var(--mail-cat-${newCatColorKey}-soft)`,
                      }
                      void persistSettings({
                        customCategories: [...(settings.customCategories || []), item],
                      })
                      setNewCatLabel('')
                    }}
                  >
                    + Thêm nhãn
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {(settings.customCategories || []).map((cc) => (
                    <div
                      key={cc.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 10px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        fontSize: '12.5px',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: cc.softBgVar,
                          color: cc.colorVar,
                          fontWeight: 600,
                        }}
                      >
                        {cc.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void persistSettings({
                            customCategories: (settings.customCategories || []).filter((x) => x.id !== cc.id),
                          })
                        }
                        style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 6: FONTS ===================== */}
          {currentSection === 'fonts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Phông chữ Soạn thư mặc định</div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '14px',
                    marginTop: '10px',
                  }}
                >
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 600 }}>
                      Phông chữ (Font Family):
                    </label>
                    <select
                      value={settings.defaultComposeFont}
                      onChange={(e) => void persistSettings({ defaultComposeFont: e.target.value })}
                      style={{ ...selectStyle, width: '100%', marginTop: '4px' }}
                    >
                      <option value="Segoe UI">Segoe UI (Chuẩn Microsoft Office)</option>
                      <option value="Calibri">Calibri</option>
                      <option value="Aptos">Aptos</option>
                      <option value="Inter">Inter</option>
                      <option value="Roboto">Roboto</option>
                      <option value="Arial">Arial</option>
                      <option value="Times New Roman">Times New Roman</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 600 }}>
                      Kích thước chữ (Font Size):
                    </label>
                    <select
                      value={settings.defaultFontSize}
                      onChange={(e) => void persistSettings({ defaultFontSize: e.target.value })}
                      style={{ ...selectStyle, width: '100%', marginTop: '4px' }}
                    >
                      <option value="12px">12 px (Nhỏ)</option>
                      <option value="13px">13 px (Gọn)</option>
                      <option value="14px">14 px (Tiêu chuẩn)</option>
                      <option value="16px">16 px (Lớn)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 7: READING ===================== */}
          {currentSection === 'reading' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Đánh dấu là đã đọc (Mark as Read)</div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: '8px',
                  }}
                >
                  <span style={{ fontSize: '12.5px' }}>Tự động đánh dấu đã đọc sau khi xem:</span>
                  <select
                    value={settings.autoMarkReadSeconds}
                    onChange={(e) =>
                      void persistSettings({ autoMarkReadSeconds: Number(e.target.value) })
                    }
                    style={selectStyle}
                  >
                    <option value={0}>Ngay lập tức</option>
                    <option value={3}>Sau 3 giây</option>
                    <option value={5}>Sau 5 giây</option>
                    <option value={-1}>Chỉ khi đánh dấu thủ công</option>
                  </select>
                </div>
              </div>

              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Bố cục khung đọc (Reading Pane)</div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: '8px',
                  }}
                >
                  <span style={{ fontSize: '12.5px' }}>Vị trí hiển thị nội dung thư:</span>
                  <select style={selectStyle} defaultValue="right">
                    <option value="right">Bên phải (Outlook 3-Column View)</option>
                    <option value="bottom">Bên dưới (Bottom Split View)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 8: COMPOSING ===================== */}
          {currentSection === 'composing' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Hoàn tác gửi thư (Undo Send)</div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: '8px',
                  }}
                >
                  <span style={{ fontSize: '12.5px' }}>
                    Thời gian cho phép hủy gửi thư sau khi bấm Send:
                  </span>
                  <select
                    value={settings.undoSendSeconds}
                    onChange={(e) =>
                      void persistSettings({ undoSendSeconds: Number(e.target.value) })
                    }
                    style={selectStyle}
                  >
                    <option value={5}>5 giây</option>
                    <option value={10}>10 giây (Khuyên dùng)</option>
                    <option value={15}>15 giây</option>
                    <option value={30}>30 giây</option>
                    <option value={0}>Không kích hoạt (Gửi ngay)</option>
                  </select>
                </div>
              </div>

              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Trợ lý soạn thư thông minh</div>
                <label style={checkboxRowStyle}>
                  <input
                    type="checkbox"
                    checked={settings.attachReminderEnabled}
                    onChange={(e) =>
                      void persistSettings({ attachReminderEnabled: e.target.checked })
                    }
                  />
                  <span>Nhắc quên đính kèm tệp khi nội dung có nhắc "đính kèm / attached"</span>
                </label>
              </div>

              {/* C3: Địa chỉ Bí danh gửi thư (Send-As Aliases) */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Địa chỉ Bí danh gửi thay (Send-As Aliases)</div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  <select
                    style={selectStyle}
                    value={aliasAccountId || accounts[0]?.id || ''}
                    onChange={(e) => setAliasAccountId(e.target.value)}
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.email}
                      </option>
                    ))}
                  </select>
                  <input
                    type="email"
                    className="mail-inline-input"
                    placeholder="support@congty.vn"
                    value={aliasEmailDraft}
                    onChange={(e) => setAliasEmailDraft(e.target.value)}
                    style={{ flex: 1, minWidth: '160px' }}
                  />
                  <button
                    type="button"
                    className="mail-privacy-btn is-primary"
                    onClick={() => {
                      const targetId = aliasAccountId || accounts[0]?.id
                      const alias = aliasEmailDraft.trim().toLowerCase()
                      if (!targetId || !alias.includes('@')) return
                      const map = { ...(settings.sendAsAliases || {}) }
                      const list = Array.from(new Set([...(map[targetId] || []), alias]))
                      map[targetId] = list
                      void persistSettings({ sendAsAliases: map })
                      setAliasEmailDraft('')
                    }}
                  >
                    + Thêm bí danh
                  </button>
                </div>
                {(() => {
                  const targetId = aliasAccountId || accounts[0]?.id || ''
                  const list = (settings.sendAsAliases || {})[targetId] || []
                  return list.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Chưa có bí danh cho tài khoản này.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {list.map((al) => (
                        <span
                          key={al}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface-subtle)',
                            fontSize: '12px',
                          }}
                        >
                          <span>{al}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const map = { ...(settings.sendAsAliases || {}) }
                              map[targetId] = (map[targetId] || []).filter((x) => x !== al)
                              void persistSettings({ sendAsAliases: map })
                            }}
                            style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )
                })()}
              </div>

              {/* C5: Bảng gõ tắt AutoCorrect */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Tự động sửa từ viết tắt (AutoCorrect)</div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Viết tắt (VD: k/g)"
                    value={acFromDraft}
                    onChange={(e) => setAcFromDraft(e.target.value)}
                    style={{ width: '120px' }}
                  />
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Thay thành (VD: Kính gửi)"
                    value={acToDraft}
                    onChange={(e) => setAcToDraft(e.target.value)}
                    style={{ flex: 1, minWidth: '160px' }}
                  />
                  <button
                    type="button"
                    className="mail-privacy-btn is-primary"
                    onClick={() => {
                      const trigger = acFromDraft.trim()
                      const replacement = acToDraft.trim()
                      if (!trigger || !replacement) return
                      const rule: MailAutoCorrectRule = { trigger, replacement }
                      void persistSettings({
                        autoCorrectRules: [
                          ...(settings.autoCorrectRules || []).filter((r) => r.trigger !== trigger),
                          rule,
                        ],
                      })
                      setAcFromDraft('')
                      setAcToDraft('')
                    }}
                  >
                    + Thêm
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {(settings.autoCorrectRules || []).map((r) => (
                    <div
                      key={r.trigger}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '5px 9px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        fontSize: '12px',
                      }}
                    >
                      <span>
                        <code>{r.trigger}</code> → <strong>{r.replacement}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void persistSettings({
                            autoCorrectRules: (settings.autoCorrectRules || []).filter(
                              (x) => x.trigger !== r.trigger,
                            ),
                          })
                        }
                        style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 9: SIGNATURES ===================== */}
          {currentSection === 'signatures' && (
            <div className="sig-manager-layout">
              <div className="sig-manager-sidebar">
                <div className="sig-manager-sidebar-head">
                  <span>CHỮ KÝ ({signatures.length})</span>
                  <button
                    type="button"
                    className="sig-add-btn"
                    onClick={() => void handleCreateSignature()}
                  >
                    <IconPlus size={12} /> Mới
                  </button>
                </div>
                <div className="sig-list-items">
                  {signatures.map((sig) => (
                    <div
                      key={sig.id}
                      className={`sig-list-item ${activeSig?.id === sig.id ? 'active' : ''}`}
                      onClick={() => setSelectedSigId(sig.id)}
                    >
                      <span className="sig-list-item-name">{sig.name}</span>
                      <button
                        type="button"
                        className="sig-delete-btn"
                        title="Xóa chữ ký"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDeleteSignature(sig.id)
                        }}
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  ))}
                  {signatures.length === 0 && (
                    <div className="sig-empty-note">Chưa có chữ ký nào. Bấm "+ Mới" để tạo.</div>
                  )}
                </div>

                {/* Per-Account Default Signature Assignment */}
                {accounts.length > 0 && (
                  <div className="sig-defaults-box">
                    <div className="sig-defaults-title">Chữ ký mặc định theo tài khoản</div>
                    <select
                      className="sig-select"
                      value={sigAssignAccountId || accounts[0]?.id || ''}
                      onChange={(e) => setSigAssignAccountId(e.target.value)}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.email}
                        </option>
                      ))}
                    </select>
                    {(() => {
                      const targetAccId = sigAssignAccountId || accounts[0]?.id || ''
                      const assign = settings.signatureDefaults?.[targetAccId] || {}
                      return (
                        <>
                          <label className="sig-defaults-label">
                            <span>Thư mới (New Mail):</span>
                            <select
                              className="sig-select"
                              value={assign.newMailSignatureId ?? ''}
                              onChange={(e) =>
                                handleUpdateAccountSigDefault(
                                  targetAccId,
                                  'newMailSignatureId',
                                  e.target.value,
                                )
                              }
                            >
                              <option value="">Không dùng chữ ký</option>
                              {signatures.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="sig-defaults-label">
                            <span>Trả lời / Chuyển tiếp:</span>
                            <select
                              className="sig-select"
                              value={assign.replyForwardSignatureId ?? ''}
                              onChange={(e) =>
                                handleUpdateAccountSigDefault(
                                  targetAccId,
                                  'replyForwardSignatureId',
                                  e.target.value,
                                )
                              }
                            >
                              <option value="">Không dùng chữ ký</option>
                              {signatures.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )
                    })()}
                  </div>
                )}
              </div>

              <div className="sig-manager-editor-col">
                {activeSig ? (
                  <>
                    <div className="sig-meta-row">
                      <input
                        type="text"
                        className="sig-name-input"
                        value={sigNameDraft}
                        onChange={(e) => setSigNameDraft(e.target.value)}
                        placeholder="Tên chữ ký (VD: Chữ ký 360 CORP)"
                      />
                      <select
                        className="sig-select"
                        value={sigAccountDraft}
                        onChange={(e) => setSigAccountDraft(e.target.value)}
                        title="Phạm vi tài khoản"
                      >
                        <option value="">Dùng cho mọi tài khoản</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            Riêng: {a.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Mini Rich HTML Signature Toolbar */}
                    <div className="sig-rich-toolbar">
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="In đậm"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          document.execCommand('bold')
                        }}
                      >
                        <strong>B</strong>
                      </button>
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="In nghiêng"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          document.execCommand('italic')
                        }}
                      >
                        <em>I</em>
                      </button>
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="Gạch chân"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          document.execCommand('underline')
                        }}
                      >
                        <u>U</u>
                      </button>
                      <input
                        type="color"
                        className="sig-color-picker"
                        defaultValue="#0077cd"
                        title="Màu chữ"
                        onChange={(e) => document.execCommand('foreColor', false, e.target.value)}
                      />
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="Chèn đường kẻ ngang"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          document.execCommand('insertHorizontalRule')
                        }}
                      >
                        —
                      </button>
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="Chèn liên kết"
                        onClick={() => setShowSigLinkBar((v) => !v)}
                      >
                        🔗 Link
                      </button>
                      <button
                        type="button"
                        className="sig-tb-btn"
                        title="Tải ảnh logo từ máy"
                        onClick={() => sigImgInputRef.current?.click()}
                      >
                        🖼 Logo
                      </button>
                      <input
                        ref={sigImgInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleSignatureLogoUpload}
                      />
                      <select
                        className="sig-preset-select"
                        defaultValue=""
                        onChange={(e) => {
                          const idx = Number(e.target.value)
                          if (!Number.isNaN(idx) && SIGNATURE_PRESETS[idx] && sigEditorRef.current) {
                            sigEditorRef.current.innerHTML = SIGNATURE_PRESETS[idx].html
                          }
                          e.target.value = ''
                        }}
                      >
                        <option value="" disabled>
                          Áp dụng mẫu chuyên nghiệp...
                        </option>
                        {SIGNATURE_PRESETS.map((p, idx) => (
                          <option key={p.label} value={idx}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {showSigLinkBar && (
                      <div className="sig-link-inline-bar">
                        <input
                          type="url"
                          value={sigLinkUrl}
                          onChange={(e) => setSigLinkUrl(e.target.value)}
                          placeholder="https://360.org.vn"
                          className="sig-name-input"
                        />
                        <button
                          type="button"
                          className="sig-add-btn"
                          onClick={() => {
                            const url = sigLinkUrl.trim()
                            if (url && sigEditorRef.current) {
                              sigEditorRef.current.focus()
                              document.execCommand('createLink', false, url)
                            }
                            setShowSigLinkBar(false)
                          }}
                        >
                          Chèn
                        </button>
                      </div>
                    )}

                    <div
                      ref={sigEditorRef}
                      className="sig-rich-editor"
                      contentEditable
                      suppressContentEditableWarning
                    />

                    <div className="sig-editor-footer">
                      <span className="sig-hint">
                        Hỗ trợ Rich HTML, bảng 2 cột, logo công ty và tự động thay thế sạch khi đổi tài khoản.
                      </span>
                      <button
                        type="button"
                        className="sig-save-btn"
                        onClick={() => void handleSaveSignature()}
                      >
                        Lưu chữ ký
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="sig-empty-note">Chọn hoặc tạo mới một chữ ký để bắt đầu thiết kế.</div>
                )}
              </div>
            </div>
          )}

          {/* ===================== VIEW 10: RULES ===================== */}
          {currentSection === 'rules' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Thiết lập quy tắc tự động xử lý thư khi đồng bộ hoặc chạy trực tiếp trên hộp thư hiện tại.
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="sig-tb-btn"
                    onClick={() => void handleRunRulesNow()}
                  >
                    Chạy ngay
                  </button>
                  <button
                    type="button"
                    className="sig-save-btn"
                    onClick={() => setIsCreatingRule((v) => !v)}
                  >
                    {isCreatingRule ? 'Đóng biểu mẫu' : '+ Tạo quy tắc mới'}
                  </button>
                </div>
              </div>

              {isCreatingRule && (
                <div style={sectionCardStyle}>
                  <div style={cardTitleStyle}>Tạo quy tắc lọc thư mới</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <input
                      type="text"
                      placeholder="Tên quy tắc (VD: Hóa đơn kế toán)"
                      value={ruleNameDraft}
                      onChange={(e) => setRuleNameDraft(e.target.value)}
                      className="sig-name-input"
                      style={{ gridColumn: '1 / -1' }}
                    />
                    <select
                      value={ruleFieldDraft}
                      onChange={(e) =>
                        setRuleFieldDraft(e.target.value as MailRule['conditionField'])
                      }
                      style={selectStyle}
                    >
                      {Object.entries(RULE_FIELD_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          Nếu: {label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder={
                        ruleFieldDraft === 'has_attachment'
                          ? 'Áp dụng cho mọi thư có tệp đính kèm'
                          : 'Chứa từ khóa (VD: @360.org.vn, hóa đơn)'
                      }
                      disabled={ruleFieldDraft === 'has_attachment'}
                      value={ruleValueDraft}
                      onChange={(e) => setRuleValueDraft(e.target.value)}
                      className="sig-name-input"
                    />
                    <select
                      value={ruleActionDraft}
                      onChange={(e) =>
                        setRuleActionDraft(e.target.value as MailRule['actionType'])
                      }
                      style={selectStyle}
                    >
                      {Object.entries(RULE_ACTION_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          Thì: {label}
                        </option>
                      ))}
                    </select>
                    {ruleActionDraft === 'move_folder' ? (
                      <select
                        value={ruleActionValueDraft}
                        onChange={(e) => setRuleActionValueDraft(e.target.value)}
                        style={selectStyle}
                      >
                        <option value="">Chọn thư mục đích...</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    ) : ruleActionDraft === 'category' ? (
                      <input
                        type="text"
                        placeholder="Tên nhãn (VD: Hóa đơn)"
                        value={ruleActionValueDraft}
                        onChange={(e) => setRuleActionValueDraft(e.target.value)}
                        className="sig-name-input"
                      />
                    ) : (
                      <div />
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button
                      type="button"
                      className="sig-save-btn"
                      onClick={() => void handleSaveNewRule()}
                    >
                      Lưu quy tắc
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {rules.length === 0 && (
                  <div className="sig-empty-note">
                    Chưa có quy tắc nào. Bấm "+ Tạo quy tắc mới" để tự động phân loại hộp thư.
                  </div>
                )}
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    style={{
                      padding: '12px 16px',
                      backgroundColor: 'var(--surface-subtle, #f6f7f9)',
                      border: '1px solid var(--border, #e3e6ea)',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <div
                        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}
                      >
                        {rule.name}
                      </div>
                      <div
                        style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}
                      >
                        Nếu <b>{RULE_FIELD_LABELS[rule.conditionField]}</b>
                        {rule.conditionField !== 'has_attachment' && (
                          <>
                            {' '}
                            chứa <b>"{rule.conditionValue}"</b>
                          </>
                        )}{' '}
                        ➔ <b>{RULE_ACTION_LABELS[rule.actionType]}</b>
                        {rule.actionValue ? ` (${rule.actionValue})` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => void handleToggleRule(rule, e.target.checked)}
                        />
                        <span>Bật</span>
                      </label>
                      <button
                        type="button"
                        className="sig-delete-btn"
                        title="Xóa quy tắc"
                        onClick={() => void handleDeleteRule(rule.id)}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===================== VIEW 11: JUNK EMAIL ===================== */}
          {currentSection === 'junk' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Cấp độ lọc thư rác (Spam Filtering Level)</div>
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}
                >
                  <label style={checkboxRowStyle}>
                    <input
                      type="radio"
                      name="spamLevel"
                      checked={settings.spamFilterLevel === 'standard'}
                      onChange={() => void persistSettings({ spamFilterLevel: 'standard' })}
                    />
                    <span>
                      Tiêu chuẩn: Tự động phát hiện và chuyển các email từ danh sách chặn hoặc spam
                      vào Thư rác.
                    </span>
                  </label>
                  <label style={checkboxRowStyle}>
                    <input
                      type="radio"
                      name="spamLevel"
                      checked={settings.spamFilterLevel === 'strict'}
                      onChange={() => void persistSettings({ spamFilterLevel: 'strict' })}
                    />
                    <span>
                      Nghiêm ngặt: Chặn mạnh các địa chỉ quảng cáo và chỉ ưu tiên người gửi tin cậy.
                    </span>
                  </label>
                </div>
              </div>

              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>
                  Danh sách Người gửi bị chặn (Blocked Senders — {blockedSenders.length})
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <input
                    type="email"
                    placeholder="Nhập email hoặc domain cần chặn (VD: spam@example.com)..."
                    value={newBlockedInput}
                    onChange={(e) => setNewBlockedInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAddBlocked()
                    }}
                    className="sig-name-input"
                  />
                  <button
                    type="button"
                    className="sig-save-btn"
                    onClick={() => void handleAddBlocked()}
                  >
                    Thêm
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    marginTop: '10px',
                  }}
                >
                  {blockedSenders.length === 0 && (
                    <div className="sig-empty-note">Chưa có địa chỉ nào bị chặn.</div>
                  )}
                  {blockedSenders.map((email) => (
                    <div
                      key={email}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '6px 10px',
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: '4px',
                        fontSize: '12px',
                      }}
                    >
                      <span>{email}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveBlocked(email)}
                        style={{
                          border: 'none',
                          background: 'none',
                          color: 'var(--danger)',
                          cursor: 'pointer',
                        }}
                      >
                        Gỡ chặn
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 12: CALENDAR ===================== */}
          {currentSection === 'calendar' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Cấu hình Tuần làm việc & Giờ họp</div>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    marginTop: '8px',
                    fontSize: '12.5px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Ngày đầu tuần:</span>
                    <select style={selectStyle} defaultValue="monday">
                      <option value="monday">Thứ Hai (Monday)</option>
                      <option value="sunday">Chủ Nhật (Sunday)</option>
                    </select>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Thời gian nhắc nhở cuộc hẹn mặc định:</span>
                    <select style={selectStyle} defaultValue="15">
                      <option value="15">Trước 15 phút</option>
                      <option value="30">Trước 30 phút</option>
                      <option value="60">Trước 1 giờ</option>
                    </select>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Múi giờ phụ hiển thị song song (Dual Timezone):</span>
                    <select
                      style={selectStyle}
                      value={settings.secondaryTimeZone || ''}
                      onChange={(e) =>
                        void persistSettings({ secondaryTimeZone: e.target.value || undefined })
                      }
                    >
                      <option value="">Tắt (Chỉ dùng múi giờ máy)</option>
                      <option value="UTC">UTC (GMT+0)</option>
                      <option value="Asia/Tokyo">Tokyo (GMT+9)</option>
                      <option value="Asia/Singapore">Singapore (GMT+8)</option>
                      <option value="Europe/London">London (Europe/London)</option>
                      <option value="America/New_York">New York (EST/EDT)</option>
                      <option value="America/Los_Angeles">Los Angeles (PST/PDT)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* E3: Máy chủ đồng bộ CalDAV 2 chiều */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Đồng bộ Lịch 2 chiều (CalDAV)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '8px' }}>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên lịch (VD: Nextcloud Work)"
                    value={calDavName}
                    onChange={(e) => setCalDavName(e.target.value)}
                  />
                  <input
                    type="url"
                    className="mail-inline-input"
                    placeholder="https://cloud.domain/remote.php/dav/calendars/..."
                    value={calDavUrl}
                    onChange={(e) => setCalDavUrl(e.target.value)}
                  />
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên đăng nhập"
                    value={calDavUser}
                    onChange={(e) => setCalDavUser(e.target.value)}
                  />
                  <input
                    type="password"
                    className="mail-inline-input"
                    placeholder="Mật khẩu ứng dụng"
                    value={calDavPass}
                    onChange={(e) => setCalDavPass(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="mail-privacy-btn is-primary"
                  onClick={() => {
                    if (!calDavUrl.trim()) return
                    const cfg: CalDavConfig = {
                      id: `caldav_${Date.now()}`,
                      name: calDavName.trim() || 'CalDAV Server',
                      url: calDavUrl.trim(),
                      username: calDavUser.trim(),
                      password: calDavPass,
                      enabled: true,
                    }
                    void persistSettings({ calDavConfigs: [...(settings.calDavConfigs || []), cfg] })
                    setCalDavName('')
                    setCalDavUrl('')
                    setCalDavUser('')
                    setCalDavPass('')
                  }}
                >
                  + Thêm nguồn CalDAV
                </button>
                {(settings.calDavConfigs || []).length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '8px' }}>
                    {(settings.calDavConfigs || []).map((c) => (
                      <div
                        key={c.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 9px',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          fontSize: '12px',
                        }}
                      >
                        <span>
                          <strong>{c.name}</strong> · {c.url}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void persistSettings({
                              calDavConfigs: (settings.calDavConfigs || []).filter((x) => x.id !== c.id),
                            })
                          }
                          style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== VIEW 13: CONTACTS ===================== */}
          {currentSection === 'contacts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Tự động hoàn thành địa chỉ (Auto-Complete)</div>
                <label style={checkboxRowStyle}>
                  <input type="checkbox" defaultChecked />
                  <span>Tự động gợi ý danh bạ từ các email đã từng liên hệ trong quá khứ</span>
                </label>
              </div>

              {/* F3: CardDAV 2 chiều */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Đồng bộ Danh bạ 2 chiều (CardDAV)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '8px' }}>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên danh bạ (VD: Công ty)"
                    value={cardDavName}
                    onChange={(e) => setCardDavName(e.target.value)}
                  />
                  <input
                    type="url"
                    className="mail-inline-input"
                    placeholder="https://cloud.domain/remote.php/dav/addressbooks/..."
                    value={cardDavUrl}
                    onChange={(e) => setCardDavUrl(e.target.value)}
                  />
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tên đăng nhập"
                    value={cardDavUser}
                    onChange={(e) => setCardDavUser(e.target.value)}
                  />
                  <input
                    type="password"
                    className="mail-inline-input"
                    placeholder="Mật khẩu ứng dụng"
                    value={cardDavPass}
                    onChange={(e) => setCardDavPass(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="mail-privacy-btn is-primary"
                  onClick={() => {
                    if (!cardDavUrl.trim()) return
                    const cfg: CardDavConfig = {
                      id: `carddav_${Date.now()}`,
                      name: cardDavName.trim() || 'CardDAV Server',
                      url: cardDavUrl.trim(),
                      username: cardDavUser.trim(),
                      password: cardDavPass,
                      enabled: true,
                    }
                    void persistSettings({ cardDavConfigs: [...(settings.cardDavConfigs || []), cfg] })
                    setCardDavName('')
                    setCardDavUrl('')
                    setCardDavUser('')
                    setCardDavPass('')
                  }}
                >
                  + Thêm nguồn CardDAV
                </button>
                {(settings.cardDavConfigs || []).length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '8px' }}>
                    {(settings.cardDavConfigs || []).map((c) => (
                      <div
                        key={c.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 9px',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          fontSize: '12px',
                        }}
                      >
                        <span>
                          <strong>{c.name}</strong> · {c.url}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void persistSettings({
                              cardDavConfigs: (settings.cardDavConfigs || []).filter((x) => x.id !== c.id),
                            })
                          }
                          style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* F3: Danh bạ Tổ chức Odoo / LDAP */}
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Danh bạ Tổ chức (Odoo VuaHeThong / LDAP)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
                  <select
                    style={selectStyle}
                    value={settings.orgDirectoryConfig?.type || 'odoo_vuahethong'}
                    onChange={(e) => {
                      const prev: OrgDirectoryConfig = settings.orgDirectoryConfig || {
                        type: 'odoo_vuahethong',
                        baseUrl: 'https://vuahethong.net',
                        enabled: true,
                      }
                      void persistSettings({
                        orgDirectoryConfig: {
                          ...prev,
                          type: e.target.value as OrgDirectoryConfig['type'],
                        },
                      })
                    }}
                  >
                    <option value="odoo_vuahethong">Odoo / VuaHeThong JSON-RPC</option>
                    <option value="ldap">LDAP / Active Directory</option>
                  </select>
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="https://vuahethong.net"
                    value={settings.orgDirectoryConfig?.baseUrl || ''}
                    onChange={(e) => {
                      const prev: OrgDirectoryConfig = settings.orgDirectoryConfig || {
                        type: 'odoo_vuahethong',
                        baseUrl: '',
                        enabled: true,
                      }
                      void persistSettings({
                        orgDirectoryConfig: { ...prev, baseUrl: e.target.value, enabled: true },
                      })
                    }}
                  />
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Database / Base DN"
                    value={settings.orgDirectoryConfig?.database || ''}
                    onChange={(e) => {
                      const prev: OrgDirectoryConfig = settings.orgDirectoryConfig || {
                        type: 'odoo_vuahethong',
                        baseUrl: '',
                        enabled: true,
                      }
                      void persistSettings({
                        orgDirectoryConfig: { ...prev, database: e.target.value },
                      })
                    }}
                  />
                  <input
                    type="text"
                    className="mail-inline-input"
                    placeholder="Tài khoản tra cứu"
                    value={settings.orgDirectoryConfig?.username || ''}
                    onChange={(e) => {
                      const prev: OrgDirectoryConfig = settings.orgDirectoryConfig || {
                        type: 'odoo_vuahethong',
                        baseUrl: '',
                        enabled: true,
                      }
                      void persistSettings({
                        orgDirectoryConfig: { ...prev, username: e.target.value },
                      })
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* ===================== VIEW 14: PRIVACY & AI ===================== */}
          {currentSection === 'privacy' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Bảo vệ quyền riêng tư hình ảnh bên ngoài</div>
                <label style={checkboxRowStyle}>
                  <input
                    type="checkbox"
                    checked={settings.blockExternalImages}
                    onChange={(e) =>
                      void persistSettings({ blockExternalImages: e.target.checked })
                    }
                  />
                  <span>
                    Mặc định chặn tải hình ảnh từ máy chủ bên ngoài (chống pixel theo dõi lượt mở
                    thư — chuẩn Outlook)
                  </span>
                </label>
                <div style={{ marginTop: '12px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
                    Người gửi tin cậy (tự động tải hình ảnh):
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Nhập email hoặc domain tin cậy (VD: newsletter@360.org.vn)"
                      value={newTrustedImageInput}
                      onChange={(e) => setNewTrustedImageInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddTrustedSender()
                      }}
                      className="sig-name-input"
                    />
                    <button
                      type="button"
                      className="sig-save-btn"
                      onClick={handleAddTrustedSender}
                    >
                      Tin cậy
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                    {(settings.trustedExternalImageSenders || []).map((sender) => (
                      <span key={sender} className="trusted-sender-chip">
                        {sender}
                        <button
                          type="button"
                          onClick={() => handleRemoveTrustedSender(sender)}
                          title="Gỡ tin cậy"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {(settings.trustedExternalImageSenders || []).length === 0 && (
                      <span className="sig-empty-note">Chưa có người gửi nào trong danh sách tin cậy.</span>
                    )}
                  </div>
                </div>
              </div>

              <div style={sectionCardStyle}>
                <div style={cardTitleStyle}>Genspark AI & Trí tuệ nhân tạo</div>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    marginTop: '8px',
                  }}
                >
                  <label style={checkboxRowStyle}>
                    <input
                      type="checkbox"
                      checked={settings.aiAutoSummarize}
                      onChange={(e) =>
                        void persistSettings({ aiAutoSummarize: e.target.checked })
                      }
                    />
                    <span>Bật tính năng AI Tóm tắt thư thông minh (Genspark AI Summary)</span>
                  </label>
                  <label style={checkboxRowStyle}>
                    <input
                      type="checkbox"
                      checked={settings.aiSmartReplyEnabled}
                      onChange={(e) =>
                        void persistSettings({ aiSmartReplyEnabled: e.target.checked })
                      }
                    />
                    <span>Bật đề xuất phản hồi thông minh (Smart Reply Chips)</span>
                  </label>
                </div>
              </div>

              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
                🔒 <b>Cam kết bảo mật dữ liệu 360 CORP:</b> Mọi dữ liệu email và chỉ thị xử lý AI
                được lưu trữ an toàn cục bộ trên máy và truyền tải qua giao thức mã hóa TLS 1.3 tới
                hệ thống máy chủ 360 AI Gateway.
              </div>
            </div>
          )}
        </div>
        {inlineToast && <div className="settings-inline-toast">{inlineToast}</div>}
      </div>
      <OAuthWaitingModal
        isOpen={isSaving && !!oauthProvider}
        provider={oauthProvider}
        emailHint={oauthEmailHint}
        statusMessage={authStatus}
        onCancel={() => void handleCancelOAuth()}
      />
    </div>
  )
}

// Inline Style Constants for macOS / Outlook Preferences
const tileStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px 8px',
  backgroundColor: 'var(--surface, #ffffff)',
  border: '1px solid var(--border, #e3e6ea)',
  borderRadius: '8px',
  cursor: 'pointer',
  transition: 'transform 0.1s ease, box-shadow 0.1s ease',
  textAlign: 'center',
}

const iconWrapperStyle: React.CSSProperties = {
  width: '44px',
  height: '44px',
  borderRadius: '10px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  marginBottom: '8px',
  boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
}

const tileLabelStyle: React.CSSProperties = {
  fontSize: '12.5px',
  fontWeight: 600,
  color: 'var(--text-primary, #232425)',
}

const tileSubStyle: React.CSSProperties = {
  fontSize: '10.5px',
  color: 'var(--text-muted, #878e96)',
  marginTop: '2px',
}

const sectionCardStyle: React.CSSProperties = {
  padding: '14px 16px',
  backgroundColor: 'var(--surface-subtle, #f6f7f9)',
  border: '1px solid var(--border, #e3e6ea)',
  borderRadius: '8px',
}

const cardTitleStyle: React.CSSProperties = {
  fontSize: '13px',
  fontWeight: 700,
  color: 'var(--text-primary, #232425)',
  marginBottom: '8px',
}

const checkboxRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontSize: '12.5px',
  cursor: 'pointer',
  color: 'var(--text-primary, #232425)',
}

const selectStyle: React.CSSProperties = {
  padding: '4px 8px',
  borderRadius: '4px',
  border: '1px solid var(--border, #e3e6ea)',
  fontSize: '12px',
  outline: 'none',
  backgroundColor: 'var(--surface, #ffffff)',
}

const providerCardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '6px',
  padding: '12px',
  borderRadius: '6px',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--surface)',
  cursor: 'pointer',
}
