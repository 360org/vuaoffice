import React, { useEffect, useMemo, useState } from 'react'
import type {
  ContactGroup,
  ContactInfo,
  ContactInteractionHistory,
  EmailAccount,
} from '../../../../shared/types'
import { findDuplicateContactClusters } from '../../../../shared/mail-batch23-utils'
import {
  IconPlus,
  IconUsers,
  IconStar,
  IconMail,
  IconSearch,
  IconPhone,
  IconBuilding,
  IconBriefcase,
  IconRefresh,
  IconTrash,
  IconX,
  IconClock,
} from '../common/MailIcons'

interface PeopleViewProps {
  accounts: EmailAccount[]
  activeAccountId?: string
  lastSyncTimeIso?: string | null
  onSendEmailTo: (email: string, name: string, accountId?: string) => void
  onOpenEmail?: (emailId: string) => void
}

interface ContactFormState {
  id?: string
  accountId: string
  name: string
  email: string
  phone: string
  company: string
  jobTitle: string
  department: string
  notes: string
}

const SOURCE_LABELS: Record<NonNullable<ContactInfo['source']>, string> = {
  synced_email: 'Đồng bộ từ email',
  google: 'Google Contacts',
  microsoft: 'Microsoft Contacts',
  manual: 'Thêm thủ công',
}

