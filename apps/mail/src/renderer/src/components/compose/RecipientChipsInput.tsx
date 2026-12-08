import React, { useMemo, useRef, useState } from 'react'
import {
  buildSmtpResolver,
  isValidSmtpAddress,
  sanitizeSingleAddress,
  splitAddressHeader,
} from '@genoffice/mail-engine'
import type { ContactGroup, ContactInfo } from '../../../../shared/types'
import { IconX } from '../common/MailIcons'

export function isValidEmailAddress(value: string): boolean {
  return isValidSmtpAddress(value || '')
}

/**
 * Tách chuỗi danh sách người nhận (hỗ trợ dấu phẩy, chấm phẩy, xuống dòng,
 * định dạng `Tên hiển thị <email@domain.com>`, nháy đơn kiểu Exchange `'user@dom' <user@dom>`,
 * và tự động giải mã `EX:` / `X.500` / `IMCEAEX` qua danh bạ) thành mảng địa chỉ sạch.
 */
export function parseRecipientInput(
  raw: string,
  contacts?: ReadonlyArray<Pick<ContactInfo, 'name' | 'email'>>,
): string[] {
  if (!raw || !raw.trim()) return []
  const resolver = contacts && contacts.length > 0 ? buildSmtpResolver({ contacts }) : undefined
  const tokens = splitAddressHeader(raw)

  const result: string[] = []
  const seen = new Set<string>()
  for (const token of tokens) {
    const sanitized = sanitizeSingleAddress(token, resolver)
    const candidate =
      sanitized.status === 'valid' && sanitized.address
        ? sanitized.address.address
        : token.trim()
    if (!candidate) continue
    const key = candidate.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(candidate)
    }
  }
  return result
}

export function mergeUniqueRecipients(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((e) => e.toLowerCase()))
  const next = [...existing]
  for (const item of incoming) {
    const clean = item.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      next.push(clean)
    }
  }
  return next
}

interface RecipientChipsInputProps {
  fieldKey: 'to' | 'cc' | 'bcc'
  values: string[]
  draftText: string
  onDraftTextChange: (next: string) => void
  onChange: (next: string[]) => void
  onMoveChipToField?: (fromField: 'to' | 'cc' | 'bcc', toField: 'to' | 'cc' | 'bcc', email: string) => void
  contacts?: ContactInfo[]
  contactGroups?: ContactGroup[]
  placeholder: string
  ariaLabel?: string
}

type RecipientSuggestionItem =
  | { kind: 'group'; id: string; group: ContactGroup }
  | { kind: 'contact'; id: string; contact: ContactInfo }

