import React, { useState } from 'react'
import type {
  EmailAccount,
  MailSecurityMode,
  TestAccountConnectionResult,
} from '../../../../shared/types'

interface AccountConfigFormProps {
  mode: 'add' | 'edit'
  initialAccount?: EmailAccount
  initialEmail?: string
  onCancel: () => void
  onSaved: (saved: EmailAccount) => void
}

function inferDefaultHosts(
  email: string,
  protocol: 'imap' | 'pop3',
): { inHost: string; smtpHost: string } {
  const domain = email.split('@')[1]?.trim().toLowerCase() || '360.org.vn'
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return {
      inHost: protocol === 'pop3' ? 'pop.gmail.com' : 'imap.gmail.com',
      smtpHost: 'smtp.gmail.com',
    }
  }
  if (
    domain === 'outlook.com' ||
    domain === 'hotmail.com' ||
    domain === 'live.com' ||
    domain === 'office365.com'
  ) {
    return {
      inHost: 'outlook.office365.com',
      smtpHost: 'smtp.office365.com',
    }
  }
  return {
    inHost: `${protocol === 'pop3' ? 'pop' : 'imap'}.${domain}`,
    smtpHost: `smtp.${domain}`,
  }
}

function inferInitialIncomingSecurity(
  account: EmailAccount | undefined,
  protocol: 'imap' | 'pop3',
  port: number,
): MailSecurityMode {
  if (account?.incomingSecurity) return account.incomingSecurity
  if (protocol === 'pop3') {
    if (port === 995) return 'ssl_tls'
    if (port === 110) return 'starttls'
    return 'ssl_tls'
  }
  if (port === 993) return 'ssl_tls'
  if (port === 143) return 'starttls'
  return 'ssl_tls'
}

function inferInitialSmtpSecurity(
  account: EmailAccount | undefined,
  port: number,
): MailSecurityMode {
  if (account?.smtpSecurity) return account.smtpSecurity
  if (port === 465) return 'ssl_tls'
  if (port === 25) return 'none'
  return 'starttls'
}

function defaultIncomingPort(protocol: 'imap' | 'pop3', security: MailSecurityMode): number {
  if (protocol === 'pop3') {
    return security === 'ssl_tls' ? 995 : 110
  }
  return security === 'ssl_tls' ? 993 : 143
}

function defaultSmtpPort(security: MailSecurityMode): number {
  if (security === 'ssl_tls') return 465
  if (security === 'none') return 25
  return 587
}