function formatContactDate(iso?: string): string {
  if (!iso) return 'Chưa có lịch sử trao đổi'
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  accounts,
  activeAccountId,
  lastSyncTimeIso,
  onSendEmailTo,
  onOpenEmail,
}) => {
  const [contacts, setContacts] = useState<ContactInfo[]>([])
  const [groups, setGroups] = useState<ContactGroup[]>([])
  const [activeSection, setActiveSection] = useState<'contacts' | 'groups' | 'duplicates'>('contacts')
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [groupModal, setGroupModal] = useState<{
    id?: string
    name: string
    description: string
    membersText: string
  } | null>(null)
  const [contactHistory, setContactHistory] = useState<ContactInteractionHistory | null>(null)
  const [selectedAccountFilter, setSelectedAccountFilter] = useState<string>(
    activeAccountId && activeAccountId !== 'all_accounts' ? activeAccountId : 'all_accounts',
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterFav, setFilterFav] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncingContacts, setIsSyncingContacts] = useState(false)
  const [statusNotice, setStatusNotice] = useState<{
    type: 'info' | 'error'
    message: string
  } | null>(null)
  const [modalForm, setModalForm] = useState<ContactFormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [syncingCardDav, setSyncingCardDav] = useState(false)
  const [orgSearchOpen, setOrgSearchOpen] = useState(false)
  const [orgQuery, setOrgQuery] = useState('')
  const [orgResults, setOrgResults] = useState<ContactInfo[]>([])
  const [orgSearching, setOrgSearching] = useState(false)

  const handleSyncCardDav = async () => {
    if (!window.vuaMail?.syncCardDav || syncingCardDav) return
    setSyncingCardDav(true)
    try {
      const res = await window.vuaMail.syncCardDav()
      await loadContacts()
      setStatusNotice({
        type: res.ok ? 'info' : 'error',
        message: res.ok
          ? `CardDAV: đồng bộ về ${res.pulled}, đẩy lên ${res.pushed} liên hệ.`
          : res.errors?.[0] || 'Chưa cấu hình máy chủ CardDAV trong Cài đặt → Danh bạ.',
      })
    } catch (err: any) {
      setStatusNotice({ type: 'error', message: err?.message || 'Lỗi đồng bộ CardDAV.' })
    } finally {
      setSyncingCardDav(false)
    }
  }

  const handleSearchOrgDirectory = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!window.vuaMail?.searchOrgDirectory || !orgQuery.trim()) return
    setOrgSearching(true)
    try {
      const res = await window.vuaMail.searchOrgDirectory(orgQuery.trim())
      setOrgResults(res.contacts || [])
      if (!res.ok && res.error) {
        setStatusNotice({ type: 'error', message: res.error })
      }
    } catch (err: any) {
      setStatusNotice({ type: 'error', message: err?.message || 'Lỗi tra cứu danh bạ tổ chức.' })
    } finally {
      setOrgSearching(false)
    }
  }

  const accountById = useMemo(
    () => new Map<string, EmailAccount>(accounts.map((a) => [a.id, a])),
    [accounts],
  )

  const loadContacts = async () => {
    const api = window.vuaMail
    if (!api?.getContacts) {
      setContacts([])
      setIsLoading(false)
      return
    }
    try {
      const [list, groupList] = await Promise.all([
        api.getContacts('all_accounts'),
        api.getContactGroups ? api.getContactGroups() : Promise.resolve([]),
      ])
      setContacts(list)
      setGroups(groupList)
    } catch (err: any) {
      setStatusNotice({
        type: 'error',
        message: err?.message || 'Không thể tải danh bạ từ kho cục bộ',
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadContacts()
  }, [accounts, lastSyncTimeIso])

  useEffect(() => {
    if (
      selectedAccountFilter !== 'all_accounts' &&
      !accounts.some((a) => a.id === selectedAccountFilter)
    ) {
      setSelectedAccountFilter('all_accounts')
    }
  }, [accounts, selectedAccountFilter])

  const accountScopedContacts = useMemo(() => {
    if (selectedAccountFilter === 'all_accounts') return contacts
    return contacts.filter((c) => c.accountId === selectedAccountFilter)
  }, [contacts, selectedAccountFilter])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return accountScopedContacts.filter((c) => {
      if (filterFav && !c.isFavorite) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.jobTitle && c.jobTitle.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q))
      )
    })
  }, [accountScopedContacts, filterFav, search])

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !filtered.some((c) => c.id === selectedId)) {
      setSelectedId(filtered[0].id)
    }
  }, [filtered, selectedId])

  const selectedContact = filtered.find((c) => c.id === selectedId) || null
  const duplicateClusters = useMemo(() => findDuplicateContactClusters(contacts), [contacts])
  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || groups[0] || null

  useEffect(() => {
    if (!selectedContact?.email || !window.vuaMail?.getContactHistory) {
      setContactHistory(null)
      return
    }
    let cancelled = false
    void window.vuaMail
      .getContactHistory(selectedContact.email)
      .then((hist) => {
        if (!cancelled) setContactHistory(hist)
      })
      .catch(() => {
        if (!cancelled) setContactHistory(null)
      })
    return () => {
      cancelled = true
    }
  }, [selectedContact?.email])

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!groupModal || !window.vuaMail?.upsertContactGroup) return
    const name = groupModal.name.trim()
    if (!name) return
    const memberEmails = Array.from(
      new Set(
        groupModal.membersText
          .split(/[,;\n\s]+/)
          .map((s) => s.trim())
          .filter((s) => s.includes('@')),
      ),
    )
    const saved = await window.vuaMail.upsertContactGroup({
      id: groupModal.id,
      name,
      description: groupModal.description.trim() || undefined,
      members: memberEmails.map((email) => ({ email })),
    })
    await loadContacts()
    setSelectedGroupId(saved.id)
    setGroupModal(null)
    setActiveSection('groups')
    setStatusNotice({
      type: 'info',
      message: `Đã lưu nhóm "${saved.name}" (${saved.members.length} thành viên).`,
    })
  }

  const handleDeleteGroup = async (group: ContactGroup) => {
    if (!window.vuaMail?.deleteContactGroup) return
    await window.vuaMail.deleteContactGroup(group.id)
    await loadContacts()
    setStatusNotice({ type: 'info', message: `Đã xoá nhóm "${group.name}".` })
  }

  const handleImportContactsFile = async () => {
    if (!window.vuaMail?.importContactsFile) return
    const res = await window.vuaMail.importContactsFile()
    if (!res.canceled) {
      await loadContacts()
      setStatusNotice({
        type: res.error ? 'error' : 'info',
        message: res.error
          ? `Lỗi nhập danh bạ: ${res.error}`
          : `Đã nhập ${res.importedCount} liên hệ thành công.`,
      })
    }
  }

  const handleExportContactsFile = async (format: 'vcf' | 'csv') => {
    if (!window.vuaMail?.exportContactsFile) return
    const res = await window.vuaMail.exportContactsFile(format)
    if (res.saved) {
      setStatusNotice({
        type: 'info',
        message: `Đã xuất ${res.count} liên hệ ra tệp ${res.filePath || `.${format}`}.`,
      })
    } else if (res.error) {
      setStatusNotice({
        type: 'error',
        message: `Lỗi xuất danh bạ: ${res.error}`,
      })
    }
  }

  const handleMergeCluster = async (primaryId: string, duplicateIds: string[]) => {
    if (!window.vuaMail?.mergeDuplicateContacts) return
    const merged = await window.vuaMail.mergeDuplicateContacts(primaryId, duplicateIds)
    await loadContacts()
    if (merged) {
      setStatusNotice({
        type: 'info',
        message: `Đã gộp ${duplicateIds.length} bản trùng vào liên hệ "${merged.name}".`,
      })
    }
  }

  const handleSyncContacts = async () => {
    const api = window.vuaMail
    if (!api?.syncContacts) return
    setIsSyncingContacts(true)
    setStatusNotice(null)
    try {
      const scope = selectedAccountFilter === 'all_accounts' ? undefined : selectedAccountFilter
      const res = await api.syncContacts(scope)
      const allContacts = api.getContacts ? await api.getContacts('all_accounts') : res.contacts
      setContacts(allContacts)
      if (filterFav && !allContacts.some((c) => c.isFavorite)) {
        setFilterFav(false)
      }
      setStatusNotice({
        type: 'info',
        message: `Đã đồng bộ ${res.syncedCount} liên hệ từ tài khoản email.`,
      })
    } catch (err: any) {
      setStatusNotice({
        type: 'error',
        message: err?.message || 'Đồng bộ danh bạ thất bại',
      })
    } finally {
      setIsSyncingContacts(false)
    }
  }

  const toggleFavorite = async (contact: ContactInfo) => {
    const updatedFav = !contact.isFavorite
    setContacts((prev) =>
      prev.map((c) => (c.id === contact.id ? { ...c, isFavorite: updatedFav } : c)),
    )
    if (window.vuaMail?.upsertContact) {
      try {
        const saved = await window.vuaMail.upsertContact({
          ...contact,
          isFavorite: updatedFav,
        })
        setContacts((prev) => prev.map((c) => (c.id === saved.id ? saved : c)))
      } catch {}
    }
  }

  const openAddModal = () => {
    const defaultAccId =
      selectedAccountFilter !== 'all_accounts'
        ? selectedAccountFilter
        : accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || ''
    setFormError(null)
    setModalForm({
      accountId: defaultAccId,
      name: '',
      email: '',
      phone: '',
      company: '',
      jobTitle: '',
      department: '',
      notes: '',
    })
  }

  const openEditModal = (contact: ContactInfo) => {
    setFormError(null)
    setModalForm({
      id: contact.id,
      accountId: contact.accountId || accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || '',
      name: contact.name,
      email: contact.email,
      phone: contact.phone || '',
      company: contact.company || '',
      jobTitle: contact.jobTitle || '',
      department: contact.department || '',
      notes: contact.notes || '',
    })
  }

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalForm) return
    const name = modalForm.name.trim()
    const email = modalForm.email.trim()
    if (!name) {
      setFormError('Vui lòng nhập họ tên liên hệ.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setFormError('Địa chỉ email không hợp lệ.')
      return
    }
    if (!window.vuaMail?.upsertContact) return
    setIsSaving(true)
    setFormError(null)
    try {
      const saved = await window.vuaMail.upsertContact({
        id: modalForm.id,
        accountId: modalForm.accountId || undefined,
        name,
        email,
        phone: modalForm.phone,
        company: modalForm.company,
        jobTitle: modalForm.jobTitle,
        department: modalForm.department,
        notes: modalForm.notes,
        source: modalForm.id ? undefined : 'manual',
      })
      const refreshed = window.vuaMail.getContacts
        ? await window.vuaMail.getContacts('all_accounts')
        : null
      if (refreshed) {
        setContacts(refreshed)
      } else {
        setContacts((prev) => {
          const exists = prev.some((c) => c.id === saved.id)
          return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev]
        })
      }
      setSelectedId(saved.id)
      setModalForm(null)
      setStatusNotice({
        type: 'info',
        message: modalForm.id ? 'Đã cập nhật thông tin liên hệ.' : `Đã thêm liên hệ ${saved.name}.`,
      })
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu liên hệ.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteContact = async (contact: ContactInfo) => {
    if (!window.vuaMail?.deleteContact) return
    const ok = await window.vuaMail.deleteContact(contact.id)
    if (ok) {
      setContacts((prev) => prev.filter((c) => c.id !== contact.id))
      setStatusNotice({
        type: 'info',
        message: `Đã xóa liên hệ ${contact.name}.`,
      })
    }
  }

  const countForAccount = (accId: string) => contacts.filter((c) => c.accountId === accId).length

  return (
    <div className="people-root">
      {/* Sidebar: Actions + Filters + Mail Account Scopes */}
      <aside className="people-sidebar">
        <button type="button" className="people-primary-btn" onClick={openAddModal}>
          <IconPlus size={15} />
          <span>Thêm liên hệ mới</span>
        </button>

        <button
          type="button"
          className="people-sync-btn"
          onClick={() => void handleSyncContacts()}
          disabled={isSyncingContacts}
        >
          <IconRefresh size={14} className={isSyncingContacts ? 'spin' : undefined} />
          <span>{isSyncingContacts ? 'Đang đồng bộ...' : 'Đồng bộ danh bạ'}</span>
        </button>

        <div className="people-section-label">Danh bạ (People)</div>
        <button
          type="button"
          className={`people-nav-item${activeSection === 'contacts' && !filterFav ? ' active' : ''}`}
          onClick={() => {
            setActiveSection('contacts')
            setFilterFav(false)
          }}
        >
          <span className="people-nav-item-left">
            <IconUsers size={15} />
            <span>Tất cả liên hệ</span>
          </span>
          <span className="people-nav-count">{accountScopedContacts.length}</span>
        </button>
        <button
          type="button"
          className={`people-nav-item${activeSection === 'contacts' && filterFav ? ' active' : ''}`}
          onClick={() => {
            setActiveSection('contacts')
            setFilterFav(true)
          }}
        >
          <span className="people-nav-item-left">
            <IconStar size={15} active={filterFav} />
            <span>Mục yêu thích</span>
          </span>
          <span className="people-nav-count">
            {accountScopedContacts.filter((c) => c.isFavorite).length}
          </span>
        </button>
        <button
          type="button"
          className={`people-nav-item${activeSection === 'groups' ? ' active' : ''}`}
          onClick={() => setActiveSection('groups')}
        >
          <span className="people-nav-item-left">
            <IconUsers size={15} />
            <span>Nhóm liên hệ (Lists)</span>
          </span>
          <span className="people-nav-count">{groups.length}</span>
        </button>
        <button
          type="button"
          className={`people-nav-item${activeSection === 'duplicates' ? ' active' : ''}`}
          onClick={() => setActiveSection('duplicates')}
        >
          <span className="people-nav-item-left">
            <IconRefresh size={14} />
            <span>Gộp trùng lặp</span>
          </span>
          <span className="people-nav-count">{duplicateClusters.length}</span>
        </button>

        <div className="people-section-label">Nhập / Xuất & Nhóm</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <button
            type="button"
            className="people-sync-btn"
            onClick={() =>
              setGroupModal({ name: '', description: '', membersText: '' })
            }
          >
            <IconPlus size={13} />
            <span>Tạo nhóm liên hệ</span>
          </button>
          <button
            type="button"
            className="people-sync-btn"
            onClick={() => void handleImportContactsFile()}
          >
            <span>Nhập vCard (.vcf) / CSV</span>
          </button>
          <div style={{ display: 'flex', gap: '5px' }}>
            <button
              type="button"
              className="people-sync-btn"
              style={{ flex: 1 }}
              onClick={() => void handleExportContactsFile('vcf')}
            >
              Xuất .vcf
            </button>
            <button
              type="button"
              className="people-sync-btn"
              style={{ flex: 1 }}
              onClick={() => void handleExportContactsFile('csv')}
            >
              Xuất .csv
            </button>
          </div>
          <button
            type="button"
            className="people-sync-btn"
            disabled={syncingCardDav}
            onClick={() => void handleSyncCardDav()}
            title="Đồng bộ 2 chiều với máy chủ CardDAV (Nextcloud / iCloud / Fastmail)"
          >
            <IconRefresh size={13} />
            <span>{syncingCardDav ? 'Đang đồng bộ CardDAV...' : 'Đồng bộ CardDAV'}</span>
          </button>
          <button
            type="button"
            className={`people-sync-btn ${orgSearchOpen ? 'is-active' : ''}`}
            onClick={() => setOrgSearchOpen((v) => !v)}
            title="Tra cứu danh bạ tổ chức từ Odoo VuaHeThong / LDAP"
          >
            <IconBuilding size={13} />
            <span>Danh bạ Tổ chức (Odoo/LDAP)</span>
          </button>
        </div>

        <div className="people-section-label">Theo tài khoản email</div>
        <button
          type="button"
          className={`people-nav-item${selectedAccountFilter === 'all_accounts' ? ' active' : ''}`}
          onClick={() => {
            setSelectedAccountFilter('all_accounts')
            setFilterFav(false)
          }}
        >
          <span className="people-nav-item-left">
            <IconMail size={14} />
            <span className="people-nav-truncate">Tất cả tài khoản</span>
          </span>
          <span className="people-nav-count">{contacts.length}</span>
        </button>

        {accounts.map((acc) => (
          <button
            key={acc.id}
            type="button"
            className={`people-nav-item${selectedAccountFilter === acc.id ? ' active' : ''}`}
            onClick={() => {
              setSelectedAccountFilter(acc.id)
              setFilterFav(false)
            }}
            title={acc.email}
          >
            <span className="people-nav-item-left">
              <span className="people-account-dot" aria-hidden="true" />
              <span className="people-nav-truncate">{acc.email}</span>
            </span>
            <span className="people-nav-count">{countForAccount(acc.id)}</span>
          </button>
        ))}
      </aside>

      {/* Contact List */}
      <section className="people-list-pane">
        <div className="people-search-wrap">
          <div className="people-search-box">
            <IconSearch size={14} className="people-search-icon" />
            <input
              type="text"
              className="people-search-input"
              placeholder="Tìm tên, email, công ty, số điện thoại..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {orgSearchOpen && (
            <form
              onSubmit={(e) => void handleSearchOrgDirectory(e)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                padding: '8px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface-subtle)',
              }}
            >
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="mail-inline-input"
                  style={{ flex: 1 }}
                  placeholder="Tra cứu nhân sự trên Odoo / LDAP..."
                  value={orgQuery}
                  onChange={(e) => setOrgQuery(e.target.value)}
                />
                <button type="submit" className="mail-privacy-btn is-primary" disabled={orgSearching}>
                  {orgSearching ? 'Đang tìm...' : 'Tra cứu'}
                </button>
              </div>
              {orgResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '160px', overflowY: 'auto' }}>
                  {orgResults.map((oc) => (
                    <div
                      key={oc.id || oc.email}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        padding: '5px 7px',
                        borderRadius: '5px',
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {oc.name}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {oc.email}{oc.department ? ` · ${oc.department}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="mail-banner-btn"
                        onClick={() => onSendEmailTo(oc.email, oc.name, activeAccountId)}
                      >
                        Gửi thư
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
          {statusNotice && (
            <div className={`people-notice ${statusNotice.type === 'error' ? 'is-error' : 'is-info'}`}>
              <span>{statusNotice.message}</span>
              <button
                type="button"
                className="people-notice-close"
                onClick={() => setStatusNotice(null)}
                aria-label="Đóng thông báo"
              >
                <IconX size={12} />
              </button>
            </div>
          )}
        </div>

        <div className="people-list-scroll">
          {isLoading ? (
            <div className="people-empty">Đang tải danh bạ...</div>
          ) : filtered.length === 0 ? (
            <div className="people-empty">
              {filterFav && accountScopedContacts.length > 0 ? (
                <>
                  <div className="people-empty-title">Chưa có liên hệ yêu thích nào</div>
                  <div className="people-empty-desc">
                    Hiện có {accountScopedContacts.length} liên hệ trong danh bạ. Đánh dấu sao ở liên hệ để thêm vào Mục yêu thích.
                  </div>
                  <button
                    type="button"
                    className="people-empty-action"
                    onClick={() => setFilterFav(false)}
                  >
                    <IconUsers size={13} />
                    <span>Xem tất cả liên hệ ({accountScopedContacts.length})</span>
                  </button>
                </>
              ) : search.trim() && accountScopedContacts.length > 0 ? (
                <>
                  <div className="people-empty-title">Không tìm thấy liên hệ phù hợp</div>
                  <div className="people-empty-desc">
                    Không có liên hệ nào khớp với từ khóa &ldquo;{search.trim()}&rdquo;.
                  </div>
                  <button
                    type="button"
                    className="people-empty-action"
                    onClick={() => setSearch('')}
                  >
                    <IconX size={13} />
                    <span>Xóa từ khóa tìm kiếm</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="people-empty-title">Chưa có liên hệ nào</div>
                  <div className="people-empty-desc">
                    {accounts.length === 0
                      ? 'Hãy thêm tài khoản email trước để tự động đồng bộ danh bạ.'
                      : 'Bấm "Đồng bộ danh bạ" hoặc "Gửi / Nhận" hộp thư để tự động trích xuất liên hệ từ các thư đã trao đổi.'}
                  </div>
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      className="people-empty-action"
                      onClick={() => void handleSyncContacts()}
                      disabled={isSyncingContacts}
                    >
                      <IconRefresh size={13} />
                      <span>Đồng bộ danh bạ ngay</span>
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            filtered.map((c, idx) => {
              const isSelected = selectedId === c.id
              const ownerAccount = c.accountId ? accountById.get(c.accountId) : undefined
              return (
                <div
                  key={c.id}
                  className={`people-row${isSelected ? ' selected' : ''}`}
                  onClick={() => setSelectedId(c.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedId(c.id)
                    }
                  }}
                >
                  <div className={`people-avatar people-avatar-${idx % 4}`}>
                    {c.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="people-row-body">
                    <div className="people-row-top">
                      <span className="people-row-name">{c.name}</span>
                      <div className="people-row-badges">
                        {Boolean(c.emailCount && c.emailCount > 0) && (
                          <span className="people-count-pill">{c.emailCount} thư</span>
                        )}
                        <button
                          type="button"
                          className="people-star-btn"
                          onClick={(e) => {
                            e.stopPropagation()
                            void toggleFavorite(c)
                          }}
                          title={c.isFavorite ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}
                        >
                          <IconStar size={14} active={c.isFavorite} />
                        </button>
                      </div>
                    </div>
                    <div className="people-row-email">{c.email}</div>
                    {selectedAccountFilter === 'all_accounts' && ownerAccount && (
                      <div className="people-row-account">{ownerAccount.email}</div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </section>

      {/* Contact Detail / Groups / Duplicate Merge Pane */}
      <section className="people-detail-pane">
        {activeSection === 'groups' ? (
          <div className="people-detail-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="people-detail-name">Nhóm liên hệ ({groups.length})</h2>
              <button
                type="button"
                className="people-action-primary"
                onClick={() => setGroupModal({ name: '', description: '', membersText: '' })}
              >
                <IconPlus size={14} />
                <span>Tạo nhóm mới</span>
              </button>
            </div>
            {groups.length === 0 ? (
              <div className="people-empty" style={{ padding: '24px 0' }}>
                Chưa có nhóm liên hệ nào. Tạo nhóm để gõ tên nhóm trong ô "Đến" và tự bung toàn bộ email thành viên.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
                {groups.map((g) => (
                  <div
                    key={g.id}
                    className="people-info-item"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      outline: selectedGroup?.id === g.id ? '1.5px solid var(--mail-primary-blue)' : 'none',
                    }}
                    onClick={() => setSelectedGroupId(g.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div>
                        <strong style={{ fontSize: '14px', color: 'var(--text)' }}>
                          👥 {g.name} ({g.members.length} thành viên)
                        </strong>
                        {g.description && (
                          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{g.description}</div>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="people-action-primary"
                          onClick={(e) => {
                            e.stopPropagation()
                            onSendEmailTo(g.members.map((m) => m.email).join(', '), g.name)
                          }}
                        >
                          <IconMail size={13} />
                          <span>Gửi thư nhóm</span>
                        </button>
                        <button
                          type="button"
                          className="people-action-secondary"
                          onClick={(e) => {
                            e.stopPropagation()
                            setGroupModal({
                              id: g.id,
                              name: g.name,
                              description: g.description || '',
                              membersText: g.members.map((m) => m.email).join(', '),
                            })
                          }}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="people-action-danger"
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleDeleteGroup(g)
                          }}
                        >
                          Xoá
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                      {g.members.map((m) => m.email).join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeSection === 'duplicates' ? (
          <div className="people-detail-card">
            <h2 className="people-detail-name">Liên hệ nghi trùng lặp ({duplicateClusters.length})</h2>
            {duplicateClusters.length === 0 ? (
              <div className="people-empty" style={{ padding: '24px 0' }}>
                Danh bạ sạch, không phát hiện liên hệ trùng email, số điện thoại hoặc họ tên.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
                {duplicateClusters.map((cluster) => {
                  const primary = cluster.contacts[0]
                  const dupIds = cluster.contacts.slice(1).map((c) => c.id)
                  return (
                    <div key={cluster.key} className="people-info-item" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '13px', color: 'var(--text)' }}>
                          Cụm trùng ({cluster.reason === 'same_email' ? 'Email' : cluster.reason === 'same_phone' ? 'Số điện thoại' : 'Họ tên'}): {cluster.contacts.length} bản ghi
                        </strong>
                        <button
                          type="button"
                          className="people-action-primary"
                          onClick={() => void handleMergeCluster(primary.id, dupIds)}
                        >
                          Gộp vào "{primary.name}"
                        </button>
                      </div>
                      {cluster.contacts.map((c, idx) => (
                        <div key={c.id} style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {idx === 0 ? '★ Bản chính: ' : '• Bản phụ: '}
                          <strong>{c.name}</strong> — {c.email}
                          {c.phone ? ` • ${c.phone}` : ''}
                          {c.company ? ` • ${c.company}` : ''}
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : selectedContact ? (
          <div className="people-detail-card">
            <div className="people-detail-header">
              <div className="people-detail-avatar">
                {selectedContact.name.charAt(0).toUpperCase()}
              </div>
              <div className="people-detail-identity">
                <div className="people-detail-title-row">
                  <h2 className="people-detail-name">{selectedContact.name}</h2>
                  {selectedContact.source && (
                    <span className="people-source-badge">
                      {SOURCE_LABELS[selectedContact.source] || selectedContact.source}
                    </span>
                  )}
                </div>
                {(selectedContact.jobTitle || selectedContact.company) && (
                  <div className="people-detail-subtitle">
                    {[selectedContact.jobTitle, selectedContact.company].filter(Boolean).join(' • ')}
                  </div>
                )}
                {selectedContact.accountId && accountById.get(selectedContact.accountId) && (
                  <div className="people-detail-owner">
                    Thuộc tài khoản: <strong>{accountById.get(selectedContact.accountId)?.email}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="people-detail-actions">
              <button
                type="button"
                className="people-action-primary"
                onClick={() =>
                  onSendEmailTo(
                    selectedContact.email,
                    selectedContact.name,
                    selectedContact.accountId,
                  )
                }
              >
                <IconMail size={15} />
                <span>Gửi Email</span>
              </button>
              <button
                type="button"
                className="people-action-secondary"
                onClick={() => openEditModal(selectedContact)}
              >
                <span>Chỉnh sửa</span>
              </button>
              <button
                type="button"
                className="people-action-secondary"
                onClick={() => void toggleFavorite(selectedContact)}
              >
                <IconStar size={14} active={selectedContact.isFavorite} />
                <span>{selectedContact.isFavorite ? 'Đã yêu thích' : 'Yêu thích'}</span>
              </button>
              <button
                type="button"
                className="people-action-danger"
                onClick={() => void handleDeleteContact(selectedContact)}
              >
                <IconTrash size={14} />
                <span>Xóa</span>
              </button>
            </div>

            <div className="people-info-grid">
              <div className="people-info-item">
                <div className="people-info-label">
                  <IconMail size={13} />
                  <span>Địa chỉ Email</span>
                </div>
                <div className="people-info-value">{selectedContact.email}</div>
              </div>

              <div className="people-info-item">
                <div className="people-info-label">
                  <IconPhone size={13} />
                  <span>Số điện thoại</span>
                </div>
                <div className="people-info-value">
                  {selectedContact.phone || 'Chưa cập nhật'}
                </div>
              </div>

              <div className="people-info-item">
                <div className="people-info-label">
                  <IconBuilding size={13} />
                  <span>Công ty / Tổ chức</span>
                </div>
                <div className="people-info-value">
                  {selectedContact.company || 'Chưa cập nhật'}
                </div>
              </div>

              <div className="people-info-item">
                <div className="people-info-label">
                  <IconBriefcase size={13} />
                  <span>Chức danh / Phòng ban</span>
                </div>
                <div className="people-info-value">
                  {[selectedContact.jobTitle, selectedContact.department]
                    .filter(Boolean)
                    .join(' • ') || 'Chưa cập nhật'}
                </div>
              </div>

              <div className="people-info-item">
                <div className="people-info-label">
                  <IconClock size={13} />
                  <span>Lịch sử trao đổi</span>
                </div>
                <div className="people-info-value">
                  {selectedContact.emailCount
                    ? `${selectedContact.emailCount} email • Gần nhất: ${formatContactDate(selectedContact.lastContactedIso)}`
                    : formatContactDate(selectedContact.lastContactedIso)}
                </div>
              </div>

              {selectedContact.notes && (
                <div className="people-info-item people-info-full">
                  <div className="people-info-label">
                    <span>Ghi chú</span>
                  </div>
                  <div className="people-info-value">{selectedContact.notes}</div>
                </div>
              )}

              {contactHistory && (contactHistory.emails.length > 0 || contactHistory.meetings.length > 0) && (
                <div className="people-info-item people-info-full">
                  <div className="people-info-label">
                    <IconMail size={13} />
                    <span>
                      Tương tác gần đây ({contactHistory.emails.length} email • {contactHistory.meetings.length} cuộc họp)
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '6px' }}>
                    {contactHistory.emails.slice(0, 6).map((em) => (
                      <button
                        key={em.id}
                        type="button"
                        onClick={() => onOpenEmail?.(em.id)}
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          borderRadius: '5px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--surface)',
                          color: 'var(--text)',
                          fontSize: '12px',
                          cursor: onOpenEmail ? 'pointer' : 'default',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                          ✉ {em.subject || '(Không có chủ đề)'}
                        </span>
                        <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                          {new Date(em.dateIso).toLocaleDateString('vi-VN')}
                        </span>
                      </button>
                    ))}
                    {contactHistory.meetings.slice(0, 4).map((mt) => (
                      <div
                        key={mt.id}
                        style={{
                          padding: '5px 8px',
                          borderRadius: '5px',
                          backgroundColor: 'var(--surface-subtle)',
                          fontSize: '12px',
                          color: 'var(--text-secondary)',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span>📅 {mt.title}</span>
                        <span>{new Date(mt.startIso).toLocaleDateString('vi-VN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="people-detail-empty">
            <IconUsers size={36} />
            <div>Chọn một liên hệ để xem chi tiết hoặc bấm "Đồng bộ danh bạ".</div>
          </div>
        )}
      </section>

      {/* In-App Add / Edit Contact Modal (Electron-safe, no window.prompt) */}
      {modalForm && (
        <div className="people-modal-backdrop" role="dialog" aria-modal="true">
          <form className="people-modal" onSubmit={(e) => void handleSaveModal(e)}>
            <div className="people-modal-header">
              <h3>{modalForm.id ? 'Chỉnh sửa liên hệ' : 'Thêm liên hệ mới'}</h3>
              <button
                type="button"
                className="people-modal-close"
                onClick={() => setModalForm(null)}
                aria-label="Đóng"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="people-modal-body">
              {formError && <div className="people-notice is-error">{formError}</div>}

              {accounts.length > 0 && (
                <label className="people-field">
                  <span>Thuộc tài khoản email</span>
                  <select
                    value={modalForm.accountId}
                    onChange={(e) => setModalForm({ ...modalForm, accountId: e.target.value })}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.email})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="people-field-row">
                <label className="people-field">
                  <span>Họ và tên *</span>
                  <input
                    type="text"
                    required
                    value={modalForm.name}
                    onChange={(e) => setModalForm({ ...modalForm, name: e.target.value })}
                    placeholder="Nguyễn Văn A"
                  />
                </label>
                <label className="people-field">
                  <span>Email *</span>
                  <input
                    type="email"
                    required
                    value={modalForm.email}
                    onChange={(e) => setModalForm({ ...modalForm, email: e.target.value })}
                    placeholder="nguyenvana@company.com"
                  />
                </label>
              </div>

              <div className="people-field-row">
                <label className="people-field">
                  <span>Số điện thoại</span>
                  <input
                    type="text"
                    value={modalForm.phone}
                    onChange={(e) => setModalForm({ ...modalForm, phone: e.target.value })}
                    placeholder="+84 9xx xxx xxx"
                  />
                </label>
                <label className="people-field">
                  <span>Công ty / Tổ chức</span>
                  <input
                    type="text"
                    value={modalForm.company}
                    onChange={(e) => setModalForm({ ...modalForm, company: e.target.value })}
                    placeholder="360 CORP"
                  />
                </label>
              </div>

              <div className="people-field-row">
                <label className="people-field">
                  <span>Chức danh</span>
                  <input
                    type="text"
                    value={modalForm.jobTitle}
                    onChange={(e) => setModalForm({ ...modalForm, jobTitle: e.target.value })}
                    placeholder="Quản lý dự án"
                  />
                </label>
                <label className="people-field">
                  <span>Phòng ban</span>
                  <input
                    type="text"
                    value={modalForm.department}
                    onChange={(e) => setModalForm({ ...modalForm, department: e.target.value })}
                    placeholder="Kinh doanh"
                  />
                </label>
              </div>

              <label className="people-field">
                <span>Ghi chú</span>
                <textarea
                  rows={2}
                  value={modalForm.notes}
                  onChange={(e) => setModalForm({ ...modalForm, notes: e.target.value })}
                  placeholder="Ghi chú thêm về liên hệ..."
                />
              </label>
            </div>

            <div className="people-modal-footer">
              <button
                type="button"
                className="people-action-secondary"
                onClick={() => setModalForm(null)}
              >
                Hủy
              </button>
              <button type="submit" className="people-action-primary" disabled={isSaving}>
                {isSaving ? 'Đang lưu...' : 'Lưu liên hệ'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* In-App Contact Group Modal (F1) */}
      {groupModal && (
        <div className="people-modal-backdrop" role="dialog" aria-modal="true">
          <form className="people-modal" onSubmit={(e) => void handleSaveGroup(e)}>
            <div className="people-modal-header">
              <h3>{groupModal.id ? 'Chỉnh sửa nhóm liên hệ' : 'Tạo nhóm liên hệ mới'}</h3>
              <button
                type="button"
                className="people-modal-close"
                onClick={() => setGroupModal(null)}
                aria-label="Đóng"
              >
                <IconX size={16} />
              </button>
            </div>
            <div className="people-modal-body">
              <label className="people-field">
                <span>Tên nhóm *</span>
                <input
                  type="text"
                  required
                  value={groupModal.name}
                  onChange={(e) => setGroupModal({ ...groupModal, name: e.target.value })}
                  placeholder="VD: Ban Giám Đốc, Đội Kinh Doanh..."
                />
              </label>
              <label className="people-field">
                <span>Mô tả</span>
                <input
                  type="text"
                  value={groupModal.description}
                  onChange={(e) => setGroupModal({ ...groupModal, description: e.target.value })}
                  placeholder="Mô tả ngắn mục đích nhóm"
                />
              </label>
              <label className="people-field">
                <span>Danh sách email thành viên (ngăn cách bằng dấu phẩy hoặc xuống dòng)</span>
                <textarea
                  rows={4}
                  value={groupModal.membersText}
                  onChange={(e) => setGroupModal({ ...groupModal, membersText: e.target.value })}
                  placeholder="a@company.com, b@company.com"
                />
              </label>
            </div>
            <div className="people-modal-footer">
              <button
                type="button"
                className="people-action-secondary"
                onClick={() => setGroupModal(null)}
              >
                Hủy
              </button>
              <button type="submit" className="people-action-primary">
                Lưu nhóm
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