export const RecipientChipsInput: React.FC<RecipientChipsInputProps> = ({
  fieldKey,
  values,
  draftText,
  onDraftTextChange,
  onChange,
  onMoveChipToField,
  contacts = [],
  contactGroups = [],
  placeholder,
  ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(0)

  const contactByEmail = useMemo(() => {
    const map = new Map<string, ContactInfo>()
    for (const c of contacts) {
      if (c.email) map.set(c.email.toLowerCase(), c)
    }
    return map
  }, [contacts])

  const existingLower = useMemo(
    () => new Set(values.map((v) => v.toLowerCase())),
    [values],
  )

  const suggestions = useMemo<RecipientSuggestionItem[]>(() => {
    const q = draftText.trim().toLowerCase()
    if (!q || !isFocused) return []
    const matchedGroups: RecipientSuggestionItem[] = contactGroups
      .filter((g) => {
        if (!g.members || g.members.length === 0) return false
        return (
          g.name.toLowerCase().includes(q) ||
          (g.description || '').toLowerCase().includes(q)
        )
      })
      .slice(0, 3)
      .map((group) => ({ kind: 'group', id: `grp:${group.id}`, group }))

    const matchedContacts: RecipientSuggestionItem[] = contacts
      .filter((c) => {
        const emailLower = (c.email || '').toLowerCase()
        if (!emailLower || existingLower.has(emailLower)) return false
        return (
          emailLower.includes(q) ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.company || '').toLowerCase().includes(q)
        )
      })
      .slice(0, Math.max(3, 6 - matchedGroups.length))
      .map((contact) => ({ kind: 'contact', id: `ct:${contact.id}`, contact }))

    return [...matchedGroups, ...matchedContacts]
  }, [contacts, contactGroups, draftText, existingLower, isFocused])

  const commitText = (raw: string) => {
    const parsed = parseRecipientInput(raw, contacts)
    if (parsed.length > 0) {
      onChange(mergeUniqueRecipients(values, parsed))
    }
    onDraftTextChange('')
    setActiveSuggestIdx(0)
  }

  const removeAt = (idx: number) => {
    onChange(values.filter((_, i) => i !== idx))
    inputRef.current?.focus()
  }

  const pickSuggestion = (item: RecipientSuggestionItem) => {
    if (item.kind === 'group') {
      onChange(
        mergeUniqueRecipients(
          values,
          item.group.members.map((m) => m.email),
        ),
      )
    } else {
      onChange(mergeUniqueRecipients(values, [item.contact.email]))
    }
    onDraftTextChange('')
    setActiveSuggestIdx(0)
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveSuggestIdx((prev) => (prev + 1) % suggestions.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveSuggestIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        const chosen = suggestions[activeSuggestIdx] || suggestions[0]
        if (chosen) pickSuggestion(chosen)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setIsFocused(false)
        return
      }
    }

    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      if (draftText.trim()) {
        e.preventDefault()
        commitText(draftText)
      }
      return
    }

    if (e.key === 'Tab' && draftText.trim()) {
      e.preventDefault()
      commitText(draftText)
      return
    }

    if (e.key === ' ' && draftText.includes('@')) {
      e.preventDefault()
      commitText(draftText)
      return
    }

    if (e.key === 'Backspace' && !draftText && values.length > 0) {
      e.preventDefault()
      onChange(values.slice(0, -1))
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text')
    if (pasted && /[,;\n\r<>]/.test(pasted)) {
      e.preventDefault()
      commitText(`${draftText ? `${draftText}, ` : ''}${pasted}`)
    }
  }

  const invalidCount = values.filter((v) => !isValidEmailAddress(v)).length

  const handleDragOverBox = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-vuaoffice-recipient')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setIsDragOver(true)
    }
  }

  const handleDropBox = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDragOver(false)
    const raw = e.dataTransfer.getData('application/x-vuaoffice-recipient')
    if (!raw) return
    e.preventDefault()
    try {
      const parsed = JSON.parse(raw) as { fieldKey: 'to' | 'cc' | 'bcc'; email: string }
      if (!parsed?.email) return
      if (parsed.fieldKey !== fieldKey) {
        if (onMoveChipToField) {
          onMoveChipToField(parsed.fieldKey, fieldKey, parsed.email)
        } else {
          onChange(mergeUniqueRecipients(values, [parsed.email]))
        }
      }
    } catch {
      // ignore invalid drag payload
    }
  }

  return (
    <div
      className={`recipient-chips-box${isFocused ? ' is-focused' : ''}${
        invalidCount > 0 ? ' has-invalid' : ''
      }${isDragOver ? ' is-drag-over' : ''}`}
      data-recipient-field={fieldKey}
      onClick={() => inputRef.current?.focus()}
      onDragOver={handleDragOverBox}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDropBox}
    >
      <div className="recipient-chips-list">
        {values.map((addr, idx) => {
          const valid = isValidEmailAddress(addr)
          const contact = contactByEmail.get(addr.toLowerCase())
          const displayName = contact?.name?.trim()
          const avatarChar = (displayName || addr).charAt(0).toUpperCase() || '?'
          const tooltip = !valid
            ? `Địa chỉ email chưa hợp lệ: ${addr}`
            : displayName && displayName.toLowerCase() !== addr.toLowerCase()
              ? `${displayName} <${addr}>`
              : addr

          return (
            <span
              key={`${addr.toLowerCase()}-${idx}`}
              className={`recipient-chip ${valid ? 'is-valid' : 'is-invalid'}`}
              data-recipient-chip={addr}
              data-valid={valid ? 'true' : 'false'}
              title={`${tooltip} (Kéo để chuyển sang To/Cc/Bcc)`}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData(
                  'application/x-vuaoffice-recipient',
                  JSON.stringify({ fieldKey, email: addr }),
                )
                ev.dataTransfer.effectAllowed = 'move'
              }}
            >
              <span className="recipient-chip-avatar" aria-hidden="true">
                {valid ? avatarChar : '!'}
              </span>
              <span className="recipient-chip-text">
                {displayName && displayName.toLowerCase() !== addr.toLowerCase() ? (
                  <>
                    <strong className="recipient-chip-name">{displayName}</strong>
                    <span className="recipient-chip-email">&lt;{addr}&gt;</span>
                  </>
                ) : (
                  <span className="recipient-chip-name">{addr}</span>
                )}
              </span>
              <button
                type="button"
                className="recipient-chip-remove"
                aria-label={`Xoá ${addr}`}
                title={`Xoá ${addr}`}
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={(ev) => {
                  ev.stopPropagation()
                  removeAt(idx)
                }}
              >
                <IconX size={11} />
              </button>
            </span>
          )
        })}

        <input
          ref={inputRef}
          type="text"
          className="recipient-chip-input"
          aria-label={ariaLabel}
          value={draftText}
          placeholder={values.length === 0 ? placeholder : 'Thêm email...'}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            if (draftText.trim()) {
              commitText(draftText)
            }
            setIsFocused(false)
          }}
          onChange={(e) => {
            const val = e.target.value
            if (/[,;]/.test(val)) {
              commitText(val)
            } else {
              onDraftTextChange(val)
              setActiveSuggestIdx(0)
            }
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
        />
      </div>

      {values.length > 0 && (
        <span
          className={`recipient-count-badge${invalidCount > 0 ? ' is-invalid' : ''}`}
          data-recipient-count={values.length}
          title={
            invalidCount > 0
              ? `${values.length} tài khoản (${invalidCount} địa chỉ không hợp lệ)`
              : `${values.length} tài khoản đã chọn`
          }
        >
          {invalidCount > 0 ? `${values.length} (${invalidCount} lỗi)` : values.length}
        </span>
      )}

      {suggestions.length > 0 && (
        <div className="recipient-suggest-menu" role="listbox">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === activeSuggestIdx}
              className={`recipient-suggest-item${idx === activeSuggestIdx ? ' is-active' : ''}`}
              onMouseDown={(ev) => {
                ev.preventDefault()
                pickSuggestion(item)
              }}
            >
              {item.kind === 'group' ? (
                <>
                  <span className="recipient-suggest-avatar">G</span>
                  <span className="recipient-suggest-meta">
                    <span className="recipient-suggest-name">
                      👥 {item.group.name} ({item.group.members.length} thành viên)
                    </span>
                    <span className="recipient-suggest-email">
                      {item.group.members
                        .slice(0, 3)
                        .map((m) => m.email)
                        .join(', ')}
                      {item.group.members.length > 3 ? '…' : ''}
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <span className="recipient-suggest-avatar">
                    {(item.contact.name || item.contact.email).charAt(0).toUpperCase()}
                  </span>
                  <span className="recipient-suggest-meta">
                    <span className="recipient-suggest-name">
                      {item.contact.name || item.contact.email}
                    </span>
                    <span className="recipient-suggest-email">{item.contact.email}</span>
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
