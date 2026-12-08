import React, { useState } from 'react'
import { IconGoogle, IconMicrosoft, IconGlobe, IconApple, IconLock } from '../common/MailIcons'

interface OAuthWaitingModalProps {
  isOpen: boolean
  provider: string
  emailHint?: string
  statusMessage?: string | null
  onCancel: () => void
}

export const OAuthWaitingModal: React.FC<OAuthWaitingModalProps> = ({
  isOpen,
  provider,
  emailHint,
  statusMessage,
  onCancel,
}) => {
  const [reopenNotice, setReopenNotice] = useState<string | null>(null)

  if (!isOpen) return null

  const normalized = (provider || '').toLowerCase()
  const providerLabel =
    normalized.includes('google')
      ? 'Google Workspace / Gmail'
      : normalized.includes('microsoft')
        ? 'Microsoft 365 / Outlook'
        : normalized.includes('icloud')
          ? 'Apple iCloud Mail'
          : normalized.includes('360')
            ? '360 CORP SSO'
            : provider.toUpperCase() || 'Tài khoản Email'

  const renderIcon = () => {
    if (normalized.includes('google')) return <IconGoogle size={36} />
    if (normalized.includes('microsoft')) return <IconMicrosoft size={36} />
    if (normalized.includes('icloud')) return <IconApple size={36} color="var(--text-primary)" />
    if (normalized.includes('360')) return <IconGlobe size={36} color="var(--accent)" />
    return <IconLock size={34} color="var(--accent)" />
  }

  const handleReopen = async () => {
    setReopenNotice(null)
    try {
      const opened = await window.vuaMail?.reopenOAuthBrowser?.()
      if (opened) {
        setReopenNotice('Đã mở lại trang đăng nhập trên trình duyệt mặc định.')
      } else {
        setReopenNotice('Phiên đăng nhập đang khởi tạo, vui lòng thử lại sau giây lát.')
      }
    } catch {
      setReopenNotice('Không thể mở lại trình duyệt. Vui lòng kiểm tra cửa sổ trình duyệt của bạn.')
    }
  }

  return (
    <div className="oauth-waiting-overlay" role="dialog" aria-modal="true" aria-label="Đang chờ xác thực trình duyệt">
      <div className="oauth-waiting-card">
        <div className="oauth-waiting-icon">{renderIcon()}</div>
        <h3 className="oauth-waiting-title">Đăng nhập qua trình duyệt hệ thống</h3>
        <div className="oauth-waiting-provider">{providerLabel}</div>
        {emailHint && <div className="oauth-waiting-email">{emailHint}</div>}
        <p className="oauth-waiting-desc">
          Vui lòng hoàn tất đăng nhập và cấp quyền cho <strong>GenOffice Mail</strong> trên cửa sổ
          trình duyệt vừa mở. Ứng dụng sẽ tự động đồng bộ ngay khi bạn xác nhận xong.
        </p>
        <div className="oauth-waiting-spinner-row">
          <span className="oauth-waiting-dot" />
          <span>{statusMessage || 'Đang chờ phản hồi an toàn từ trình duyệt...'}</span>
        </div>
        {reopenNotice && <div className="oauth-waiting-reopen-note">{reopenNotice}</div>}
        <div className="oauth-waiting-actions">
          <button
            type="button"
            className="oauth-waiting-btn primary"
            onClick={() => void handleReopen()}
          >
            Mở lại trình duyệt để đăng nhập
          </button>
          <button type="button" className="oauth-waiting-btn" onClick={onCancel}>
            Hủy
          </button>
        </div>
      </div>
    </div>
  )
}