export const AccountConfigForm: React.FC<AccountConfigFormProps> = ({
  mode,
  initialAccount,
  initialEmail = '',
  onCancel,
  onSaved,
}) => {
  const initialEmailValue = initialAccount?.email || initialEmail
  const initialProtocol: 'imap' | 'pop3' =
    initialAccount?.incomingProtocol === 'pop3' ? 'pop3' : 'imap'
  const inferred = inferDefaultHosts(initialEmailValue, initialProtocol)
  const initialInPort = initialAccount?.imapPort || (initialProtocol === 'pop3' ? 995 : 993)
  const initialOutPort = initialAccount?.smtpPort || 587

  const [email, setEmail] = useState(initialEmailValue)
  const [name, setName] = useState(initialAccount?.name || '')
  const [username, setUsername] = useState(initialAccount?.username || '')
  const [password, setPassword] = useState('')
  const [provider, setProvider] = useState<'google' | 'microsoft' | 'custom_imap'>(
    initialAccount?.provider || 'custom_imap',
  )

  // Incoming server (IMAP / POP3)
  const [incomingProtocol, setIncomingProtocol] = useState<'imap' | 'pop3'>(initialProtocol)
  const [imapHost, setImapHost] = useState(initialAccount?.imapHost || inferred.inHost)
  const [imapPort, setImapPort] = useState<number>(initialInPort)
  const [incomingSecurity, setIncomingSecurity] = useState<MailSecurityMode>(
    inferInitialIncomingSecurity(initialAccount, initialProtocol, initialInPort),
  )
  const [imapRootPath, setImapRootPath] = useState(initialAccount?.imapRootPath || '')
  const [pop3LeaveOnServer, setPop3LeaveOnServer] = useState<boolean>(
    initialAccount?.pop3LeaveOnServer !== false,
  )
  const [pop3DeleteAfterDays, setPop3DeleteAfterDays] = useState<number>(
    initialAccount?.pop3DeleteAfterDays ?? 14,
  )

  // Outgoing server (SMTP)
  const [smtpHost, setSmtpHost] = useState(initialAccount?.smtpHost || inferred.smtpHost)
  const [smtpPort, setSmtpPort] = useState<number>(initialOutPort)
  const [smtpSecurity, setSmtpSecurity] = useState<MailSecurityMode>(
    inferInitialSmtpSecurity(initialAccount, initialOutPort),
  )
  const [useSeparateSmtpAuth, setUseSeparateSmtpAuth] = useState<boolean>(
    Boolean(initialAccount?.smtpUsername),
  )
  const [smtpUsername, setSmtpUsername] = useState(initialAccount?.smtpUsername || '')
  const [smtpPassword, setSmtpPassword] = useState('')

  // TLS & Sync options
  const [allowSelfSignedCert, setAllowSelfSignedCert] = useState<boolean>(
    Boolean(initialAccount?.allowSelfSignedCert),
  )
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState<number>(
    initialAccount?.syncIntervalMinutes || 5,
  )

  // Out of Office
  const [autoReplyEnabled, setAutoReplyEnabled] = useState<boolean>(
    Boolean(initialAccount?.autoReply?.enabled),
  )
  const [autoReplyStart, setAutoReplyStart] = useState<string>(
    initialAccount?.autoReply?.startIso || '',
  )
  const [autoReplyEnd, setAutoReplyEnd] = useState<string>(
    initialAccount?.autoReply?.endIso || '',
  )
  const [autoReplyMessage, setAutoReplyMessage] = useState<string>(
    initialAccount?.autoReply?.message ||
      'Tôi hiện đang vắng mặt và sẽ phản hồi email của bạn sớm nhất khi quay lại.',
  )

  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [isAutodiscovering, setIsAutodiscovering] = useState(false)
  const [autodiscoverNotice, setAutodiscoverNotice] = useState<string | null>(null)
  const [isSanitizing, setIsSanitizing] = useState(false)

  const handleAutodiscover = async () => {
    const cleanEmail = email.trim()
    if (!cleanEmail.includes('@') || !window.vuaMail?.autodiscoverAccount) {
      setErrorMessage('Vui lòng nhập địa chỉ email hợp lệ trước khi tự động dò máy chủ.')
      return
    }
    setIsAutodiscovering(true)
    setErrorMessage(null)
    setAutodiscoverNotice(null)
    try {
      const res = await window.vuaMail.autodiscoverAccount(cleanEmail)
      if (!res?.found) {
        setAutodiscoverNotice(res?.note || 'Không tìm thấy cấu hình tự động cho tên miền này.')
        return
      }
      if (res.imapHost) setImapHost(res.imapHost)
      if (res.imapPort) setImapPort(res.imapPort)
      if (res.incomingSecurity) setIncomingSecurity(res.incomingSecurity)
      if (res.smtpHost) setSmtpHost(res.smtpHost)
      if (res.smtpPort) setSmtpPort(res.smtpPort)
      if (res.smtpSecurity) setSmtpSecurity(res.smtpSecurity)
      setAutodiscoverNotice(
        `Đã tự nhận diện cấu hình (${res.source || 'DNS/ISPDB'}): ${res.imapHost}:${res.imapPort} / ${res.smtpHost}:${res.smtpPort}`,
      )
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi tự động dò cấu hình máy chủ.')
    } finally {
      setIsAutodiscovering(false)
    }
  }
  const [sanitizeNotice, setSanitizeNotice] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<TestAccountConnectionResult | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const serverSwitchedFromExchange =
    mode === 'edit' &&
    Boolean(initialAccount) &&
    ((initialAccount?.provider === 'microsoft' && provider !== 'microsoft') ||
      (initialAccount?.imapHost || '').trim().toLowerCase() !== imapHost.trim().toLowerCase() ||
      (initialAccount?.smtpHost || '').trim().toLowerCase() !== smtpHost.trim().toLowerCase())

  const handleManualSanitize = async () => {
    if (!initialAccount || !window.vuaMail?.sanitizeMailboxExchange) return
    setIsSanitizing(true)
    setSanitizeNotice(null)
    try {
      const report = await window.vuaMail.sanitizeMailboxExchange(initialAccount.id)
      const totalFixed = report.resolvedExchangeAddresses + report.cleanedQuotedAddresses
      setSanitizeNotice(
        `Đã quét ${report.scannedEmails} thư: làm sạch ${report.cleanedEmails} thư (${totalFixed} địa chỉ Exchange/dấu nháy), dọn ${report.cleanedContacts} liên hệ gợi ý.`,
      )
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể chuẩn hoá dữ liệu Exchange.')
    } finally {
      setIsSanitizing(false)
    }
  }

  const handleProtocolChange = (next: 'imap' | 'pop3') => {
    setIncomingProtocol(next)
    if (imapPort === 993 || imapPort === 995 || imapPort === 143 || imapPort === 110) {
      setImapPort(defaultIncomingPort(next, incomingSecurity))
    }
    if (imapHost.startsWith('imap.') && next === 'pop3') {
      setImapHost(`pop.${imapHost.slice(5)}`)
    } else if (imapHost.startsWith('pop.') && next === 'imap') {
      setImapHost(`imap.${imapHost.slice(4)}`)
    }
  }

  const handleIncomingSecurityChange = (next: MailSecurityMode) => {
    setIncomingSecurity(next)
    if (imapPort === 993 || imapPort === 995 || imapPort === 143 || imapPort === 110) {
      setImapPort(defaultIncomingPort(incomingProtocol, next))
    }
  }

  const handleSmtpSecurityChange = (next: MailSecurityMode) => {
    setSmtpSecurity(next)
    if (smtpPort === 465 || smtpPort === 587 || smtpPort === 25 || smtpPort === 2525) {
      setSmtpPort(defaultSmtpPort(next))
    }
  }

  const handleTestConnection = async () => {
    if (!window.vuaMail?.testAccountConnection) return
    if (!email.trim() || !imapHost.trim()) {
      setErrorMessage('Vui lòng nhập Email và Máy chủ nhận thư trước khi kiểm tra.')
      return
    }
    setErrorMessage(null)
    setTestResult(null)
    setIsTesting(true)
    try {
      const res = await window.vuaMail.testAccountConnection({
        accountId: initialAccount?.id,
        email: email.trim(),
        username: username.trim() || undefined,
        incomingProtocol,
        imapHost: imapHost.trim(),
        imapPort: Number(imapPort) || defaultIncomingPort(incomingProtocol, incomingSecurity),
        incomingSecurity,
        smtpHost: smtpHost.trim() || undefined,
        smtpPort: Number(smtpPort) || defaultSmtpPort(smtpSecurity),
        smtpSecurity,
        smtpUsername: useSeparateSmtpAuth ? smtpUsername.trim() || undefined : undefined,
        smtpPassword: useSeparateSmtpAuth ? smtpPassword.trim() || undefined : undefined,
        allowSelfSignedCert,
        password: password || undefined,
      })
      setTestResult(res)
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể kiểm tra kết nối máy chủ thư.')
    } finally {
      setIsTesting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!window.vuaMail) return
    if (!email.trim()) {
      setErrorMessage('Địa chỉ email không được để trống.')
      return
    }
    if (mode === 'add' && !password.trim()) {
      setErrorMessage('Vui lòng nhập mật khẩu hoặc App Password cho tài khoản mới.')
      return
    }

    setErrorMessage(null)
    setIsSaving(true)
    try {
      if (mode === 'edit' && initialAccount) {
        const updated = await window.vuaMail.updateAccount(initialAccount.id, {
          email: email.trim(),
          name: name.trim() || email.trim().split('@')[0],
          username: username.trim() || undefined,
          provider,
          incomingProtocol,
          imapHost: imapHost.trim() || undefined,
          imapPort: Number(imapPort) || undefined,
          incomingSecurity,
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: Number(smtpPort) || undefined,
          smtpSecurity,
          smtpUsername: useSeparateSmtpAuth ? smtpUsername.trim() : '',
          smtpPassword: useSeparateSmtpAuth
            ? smtpPassword.trim()
              ? smtpPassword
              : undefined
            : '',
          allowSelfSignedCert,
          imapRootPath: incomingProtocol === 'imap' ? imapRootPath.trim() : '',
          pop3LeaveOnServer: incomingProtocol === 'pop3' ? pop3LeaveOnServer : undefined,
          pop3DeleteAfterDays:
            incomingProtocol === 'pop3' ? Math.max(0, Number(pop3DeleteAfterDays) || 0) : undefined,
          syncIntervalMinutes: Math.max(1, Number(syncIntervalMinutes) || 5),
          password: password.trim() ? password : undefined,
          autoReply: {
            enabled: autoReplyEnabled,
            startIso: autoReplyStart || undefined,
            endIso: autoReplyEnd || undefined,
            message: autoReplyMessage.trim(),
          },
        })
        if (!updated) {
          setErrorMessage('Không tìm thấy tài khoản cần cập nhật.')
          return
        }
        onSaved(updated)
      } else {
        const created = await window.vuaMail.addAccount({
          email: email.trim(),
          name: name.trim() || email.trim().split('@')[0],
          username: username.trim() || undefined,
          provider,
          incomingProtocol,
          imapHost: imapHost.trim() || undefined,
          imapPort: Number(imapPort) || undefined,
          incomingSecurity,
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: Number(smtpPort) || undefined,
          smtpSecurity,
          smtpUsername: useSeparateSmtpAuth ? smtpUsername.trim() || undefined : undefined,
          smtpPassword: useSeparateSmtpAuth ? smtpPassword.trim() || undefined : undefined,
          allowSelfSignedCert,
          imapRootPath: incomingProtocol === 'imap' ? imapRootPath.trim() || undefined : undefined,
          pop3LeaveOnServer: incomingProtocol === 'pop3' ? pop3LeaveOnServer : undefined,
          pop3DeleteAfterDays:
            incomingProtocol === 'pop3' ? Math.max(0, Number(pop3DeleteAfterDays) || 0) : undefined,
          syncIntervalMinutes: Math.max(1, Number(syncIntervalMinutes) || 5),
          password,
        })
        onSaved(created)
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lưu cấu hình tài khoản thất bại.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="account-config-form">
      {/* SECTION 1: THÔNG TIN TÀI KHOẢN */}
      <div className="account-config-section">
        <div className="account-config-section-title">1. Thông tin tài khoản & Đăng nhập</div>
        <div className="account-config-grid-2">
          <div>
            <label className="account-config-label">Địa chỉ Email</label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="email"
                required
                placeholder="user@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="account-config-input"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="mail-banner-btn"
                disabled={isAutodiscovering || !email.includes('@')}
                onClick={() => void handleAutodiscover()}
                title="Tự động dò máy chủ IMAP/SMTP qua DNS SRV & Mozilla ISPDB (H3)"
                style={{ whiteSpace: 'nowrap' }}
              >
                {isAutodiscovering ? 'Đang dò...' : '✨ Tự dò máy chủ'}
              </button>
            </div>
            {autodiscoverNotice && (
              <div style={{ fontSize: '11px', color: 'var(--accent)', marginTop: '4px' }}>
                {autodiscoverNotice}
              </div>
            )}
          </div>
          <div>
            <label className="account-config-label">Tên hiển thị (Your Name)</label>
            <input
              type="text"
              required
              placeholder="Nguyễn Văn A"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">
              Tên đăng nhập (Username, nếu khác Email)
            </label>
            <input
              type="text"
              placeholder="Để trống nếu đăng nhập bằng Email"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">
              {mode === 'edit'
                ? 'Mật khẩu mới (để trống nếu giữ nguyên)'
                : 'Mật khẩu / App Password'}
            </label>
            <input
              type="password"
              required={mode === 'add'}
              placeholder={mode === 'edit' ? '•••••••• (không đổi)' : '••••••••••••'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="account-config-input"
            />
          </div>
        </div>
        <div className="account-config-grid-2">
          <div>
            <label className="account-config-label">Loại nhà cung cấp (Account Type)</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'google' | 'microsoft' | 'custom_imap')}
              className="account-config-input"
            >
              <option value="custom_imap">Mail Server (IMAP / POP3 / SMTP)</option>
              <option value="microsoft">Microsoft Exchange / 365</option>
              <option value="google">Google Workspace / Gmail</option>
            </select>
          </div>
          <div>
            <label className="account-config-label">Tần suất kiểm tra thư tự động</label>
            <select
              value={syncIntervalMinutes}
              onChange={(e) => setSyncIntervalMinutes(Number(e.target.value))}
              className="account-config-input"
            >
              <option value={1}>Mỗi 1 phút (Thời gian thực)</option>
              <option value={3}>Mỗi 3 phút</option>
              <option value={5}>Mỗi 5 phút (Khuyến nghị)</option>
              <option value={10}>Mỗi 10 phút</option>
              <option value={15}>Mỗi 15 phút</option>
              <option value={30}>Mỗi 30 phút</option>
              <option value={60}>Mỗi 60 phút</option>
            </select>
          </div>
        </div>
      </div>

      {/* SECTION 2: MÁY CHỦ NHẬN THƯ (INCOMING SERVER) */}
      <div className="account-config-section">
        <div className="account-config-section-title">
          2. Máy chủ nhận thư (Incoming Mail — {incomingProtocol.toUpperCase()})
        </div>
        <div className="account-config-grid-4">
          <div>
            <label className="account-config-label">Giao thức</label>
            <select
              value={incomingProtocol}
              onChange={(e) => handleProtocolChange(e.target.value as 'imap' | 'pop3')}
              className="account-config-input"
            >
              <option value="imap">IMAP (Đồng bộ 2 chiều)</option>
              <option value="pop3">POP3 (Tải về cục bộ)</option>
            </select>
          </div>
          <div>
            <label className="account-config-label">
              {incomingProtocol === 'pop3' ? 'Máy chủ POP3' : 'Máy chủ IMAP'}
            </label>
            <input
              type="text"
              required
              placeholder={incomingProtocol === 'pop3' ? 'pop.domain.com' : 'imap.domain.com'}
              value={imapHost}
              onChange={(e) => setImapHost(e.target.value)}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">Cổng (Port)</label>
            <input
              type="number"
              required
              min={1}
              max={65535}
              value={imapPort}
              onChange={(e) => setImapPort(Number(e.target.value))}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">Mã hóa bảo mật (SSL/TLS)</label>
            <select
              value={incomingSecurity}
              onChange={(e) => handleIncomingSecurityChange(e.target.value as MailSecurityMode)}
              className="account-config-input"
            >
              <option value="ssl_tls">SSL/TLS (Cổng {incomingProtocol === 'pop3' ? '995' : '993'})</option>
              <option value="starttls">
                {incomingProtocol === 'pop3' ? 'STARTTLS / STLS (110)' : 'STARTTLS (143)'}
              </option>
              <option value="none">Không mã hóa (None)</option>
            </select>
          </div>
        </div>

        {incomingProtocol === 'imap' ? (
          <div className="account-config-grid-2">
            <div>
              <label className="account-config-label">
                Đường dẫn thư mục gốc IMAP (Root Folder Path — tuỳ chọn)
              </label>
              <input
                type="text"
                placeholder="Để trống (mặc định) hoặc INBOX"
                value={imapRootPath}
                onChange={(e) => setImapRootPath(e.target.value)}
                className="account-config-input"
              />
            </div>
            <div className="account-config-hint-box">
              Hỗ trợ tự động <strong>IMAP IDLE (Push Mail)</strong>, đồng bộ cờ đọc/gắn sao 2 chiều
              và tự nhận diện thư mục đặc biệt (Sent, Drafts, Trash, Junk).
            </div>
          </div>
        ) : (
          <div className="account-config-pop3-row">
            <label className="account-config-checkbox">
              <input
                type="checkbox"
                checked={pop3LeaveOnServer}
                onChange={(e) => setPop3LeaveOnServer(e.target.checked)}
              />
              <span>Giữ bản sao thư trên máy chủ (Leave a copy of messages on server)</span>
            </label>
            {pop3LeaveOnServer && (
              <div className="account-config-inline-field">
                <span>Xoá trên máy chủ sau</span>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={pop3DeleteAfterDays}
                  onChange={(e) => setPop3DeleteAfterDays(Number(e.target.value))}
                  className="account-config-input account-config-input-xs"
                />
                <span>ngày (0 = giữ vĩnh viễn)</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 3: MÁY CHỦ GỬI THƯ (OUTGOING SMTP) */}
      <div className="account-config-section">
        <div className="account-config-section-title">3. Máy chủ gửi thư (Outgoing Mail — SMTP)</div>
        <div className="account-config-grid-smtp">
          <div>
            <label className="account-config-label">Máy chủ SMTP</label>
            <input
              type="text"
              required
              placeholder="smtp.domain.com"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">Cổng SMTP</label>
            <input
              type="number"
              required
              min={1}
              max={65535}
              value={smtpPort}
              onChange={(e) => setSmtpPort(Number(e.target.value))}
              className="account-config-input"
            />
          </div>
          <div>
            <label className="account-config-label">Mã hóa bảo mật SMTP</label>
            <select
              value={smtpSecurity}
              onChange={(e) => handleSmtpSecurityChange(e.target.value as MailSecurityMode)}
              className="account-config-input"
            >
              <option value="starttls">STARTTLS (Cổng 587 — Khuyến nghị)</option>
              <option value="ssl_tls">SSL/TLS (Cổng 465)</option>
              <option value="none">Không mã hóa (Cổng 25 / Relay nội bộ)</option>
            </select>
          </div>
        </div>

        <label className="account-config-checkbox">
          <input
            type="checkbox"
            checked={useSeparateSmtpAuth}
            onChange={(e) => setUseSeparateSmtpAuth(e.target.checked)}
          />
          <span>
            Máy chủ gửi (SMTP) sử dụng tên đăng nhập & mật khẩu riêng (khác tài khoản nhận)
          </span>
        </label>

        {useSeparateSmtpAuth && (
          <div className="account-config-grid-2">
            <div>
              <label className="account-config-label">Tên đăng nhập SMTP (SMTP Username)</label>
              <input
                type="text"
                placeholder="smtp-user@company.com"
                value={smtpUsername}
                onChange={(e) => setSmtpUsername(e.target.value)}
                className="account-config-input"
              />
            </div>
            <div>
              <label className="account-config-label">
                {mode === 'edit' ? 'Mật khẩu SMTP mới (để trống nếu giữ nguyên)' : 'Mật khẩu SMTP'}
              </label>
              <input
                type="password"
                placeholder={mode === 'edit' ? '•••••••• (không đổi)' : '••••••••••••'}
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                className="account-config-input"
              />
            </div>
          </div>
        )}
      </div>

      {/* SECTION 4: BẢO MẬT CHỨNG CHỈ TLS */}
      <div className="account-config-section">
        <div className="account-config-section-title">4. Bảo mật kết nối & Chứng chỉ SSL/TLS</div>
        <label className="account-config-checkbox">
          <input
            type="checkbox"
            checked={allowSelfSignedCert}
            onChange={(e) => setAllowSelfSignedCert(e.target.checked)}
          />
          <span>
            Cho phép chứng chỉ SSL tự ký hoặc CA nội bộ (Self-Signed Certificate) — bật khi dùng mail
            server doanh nghiệp tự triển khai
          </span>
        </label>
      </div>

      {/* SECTION 5: OUT OF OFFICE */}
      {mode === 'edit' && (
        <div className="account-config-section">
          <label className="account-config-checkbox">
            <input
              type="checkbox"
              checked={autoReplyEnabled}
              onChange={(e) => setAutoReplyEnabled(e.target.checked)}
            />
            <span>Bật trả lời tự động khi vắng mặt (Auto-Reply / Out of Office)</span>
          </label>
          {autoReplyEnabled && (
            <>
              <div className="account-config-grid-2">
                <div>
                  <label className="account-config-label">Từ ngày</label>
                  <input
                    type="date"
                    value={autoReplyStart}
                    onChange={(e) => setAutoReplyStart(e.target.value)}
                    className="account-config-input"
                  />
                </div>
                <div>
                  <label className="account-config-label">Đến ngày</label>
                  <input
                    type="date"
                    value={autoReplyEnd}
                    onChange={(e) => setAutoReplyEnd(e.target.value)}
                    className="account-config-input"
                  />
                </div>
              </div>
              <textarea
                rows={3}
                value={autoReplyMessage}
                onChange={(e) => setAutoReplyMessage(e.target.value)}
                placeholder="Nội dung tự động phản hồi..."
                className="account-config-input account-config-textarea"
              />
            </>
          )}
        </div>
      )}

      {serverSwitchedFromExchange && (
        <div className="account-config-banner account-config-banner-success">
          <strong>Tự động tương thích Exchange → IMAP:</strong> Khi bạn lưu cấu hình máy chủ mới,
          VuaOffice sẽ tự động chuẩn hoá toàn bộ địa chỉ nội bộ Exchange (<code>EX:</code> /{' '}
          <code>X.500</code> / dấu nháy <code>'...'</code>) và danh bạ gợi ý để bấm{' '}
          <strong>Reply / Reply All</strong> gửi ngay qua SMTP mà không cần thao tác thêm.
        </div>
      )}

      {sanitizeNotice && (
        <div className="account-config-banner account-config-banner-neutral">{sanitizeNotice}</div>
      )}

      {errorMessage && (
        <div className="account-config-banner account-config-banner-error">{errorMessage}</div>
      )}

      {testResult && (
        <div
          className={`account-config-banner ${
            testResult.ok ? 'account-config-banner-success' : 'account-config-banner-error'
          }`}
        >
          <div>
            <strong>
              {incomingProtocol.toUpperCase()} ({incomingSecurity.toUpperCase()} • cổng {imapPort}):
            </strong>{' '}
            {testResult.incoming.ok ? '✓ ' : '✗ '}
            {testResult.incoming.message}
          </div>
          {testResult.outgoing && (
            <div>
              <strong>
                SMTP ({smtpSecurity.toUpperCase()} • cổng {smtpPort}):
              </strong>{' '}
              {testResult.outgoing.ok ? '✓ ' : '✗ '}
              {testResult.outgoing.message}
            </div>
          )}
        </div>
      )}

      <div className="account-config-actions">
        <div className="account-config-actions-group">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isTesting || isSaving}
            className="account-config-btn account-config-btn-outline-accent"
          >
            {isTesting ? 'Đang kiểm tra kết nối...' : 'Kiểm tra kết nối (Test SSL/SMTP)'}
          </button>
          {mode === 'edit' && initialAccount && (
            <button
              type="button"
              onClick={handleManualSanitize}
              disabled={isSanitizing || isSaving}
              className="account-config-btn account-config-btn-subtle"
              title="Chuẩn hoá lại toàn bộ địa chỉ EX:/X.500 và dấu nháy '...' trong hộp thư cục bộ"
            >
              {isSanitizing ? 'Đang dọn...' : 'Dọn EX → SMTP'}
            </button>
          )}
        </div>

        <div className="account-config-actions-group">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="account-config-btn account-config-btn-subtle"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || isTesting}
            className="account-config-btn account-config-btn-primary"
          >
            {isSaving ? 'Đang lưu...' : mode === 'edit' ? 'Lưu cấu hình' : 'Lưu tài khoản'}
          </button>
        </div>
      </div>
    </form>
  )
}
