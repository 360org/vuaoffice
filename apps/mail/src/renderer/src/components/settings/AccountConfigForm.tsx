import React, { useState } from 'react'
import type { EmailAccount, TestAccountConnectionResult } from '../../../../shared/types'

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
      inHost: protocol === 'pop3' ? 'outlook.office365.com' : 'outlook.office365.com',
      smtpHost: 'smtp.office365.com',
    }
  }
  return {
    inHost: `${protocol === 'pop3' ? 'pop' : 'imap'}.${domain}`,
    smtpHost: `smtp.${domain}`,
  }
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

  const [email, setEmail] = useState(initialEmailValue)
  const [name, setName] = useState(initialAccount?.name || '')
  const [username, setUsername] = useState(initialAccount?.username || '')
  const [password, setPassword] = useState('')
  const [provider, setProvider] = useState<'google' | 'microsoft' | 'custom_imap'>(
    initialAccount?.provider || 'custom_imap',
  )
  const [incomingProtocol, setIncomingProtocol] = useState<'imap' | 'pop3'>(initialProtocol)
  const [imapHost, setImapHost] = useState(initialAccount?.imapHost || inferred.inHost)
  const [imapPort, setImapPort] = useState<number>(
    initialAccount?.imapPort || (initialProtocol === 'pop3' ? 995 : 993),
  )
  const [smtpHost, setSmtpHost] = useState(initialAccount?.smtpHost || inferred.smtpHost)
  const [smtpPort, setSmtpPort] = useState<number>(initialAccount?.smtpPort || 587)

  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestAccountConnectionResult | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleProtocolChange = (next: 'imap' | 'pop3') => {
    setIncomingProtocol(next)
    if (imapPort === 993 || imapPort === 995 || imapPort === 143 || imapPort === 110) {
      setImapPort(next === 'pop3' ? 995 : 993)
    }
    if (imapHost.startsWith('imap.') && next === 'pop3') {
      setImapHost(`pop.${imapHost.slice(5)}`)
    } else if (imapHost.startsWith('pop.') && next === 'imap') {
      setImapHost(`imap.${imapHost.slice(4)}`)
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
        imapPort: Number(imapPort) || (incomingProtocol === 'pop3' ? 995 : 993),
        smtpHost: smtpHost.trim() || undefined,
        smtpPort: Number(smtpPort) || 587,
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
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: Number(smtpPort) || undefined,
          password: password.trim() ? password : undefined,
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
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: Number(smtpPort) || undefined,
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

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 9px',
    borderRadius: '4px',
    border: '1px solid var(--border, #e3e6ea)',
    backgroundColor: 'var(--surface, #ffffff)',
    color: 'var(--text-primary, #232425)',
    fontSize: '12px',
    boxSizing: 'border-box',
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            Địa chỉ Email:
          </label>
          <input
            type="email"
            required
            placeholder="user@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={inputStyle}
          />
        </div>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            Tên hiển thị:
          </label>
          <input
            type="text"
            required
            placeholder="Nguyễn Văn A"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={inputStyle}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            Tên đăng nhập (Username, nếu khác Email):
          </label>
          <input
            type="text"
            placeholder="Để trống nếu đăng nhập bằng Email"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={inputStyle}
          />
        </div>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            {mode === 'edit'
              ? 'Mật khẩu mới (để trống nếu giữ nguyên):'
              : 'Mật khẩu / App Password:'}
          </label>
          <input
            type="password"
            required={mode === 'add'}
            placeholder={mode === 'edit' ? '•••••••• (không đổi)' : '••••••••••••'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={inputStyle}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            Loại tài khoản:
          </label>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'google' | 'microsoft' | 'custom_imap')}
            style={inputStyle}
          >
            <option value="custom_imap">Mail Server (IMAP / POP3 / SMTP)</option>
            <option value="microsoft">Microsoft Exchange / 365</option>
            <option value="google">Google Workspace / Gmail</option>
          </select>
        </div>
        <div>
          <label
            style={{ fontSize: '11.5px', fontWeight: 600, display: 'block', marginBottom: '3px' }}
          >
            Giao thức nhận thư:
          </label>
          <select
            value={incomingProtocol}
            onChange={(e) => handleProtocolChange(e.target.value as 'imap' | 'pop3')}
            style={inputStyle}
          >
            <option value="imap">IMAP (993 SSL / 143 STARTTLS)</option>
            <option value="pop3">POP3 (995 SSL / 110 STLS)</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr 1fr', gap: '8px' }}>
        <div>
          <label
            style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            {incomingProtocol === 'pop3' ? 'Máy chủ POP3:' : 'Máy chủ IMAP:'}
          </label>
          <input
            type="text"
            required
            placeholder={incomingProtocol === 'pop3' ? 'pop.domain.com' : 'imap.domain.com'}
            value={imapHost}
            onChange={(e) => setImapHost(e.target.value)}
            style={inputStyle}
          />
        </div>
        <div>
          <label
            style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            Cổng nhận:
          </label>
          <input
            type="number"
            required
            value={imapPort}
            onChange={(e) => setImapPort(Number(e.target.value))}
            style={inputStyle}
          />
        </div>
        <div>
          <label
            style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            Máy chủ SMTP (gửi):
          </label>
          <input
            type="text"
            required
            placeholder="smtp.domain.com"
            value={smtpHost}
            onChange={(e) => setSmtpHost(e.target.value)}
            style={inputStyle}
          />
        </div>
        <div>
          <label
            style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            Cổng SMTP:
          </label>
          <input
            type="number"
            required
            value={smtpPort}
            onChange={(e) => setSmtpPort(Number(e.target.value))}
            style={inputStyle}
          />
        </div>
      </div>

      {errorMessage && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '5px',
            border: '1px solid #fecaca',
            backgroundColor: '#fef2f2',
            color: '#b91c1c',
            fontSize: '12px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {testResult && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '5px',
            border: `1px solid ${testResult.ok ? '#86efac' : '#fecaca'}`,
            backgroundColor: testResult.ok ? '#f0fdf4' : '#fef2f2',
            color: testResult.ok ? '#166534' : '#991b1b',
            fontSize: '11.5px',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
          }}
        >
          <div>
            <strong>{incomingProtocol.toUpperCase()} (Nhận):</strong>{' '}
            {testResult.incoming.ok ? '✓ ' : '✗ '}
            {testResult.incoming.message}
          </div>
          {testResult.outgoing && (
            <div>
              <strong>SMTP (Gửi):</strong> {testResult.outgoing.ok ? '✓ ' : '✗ '}
              {testResult.outgoing.message}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '4px',
        }}
      >
        <button
          type="button"
          onClick={handleTestConnection}
          disabled={isTesting || isSaving}
          style={{
            padding: '6px 12px',
            fontSize: '12px',
            fontWeight: 600,
            border: '1px solid var(--mail-primary-blue, #0077cd)',
            borderRadius: '4px',
            cursor: isTesting ? 'wait' : 'pointer',
            backgroundColor: 'var(--surface, #ffffff)',
            color: 'var(--mail-primary-blue, #0077cd)',
          }}
        >
          {isTesting ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}
        </button>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              border: '1px solid var(--border, #e3e6ea)',
              borderRadius: '4px',
              cursor: 'pointer',
              background: 'var(--surface, #ffffff)',
              color: 'var(--text-primary, #232425)',
            }}
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || isTesting}
            style={{
              backgroundColor: 'var(--mail-primary-blue, #0077cd)',
              color: '#ffffff',
              border: 'none',
              padding: '6px 16px',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: isSaving ? 'wait' : 'pointer',
            }}
          >
            {isSaving ? 'Đang lưu...' : mode === 'edit' ? 'Lưu cấu hình' : 'Lưu tài khoản'}
          </button>
        </div>
      </div>
    </form>
  )
}
