import React, { useEffect, useMemo, useRef, useState } from 'react'
import type {
  CalendarEvent,
  CalendarFeed,
  EmailAccount,
  EmailAttachment,
} from '../../../../shared/types'
import {
  buildIcsMeetingPayload,
  expandCalendarEvents,
} from '../../../../shared/mail-batch23-utils'
import {
  computeFreeBusySlots,
  formatHourInTimezone,
} from '../../../../shared/mail-batch24-utils'
import {
  IconPlus,
  IconCalendar,
  IconClock,
  IconMapPin,
  IconTrash,
  IconRefresh,
  IconMail,
  IconLink,
} from '../common/MailIcons'

interface CalendarViewProps {
  activeAccountId: string
  accounts: EmailAccount[]
  onOpenEmail?: (emailId: string) => void
  onSendInviteEmail?: (draft: {
    to: string[]
    subject: string
    bodyHtml: string
    attachments: EmailAttachment[]
  }) => void
  refreshTick?: number
  /** E3: Múi giờ phụ hiển thị song song trên cột giờ (Dual Timezone). */
  secondaryTimeZone?: string
}

const HOURS = Array.from({ length: 13 }, (_, i) => i + 8) // 08:00 - 20:00

function toLocalDateInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function toLocalTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function buildIcsString(ev: CalendarEvent): string {
  return buildIcsMeetingPayload(ev, 'REQUEST')
}

function buildRruleFromControls(freq: string, interval: number, count: number): string | undefined {
  if (!freq || freq === 'NONE') return undefined
  const parts = [`FREQ=${freq}`]
  if (interval > 1) parts.push(`INTERVAL=${interval}`)
  if (count > 0) parts.push(`COUNT=${count}`)
  return parts.join(';')
}

function parseRruleToControls(rule?: string): { freq: string; interval: number; count: number } {
  if (!rule) return { freq: 'NONE', interval: 1, count: 0 }
  const map: Record<string, string> = {}
  for (const part of rule.split(';')) {
    const [k, v] = part.split('=')
    if (k && v) map[k.trim().toUpperCase()] = v.trim().toUpperCase()
  }
  return {
    freq: map.FREQ || 'NONE',
    interval: Math.max(1, Number(map.INTERVAL) || 1),
    count: Math.max(0, Number(map.COUNT) || 0),
  }
}

const RSVP_LABEL: Record<string, { label: string; bg: string; fg: string }> = {
  accepted: { label: 'Chấp nhận', bg: 'var(--mail-cat-green-soft)', fg: 'var(--mail-cat-green)' },
  tentative: { label: 'Có thể', bg: 'var(--mail-primary-blue-soft)', fg: 'var(--mail-primary-blue)' },
  declined: { label: 'Từ chối', bg: 'var(--mail-cat-red-soft)', fg: 'var(--mail-cat-red)' },
  needs_action: { label: 'Chờ phản hồi', bg: 'var(--surface-subtle)', fg: 'var(--text-muted)' },
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  activeAccountId,
  accounts,
  onOpenEmail,
  onSendInviteEmail,
  refreshTick = 0,
  secondaryTimeZone,
}) => {
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [feeds, setFeeds] = useState<CalendarFeed[]>([])
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month')
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date())
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  // Modal tạo/sửa sự kiện
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [evTitle, setEvTitle] = useState('')
  const [evDate, setEvDate] = useState(() => toLocalDateInput(new Date()))
  const [evStartTime, setEvStartTime] = useState('09:00')
  const [evEndTime, setEvEndTime] = useState('10:00')
  const [evLocation, setEvLocation] = useState('')
  const [evMeetingUrl, setEvMeetingUrl] = useState('')
  const [evAttendees, setEvAttendees] = useState('')
  const [evOptionalAttendees, setEvOptionalAttendees] = useState('')
  const [evCategory, setEvCategory] = useState<'work' | 'personal' | 'important'>('work')
  const [evDescription, setEvDescription] = useState('')
  const [evRecurrenceFreq, setEvRecurrenceFreq] = useState<string>('NONE')
  const [evRecurrenceInterval, setEvRecurrenceInterval] = useState<number>(1)
  const [evRecurrenceCount, setEvRecurrenceCount] = useState<number>(0)
  const [evReminderMinutes, setEvReminderMinutes] = useState<number>(15)
  const [selectedOccurrenceIso, setSelectedOccurrenceIso] = useState<string | null>(null)
  const [sendingMeetingAction, setSendingMeetingAction] = useState(false)

  // Modal đăng ký link iCal (.ics) & E3 CalDAV / Free-Busy
  const [feedModalOpen, setFeedModalOpen] = useState(false)
  const [feedName, setFeedName] = useState('')
  const [feedUrl, setFeedUrl] = useState('')
  const [syncingFeeds, setSyncingFeeds] = useState(false)
  const [syncingCalDav, setSyncingCalDav] = useState(false)
  const [showFreeBusy, setShowFreeBusy] = useState(false)

  const handleSyncCalDav = async () => {
    if (!window.vuaMail?.syncCalDav || syncingCalDav) return
    setSyncingCalDav(true)
    try {
      const res = await window.vuaMail.syncCalDav()
      await loadAll()
      if (res.ok) {
        setStatusMsg(`CalDAV: tải về ${res.pulled}, đẩy lên ${res.pushed} sự kiện.`)
      } else {
        setStatusMsg(res.errors?.[0] || 'Chưa cấu hình máy chủ CalDAV trong Cài đặt → Lịch.')
      }
    } catch (err: any) {
      setStatusMsg(err?.message || 'Lỗi đồng bộ CalDAV.')
    } finally {
      setSyncingCalDav(false)
    }
  }

  const todayFreeBusySlots = useMemo(
    () =>
      computeFreeBusySlots(events, toLocalDateInput(currentDate), {
        startHour: 8,
        endHour: 19,
        slotMinutes: 60,
        secondaryTimeZone,
      }),
    [events, currentDate, secondaryTimeZone],
  )

  const icsFileInputRef = useRef<HTMLInputElement>(null)

  const loadAll = async () => {
    if (!window.vuaMail?.getCalendarEvents) return
    const [evList, feedList] = await Promise.all([
      window.vuaMail.getCalendarEvents(activeAccountId),
      window.vuaMail.getCalendarFeeds ? window.vuaMail.getCalendarFeeds() : Promise.resolve([]),
    ])
    setEvents(evList)
    setFeeds(feedList)
    setSelectedEventId((prev) =>
      prev && evList.some((e) => e.id === prev) ? prev : evList[0]?.id || null,
    )
  }

  useEffect(() => {
    void loadAll()
  }, [activeAccountId, refreshTick])

  const selectedEvent = events.find((e) => e.id === selectedEventId) || null
  const today = useMemo(() => new Date(), [])

  const openNewEventModal = (baseDate?: Date) => {
    const d = baseDate || currentDate
    setEditingId(null)
    setEvTitle('')
    setEvDate(toLocalDateInput(d))
    setEvStartTime('09:00')
    setEvEndTime('10:00')
    setEvLocation('')
    setEvMeetingUrl('')
    setEvAttendees('')
    setEvOptionalAttendees('')
    setEvCategory('work')
    setEvDescription('')
    setEvRecurrenceFreq('NONE')
    setEvRecurrenceInterval(1)
    setEvRecurrenceCount(0)
    setEvReminderMinutes(15)
    setEditorOpen(true)
  }

  const openEditEventModal = (ev: CalendarEvent) => {
    const start = new Date(ev.startIso)
    const end = new Date(ev.endIso)
    const parsedRec = parseRruleToControls(ev.recurrenceRule)
    setEditingId(ev.id)
    setEvTitle(ev.title)
    setEvDate(toLocalDateInput(start))
    setEvStartTime(toLocalTimeInput(start))
    setEvEndTime(toLocalTimeInput(end))
    setEvLocation(ev.location || '')
    setEvMeetingUrl(ev.meetingUrl || '')
    setEvAttendees((ev.attendees || []).join(', '))
    setEvOptionalAttendees((ev.optionalAttendees || []).join(', '))
    setEvCategory(ev.category || 'work')
    setEvDescription(ev.description || '')
    setEvRecurrenceFreq(parsedRec.freq)
    setEvRecurrenceInterval(parsedRec.interval)
    setEvRecurrenceCount(parsedRec.count)
    setEvReminderMinutes(typeof ev.reminderMinutes === 'number' ? ev.reminderMinutes : 15)
    setEditorOpen(true)
  }

  const handleSaveEvent = async (sendInvite: boolean) => {
    if (!evTitle.trim() || !window.vuaMail?.upsertCalendarEvent) return
    const startDate = new Date(`${evDate}T${evStartTime || '09:00'}:00`)
    const endDate = new Date(`${evDate}T${evEndTime || '10:00'}:00`)
    if (endDate <= startDate) {
      endDate.setTime(startDate.getTime() + 60 * 60 * 1000)
    }
    const attendeeList = evAttendees
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'))
    const optionalList = evOptionalAttendees
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'))
    const activeAcc =
      accounts.find((a) => a.id === activeAccountId) ||
      accounts.find((a) => a.isDefault) ||
      accounts[0]

    const existingEv = editingId ? events.find((e) => e.id === editingId) : undefined
    const recurrenceRule = buildRruleFromControls(
      evRecurrenceFreq,
      evRecurrenceInterval,
      evRecurrenceCount,
    )

    const saved = await window.vuaMail.upsertCalendarEvent({
      id: editingId || undefined,
      accountId: activeAcc?.id,
      title: evTitle.trim(),
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
      location: evLocation.trim() || undefined,
      meetingUrl: evMeetingUrl.trim() || undefined,
      organizer: activeAcc?.email,
      attendees: attendeeList.length > 0 ? attendeeList : undefined,
      optionalAttendees: optionalList.length > 0 ? optionalList : undefined,
      attendeeStatuses: existingEv?.attendeeStatuses,
      sequence: existingEv ? (existingEv.sequence || 0) + (sendInvite ? 1 : 0) : 0,
      meetingStatus: existingEv?.meetingStatus || 'confirmed',
      recurrenceRule,
      exceptionDates: existingEv?.exceptionDates,
      reminderMinutes: evReminderMinutes >= 0 ? evReminderMinutes : undefined,
      reminderDismissed: false,
      category: evCategory,
      description: evDescription.trim() || undefined,
    })
    await loadAll()
    setSelectedEventId(saved.id)
    setEditorOpen(false)

    const allInvitees = [...attendeeList, ...optionalList]
    if (sendInvite && allInvitees.length > 0) {
      if (window.vuaMail?.sendMeetingAction) {
        setSendingMeetingAction(true)
        try {
          const res = await window.vuaMail.sendMeetingAction({
            eventId: saved.id,
            action: 'request',
          })
          await loadAll()
          if (res.ok) {
            setStatusMsg(
              `Đã gửi lời mời iTIP (.ics) tới ${res.sentCount || allInvitees.length} khách mời.`,
            )
            return
          }
        } catch {
          // Fallback mở khung soạn thư đính kèm .ics
        } finally {
          setSendingMeetingAction(false)
        }
      }
      if (onSendInviteEmail) {
        const icsContent = buildIcsString(saved)
        const icsBase64 = btoa(unescape(encodeURIComponent(icsContent)))
        onSendInviteEmail({
          to: allInvitees,
          subject: `${editingId ? 'Cập nhật lịch họp' : 'Lời mời họp'}: ${saved.title}`,
          bodyHtml: `<p>Kính mời tham dự cuộc họp <strong>${saved.title}</strong>.</p><p>Thời gian: ${startDate.toLocaleString('vi-VN')} – ${endDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>${saved.location ? `<p>Địa điểm: ${saved.location}</p>` : ''}${saved.meetingUrl ? `<p>Liên kết họp: <a href="${saved.meetingUrl}">${saved.meetingUrl}</a></p>` : ''}${saved.description ? `<p>${saved.description}</p>` : ''}`,
          attachments: [
            {
              id: `ics_${Date.now()}`,
              filename: 'invite.ics',
              mimeType: 'text/calendar; method=REQUEST',
              sizeBytes: icsContent.length,
              contentBase64: icsBase64,
            },
          ],
        })
        setStatusMsg(`Đã lưu sự kiện và mở khung gửi lời mời .ics tới ${allInvitees.length} người.`)
      }
    } else {
      setStatusMsg(`Đã lưu sự kiện "${saved.title}".`)
    }
  }

  const handleMeetingAction = async (ev: CalendarEvent, action: 'request' | 'cancel') => {
    if (!window.vuaMail?.sendMeetingAction) return
    setSendingMeetingAction(true)
    try {
      const res = await window.vuaMail.sendMeetingAction({
        eventId: ev.id,
        action,
      })
      await loadAll()
      setStatusMsg(
        res.ok
          ? action === 'cancel'
            ? `Đã huỷ cuộc họp "${ev.title}" và gửi thông báo METHOD:CANCEL tới khách mời.`
            : `Đã gửi cập nhật lịch họp "${ev.title}" (SEQUENCE ${(ev.sequence || 0) + 1}).`
          : `Không thể gửi thông báo lịch: ${res.error || 'Chưa cấu hình tài khoản gửi thư'}`,
      )
    } finally {
      setSendingMeetingAction(false)
    }
  }

  const handleSkipSingleOccurrence = async (ev: CalendarEvent, occIso: string) => {
    if (!window.vuaMail?.upsertCalendarEvent) return
    const nextExceptions = Array.from(new Set([...(ev.exceptionDates || []), occIso]))
    await window.vuaMail.upsertCalendarEvent({
      ...ev,
      exceptionDates: nextExceptions,
    })
    setSelectedOccurrenceIso(null)
    await loadAll()
    setStatusMsg(`Đã bỏ qua buổi họp ngày ${new Date(occIso).toLocaleDateString('vi-VN')} trong chuỗi lặp.`)
  }

  const handleDeleteEvent = async (id: string) => {
    if (window.vuaMail?.deleteCalendarEvent) {
      await window.vuaMail.deleteCalendarEvent(id)
    }
    await loadAll()
  }

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!feedUrl.trim() || !window.vuaMail?.addCalendarFeed) return
    setSyncingFeeds(true)
    try {
      const res = await window.vuaMail.addCalendarFeed({
        name: feedName.trim() || 'Lịch iCal đăng ký',
        url: feedUrl.trim(),
        accountId: activeAccountId !== 'all_accounts' ? activeAccountId : undefined,
      })
      setFeedName('')
      setFeedUrl('')
      setFeedModalOpen(false)
      await loadAll()
      setStatusMsg(
        res.error
          ? `Đã thêm lịch nhưng đồng bộ lỗi: ${res.error}`
          : `Đã đăng ký lịch và nhập ${res.importedCount} sự kiện.`,
      )
    } finally {
      setSyncingFeeds(false)
    }
  }

  const handleSyncFeeds = async () => {
    if (!window.vuaMail?.syncCalendarFeeds) return
    setSyncingFeeds(true)
    try {
      const res = await window.vuaMail.syncCalendarFeeds()
      await loadAll()
      setStatusMsg(
        res.errors.length > 0
          ? `Đồng bộ ${res.syncedCount} sự kiện (lỗi: ${res.errors[0]})`
          : `Đã đồng bộ xong ${res.syncedCount} sự kiện từ các nguồn lịch iCal.`,
      )
    } finally {
      setSyncingFeeds(false)
    }
  }

  const handleImportIcsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !window.vuaMail?.importIcsText) return
    const text = await file.text()
    const imported = await window.vuaMail.importIcsText(text, {
      accountId: activeAccountId !== 'all_accounts' ? activeAccountId : undefined,
      calendarName: file.name.replace(/\.ics$/i, ''),
    })
    await loadAll()
    setStatusMsg(`Đã nhập ${imported.length} sự kiện từ tệp ${file.name}.`)
    e.target.value = ''
  }

  // Lưới tháng chính xác (bắt đầu từ Thứ 2, 42 ô = 6 tuần)
  const monthGridDays = useMemo(() => {
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()
    const firstOfMonth = new Date(year, month, 1)
    const dow = firstOfMonth.getDay() // 0=CN..6=T7
    const offset = dow === 0 ? 6 : dow - 1 // T2 = 0
    const start = new Date(year, month, 1 - offset)
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [currentDate])

  const weekDays = useMemo(() => {
    const d = new Date(currentDate)
    const day = d.getDay()
    const diff = d.getDate() - day + (day === 0 ? -6 : 1)
    const monday = new Date(d.getFullYear(), d.getMonth(), diff)
    return Array.from({ length: 7 }, (_, i) => {
      const w = new Date(monday)
      w.setDate(monday.getDate() + i)
      return w
    })
  }, [currentDate])

  // Mở rộng sự kiện lặp lại (RRULE) cho toàn bộ khung thời gian đang xem (E2)
  const visibleEvents = useMemo(() => {
    const start = new Date(monthGridDays[0])
    start.setHours(0, 0, 0, 0)
    const end = new Date(monthGridDays[monthGridDays.length - 1])
    end.setHours(23, 59, 59, 999)
    return expandCalendarEvents(events, start, end)
  }, [events, monthGridDays])

  const handlePrev = () => {
    const d = new Date(currentDate)
    if (viewMode === 'month') d.setMonth(d.getMonth() - 1)
    else if (viewMode === 'week') d.setDate(d.getDate() - 7)
    else d.setDate(d.getDate() - 1)
    setCurrentDate(d)
  }

  const handleNext = () => {
    const d = new Date(currentDate)
    if (viewMode === 'month') d.setMonth(d.getMonth() + 1)
    else if (viewMode === 'week') d.setDate(d.getDate() + 7)
    else d.setDate(d.getDate() + 1)
    setCurrentDate(d)
  }

  const categoryColor = (cat?: string) =>
    cat === 'important'
      ? { bg: 'var(--mail-cat-red-soft)', fg: 'var(--mail-cat-red)' }
      : cat === 'personal'
        ? { bg: 'var(--mail-cat-green-soft)', fg: 'var(--mail-cat-green)' }
        : { bg: 'var(--mail-primary-blue-soft)', fg: 'var(--mail-primary-blue)' }

  const formattedMonthYear = `Tháng ${currentDate.getMonth() + 1}, ${currentDate.getFullYear()}`

  return (
    <div
      style={{
        display: 'flex',
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        height: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--surface)',
      }}
    >
      {/* Hidden ICS file picker */}
      <input
        ref={icsFileInputRef}
        type="file"
        accept=".ics,text/calendar"
        style={{ display: 'none' }}
        onChange={handleImportIcsFile}
      />

      {/* Sidebar */}
      <div
        style={{
          width: '235px',
          borderRight: '1px solid var(--border)',
          backgroundColor: 'var(--surface-subtle)',
          display: 'flex',
          flexDirection: 'column',
          padding: '14px 12px',
          gap: '12px',
          flexShrink: 0,
          overflowY: 'auto',
        }}
      >
        <button
          type="button"
          onClick={() => openNewEventModal()}
          style={{
            backgroundColor: 'var(--mail-primary-blue)',
            color: 'var(--surface)',
            border: 'none',
            borderRadius: '6px',
            padding: '9px 12px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
          }}
        >
          <IconPlus size={15} />
          <span>Sự kiện mới</span>
        </button>

        {/* Mini Calendar thật */}
        <div
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '10px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text)', marginBottom: '8px', textAlign: 'center' }}>
            {formattedMonthYear}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '2px',
              textAlign: 'center',
              fontSize: '10px',
              color: 'var(--text-muted)',
              marginBottom: '4px',
            }}
          >
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '2px',
              textAlign: 'center',
              fontSize: '11px',
            }}
          >
            {monthGridDays.map((day, idx) => {
              const inMonth = day.getMonth() === currentDate.getMonth()
              const isTodayCell = isSameLocalDay(day, today)
              const isSelectedDay = isSameLocalDay(day, currentDate)
              return (
                <div
                  key={idx}
                  onClick={() => setCurrentDate(new Date(day))}
                  style={{
                    padding: '3px 0',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    backgroundColor: isTodayCell
                      ? 'var(--mail-primary-blue)'
                      : isSelectedDay
                        ? 'var(--mail-primary-blue-soft)'
                        : 'transparent',
                    color: isTodayCell
                      ? 'var(--surface)'
                      : inMonth
                        ? 'var(--text)'
                        : 'var(--text-muted)',
                    fontWeight: isTodayCell || isSelectedDay ? 700 : 400,
                  }}
                >
                  {day.getDate()}
                </div>
              )
            })}
          </div>
        </div>

        {/* Lịch đăng ký iCal & Nhập .ics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Nguồn lịch iCal (.ics)
            </span>
            <button
              type="button"
              onClick={handleSyncFeeds}
              disabled={syncingFeeds}
              title="Đồng bộ các lịch đăng ký"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--mail-primary-blue)' }}
            >
              <IconRefresh size={13} />
            </button>
          </div>
          {feeds.map((f) => (
            <div
              key={f.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '5px 8px',
                borderRadius: '5px',
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--border)',
                fontSize: '12px',
                color: 'var(--text)',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
              <button
                type="button"
                onClick={async () => {
                  if (window.vuaMail?.removeCalendarFeed) {
                    await window.vuaMail.removeCalendarFeed(f.id)
                    await loadAll()
                  }
                }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <IconTrash size={12} />
              </button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setFeedModalOpen(true)}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: '5px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '11.5px',
                cursor: 'pointer',
              }}
            >
              + Link iCal
            </button>
            <button
              type="button"
              onClick={() => icsFileInputRef.current?.click()}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: '5px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '11.5px',
                cursor: 'pointer',
              }}
            >
              Nhập .ics
            </button>
          </div>
          <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={() => void handleSyncCalDav()}
              disabled={syncingCalDav}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: '5px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '11.5px',
                cursor: 'pointer',
              }}
              title="Đồng bộ 2 chiều với máy chủ CalDAV (Nextcloud / iCloud / Fastmail)"
            >
              {syncingCalDav ? 'Đang đồng bộ...' : 'Đồng bộ CalDAV'}
            </button>
            <button
              type="button"
              onClick={() => setShowFreeBusy((v) => !v)}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: '5px',
                border: showFreeBusy ? '1px solid var(--accent)' : '1px solid var(--border)',
                backgroundColor: showFreeBusy ? 'var(--accent-soft)' : 'var(--surface)',
                color: showFreeBusy ? 'var(--accent)' : 'var(--text)',
                fontSize: '11.5px',
                fontWeight: showFreeBusy ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              Giờ trống
            </button>
          </div>
          {showFreeBusy && (
            <div
              style={{
                marginTop: '6px',
                padding: '8px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Khung giờ ({currentDate.toLocaleDateString('vi-VN')})
              </div>
              {todayFreeBusySlots.map((slot) => (
                <div
                  key={slot.startIso}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '11px',
                    padding: '2px 5px',
                    borderRadius: '4px',
                    backgroundColor:
                      slot.status === 'busy'
                        ? 'var(--mail-warning-bg)'
                        : 'var(--mail-cat-green-soft)',
                    color:
                      slot.status === 'busy' ? 'var(--mail-warning)' : 'var(--mail-cat-green)',
                  }}
                  title={slot.conflictTitles.join(', ') || 'Khung giờ rảnh'}
                >
                  <span>
                    {slot.label}
                    {slot.secondaryLabel ? ` (${slot.secondaryLabel})` : ''}
                  </span>
                  <span>{slot.status === 'busy' ? 'Bận' : 'Rảnh'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Calendar Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, borderRight: '1px solid var(--border)' }}>
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setCurrentDate(new Date())}
              style={{
                padding: '5px 10px',
                borderRadius: '5px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={handlePrev}
              style={{ padding: '5px 9px', borderRadius: '5px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' }}
            >
              ‹
            </button>
            <button
              type="button"
              onClick={handleNext}
              style={{ padding: '5px 9px', borderRadius: '5px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' }}
            >
              ›
            </button>
            <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)', marginLeft: '4px' }}>
              {viewMode === 'day'
                ? currentDate.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
                : formattedMonthYear}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--surface-subtle)', padding: '3px', borderRadius: '6px' }}>
            {(['month', 'week', 'day'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  fontSize: '12px',
                  fontWeight: viewMode === m ? 600 : 400,
                  cursor: 'pointer',
                  backgroundColor: viewMode === m ? 'var(--surface)' : 'transparent',
                  color: viewMode === m ? 'var(--mail-primary-blue)' : 'var(--text-secondary)',
                }}
              >
                {m === 'month' ? 'Tháng' : m === 'week' ? 'Tuần' : 'Ngày'}
              </button>
            ))}
          </div>
        </div>

        {statusMsg && (
          <div
            style={{
              padding: '6px 16px',
              backgroundColor: 'var(--mail-primary-blue-soft)',
              color: 'var(--mail-primary-blue)',
              fontSize: '12px',
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 600 }}
            >
              Đóng
            </button>
          </div>
        )}

        {/* Month View */}
        {viewMode === 'month' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                borderBottom: '1px solid var(--border)',
                backgroundColor: 'var(--surface-subtle)',
                fontSize: '11.5px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                textAlign: 'center',
                padding: '6px 0',
              }}
            >
              {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div
              style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gridTemplateRows: 'repeat(6, 1fr)',
                minHeight: 0,
              }}
            >
              {monthGridDays.map((day, idx) => {
                const dayEvents = visibleEvents.filter((ev) => isSameLocalDay(new Date(ev.startIso), day))
                const inMonth = day.getMonth() === currentDate.getMonth()
                const isTodayCell = isSameLocalDay(day, today)
                return (
                  <div
                    key={idx}
                    onDoubleClick={() => openNewEventModal(day)}
                    style={{
                      borderRight: '1px solid var(--border)',
                      borderBottom: '1px solid var(--border)',
                      padding: '4px 6px',
                      overflowY: 'auto',
                      backgroundColor: inMonth ? 'var(--surface)' : 'var(--surface-subtle)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11.5px',
                        fontWeight: isTodayCell ? 700 : 500,
                        color: isTodayCell ? 'var(--surface)' : inMonth ? 'var(--text)' : 'var(--text-muted)',
                        backgroundColor: isTodayCell ? 'var(--mail-primary-blue)' : 'transparent',
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '4px',
                      }}
                    >
                      {day.getDate()}
                    </div>
                    {dayEvents.map((ev) => {
                      const c = categoryColor(ev.category)
                      const isCancelled = ev.meetingStatus === 'cancelled'
                      return (
                        <div
                          key={`${ev.id}_${ev.startIso}`}
                          onClick={() => {
                            setSelectedEventId(ev.id)
                            setSelectedOccurrenceIso(ev.recurrenceRule ? ev.startIso : null)
                          }}
                          style={{
                            fontSize: '11px',
                            padding: '2px 5px',
                            borderRadius: '4px',
                            marginBottom: '2px',
                            cursor: 'pointer',
                            backgroundColor: c.bg,
                            color: c.fg,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            textDecoration: isCancelled ? 'line-through' : 'none',
                            opacity: isCancelled ? 0.6 : 1,
                            outline: selectedEventId === ev.id ? `1.5px solid ${c.fg}` : 'none',
                          }}
                        >
                          {ev.recurrenceRule ? '↻ ' : ''}
                          {toLocalTimeInput(new Date(ev.startIso))} {ev.title}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Week / Day View */}
        {(viewMode === 'week' || viewMode === 'day') && (
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {(() => {
              const cols = viewMode === 'week' ? weekDays : [currentDate]
              return (
                <div style={{ display: 'grid', gridTemplateColumns: `64px repeat(${cols.length}, 1fr)` }}>
                  <div style={{ borderBottom: '1px solid var(--border)' }} />
                  {cols.map((d, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '8px',
                        textAlign: 'center',
                        borderBottom: '1px solid var(--border)',
                        borderLeft: '1px solid var(--border)',
                        fontSize: '12px',
                        fontWeight: isSameLocalDay(d, today) ? 700 : 500,
                        color: isSameLocalDay(d, today) ? 'var(--mail-primary-blue)' : 'var(--text)',
                      }}
                    >
                      {d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                    </div>
                  ))}
                  {HOURS.map((h) => (
                    <React.Fragment key={h}>
                      <div
                        style={{
                          padding: '6px 8px',
                          fontSize: '11px',
                          color: 'var(--text-muted)',
                          borderBottom: '1px solid var(--border)',
                          textAlign: 'right',
                        }}
                      >
                        <div>{String(h).padStart(2, '0')}:00</div>
                        {secondaryTimeZone && (() => {
                          const refDate = new Date(currentDate)
                          refDate.setHours(h, 0, 0, 0)
                          return (
                            <div style={{ fontSize: '9.5px', opacity: 0.78 }}>
                              {formatHourInTimezone(refDate, secondaryTimeZone)}
                            </div>
                          )
                        })()}
                      </div>
                      {cols.map((d, ci) => {
                        const slotEvents = visibleEvents.filter((ev) => {
                          const s = new Date(ev.startIso)
                          return isSameLocalDay(s, d) && s.getHours() === h
                        })
                        return (
                          <div
                            key={ci}
                            onDoubleClick={() => {
                              const copy = new Date(d)
                              copy.setHours(h, 0, 0, 0)
                              openNewEventModal(copy)
                            }}
                            style={{
                              minHeight: '44px',
                              padding: '2px 4px',
                              borderLeft: '1px solid var(--border)',
                              borderBottom: '1px solid var(--border)',
                            }}
                          >
                            {slotEvents.map((ev) => {
                              const c = categoryColor(ev.category)
                              return (
                                <div
                                  key={`${ev.id}_${ev.startIso}`}
                                  onClick={() => {
                                    setSelectedEventId(ev.id)
                                    setSelectedOccurrenceIso(ev.recurrenceRule ? ev.startIso : null)
                                  }}
                                  style={{
                                    fontSize: '11px',
                                    padding: '3px 6px',
                                    borderRadius: '4px',
                                    backgroundColor: c.bg,
                                    color: c.fg,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    marginBottom: '2px',
                                    textDecoration: ev.meetingStatus === 'cancelled' ? 'line-through' : 'none',
                                  }}
                                >
                                  {ev.recurrenceRule ? '↻ ' : ''}
                                  {ev.title}
                                </div>
                              )
                            })}
                          </div>
                        )
                      })}
                    </React.Fragment>
                  ))}
                </div>
              )
            })()}
          </div>
        )}
      </div>

      {/* Right Event Detail Pane */}
      <div
        style={{
          width: '300px',
          padding: '16px',
          backgroundColor: 'var(--surface-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          flexShrink: 0,
          overflowY: 'auto',
        }}
      >
        {selectedEvent ? (
          <>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>
              {selectedEvent.title}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              <IconClock size={14} />
              <span>
                {new Date(selectedEvent.startIso).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                –{' '}
                {new Date(selectedEvent.endIso).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            {selectedEvent.location && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                <IconMapPin size={14} />
                <span>{selectedEvent.location}</span>
              </div>
            )}
            {selectedEvent.meetingUrl && (
              <a
                href={selectedEvent.meetingUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--mail-primary-blue-soft)',
                  color: 'var(--mail-primary-blue)',
                  fontWeight: 600,
                  fontSize: '12.5px',
                  textDecoration: 'none',
                }}
              >
                <IconLink size={14} />
                <span>Tham gia cuộc họp trực tuyến</span>
              </a>
            )}
            {selectedEvent.meetingStatus === 'cancelled' && (
              <div
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--mail-cat-red-soft)',
                  color: 'var(--mail-cat-red)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Cuộc họp này đã bị huỷ (METHOD:CANCEL)
              </div>
            )}
            {selectedEvent.recurrenceRule && (
              <div style={{ fontSize: '12px', color: 'var(--mail-primary-blue)', fontWeight: 600 }}>
                ↻ Chuỗi lặp lại: {selectedEvent.recurrenceRule}
              </div>
            )}
            {typeof selectedEvent.reminderMinutes === 'number' && (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                🔔 Nhắc trước {selectedEvent.reminderMinutes} phút
              </div>
            )}
            {((selectedEvent.attendees && selectedEvent.attendees.length > 0) ||
              (selectedEvent.optionalAttendees && selectedEvent.optionalAttendees.length > 0)) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text)' }}>Theo dõi phản hồi (RSVP):</strong>
                {[
                  ...(selectedEvent.attendees || []).map((email) => ({ email, opt: false })),
                  ...(selectedEvent.optionalAttendees || []).map((email) => ({ email, opt: true })),
                ].map(({ email, opt }) => {
                  const st = selectedEvent.attendeeStatuses?.[email.toLowerCase()] || 'needs_action'
                  const meta = RSVP_LABEL[st] || RSVP_LABEL.needs_action
                  return (
                    <div
                      key={`${email}-${opt ? 'opt' : 'req'}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        padding: '4px 6px',
                        borderRadius: '5px',
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {email} {opt ? '(Tùy chọn)' : ''}
                      </span>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '10px',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          backgroundColor: meta.bg,
                          color: meta.fg,
                          flexShrink: 0,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
            {selectedEvent.description && (
              <div
                style={{
                  padding: '10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                  fontSize: '12.5px',
                  color: 'var(--text)',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {selectedEvent.description}
              </div>
            )}
            {selectedEvent.sourceEmailId && onOpenEmail && (
              <button
                type="button"
                onClick={() => onOpenEmail(selectedEvent.sourceEmailId!)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--mail-primary-blue)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--mail-primary-blue)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <IconMail size={13} />
                <span>Mở email lời mời gốc</span>
              </button>
            )}
            {selectedEvent.recurrenceRule && selectedOccurrenceIso && (
              <button
                type="button"
                onClick={() => void handleSkipSingleOccurrence(selectedEvent, selectedOccurrenceIso)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                Bỏ qua buổi ngày {new Date(selectedOccurrenceIso).toLocaleDateString('vi-VN')}
              </button>
            )}
            {((selectedEvent.attendees && selectedEvent.attendees.length > 0) ||
              (selectedEvent.optionalAttendees && selectedEvent.optionalAttendees.length > 0)) &&
              selectedEvent.meetingStatus !== 'cancelled' && (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    disabled={sendingMeetingAction}
                    onClick={() => void handleMeetingAction(selectedEvent, 'request')}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid var(--mail-primary-blue)',
                      backgroundColor: 'var(--mail-primary-blue-soft)',
                      color: 'var(--mail-primary-blue)',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Gửi cập nhật .ics
                  </button>
                  <button
                    type="button"
                    disabled={sendingMeetingAction}
                    onClick={() => void handleMeetingAction(selectedEvent, 'cancel')}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid var(--mail-cat-red)',
                      backgroundColor: 'var(--mail-cat-red-soft)',
                      color: 'var(--mail-cat-red)',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Huỷ họp & Báo khách
                  </button>
                </div>
              )}
            <div style={{ marginTop: 'auto', display: 'flex', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() => openEditEventModal(selectedEvent)}
                style={{
                  flex: 1,
                  padding: '7px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Chỉnh sửa
              </button>
              <button
                type="button"
                onClick={() => handleDeleteEvent(selectedEvent.id)}
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--mail-cat-red)',
                  backgroundColor: 'var(--mail-cat-red-soft)',
                  color: 'var(--mail-cat-red)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Xoá
              </button>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: '13px', margin: 'auto', textAlign: 'center' }}>
            <IconCalendar size={28} />
            <div style={{ marginTop: '8px' }}>
              Chưa có sự kiện nào được chọn. Bấm "Sự kiện mới" hoặc nhấp đúp vào ngày trên lịch để tạo.
            </div>
          </div>
        )}
      </div>

      {/* Modal tạo/sửa sự kiện */}
      {editorOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--modal-backdrop, rgba(0,0,0,0.35))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
          }}
        >
          <div
            style={{
              width: '480px',
              maxWidth: '94vw',
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              padding: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>
              {editingId ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện lịch mới'}
            </div>
            <input
              type="text"
              placeholder="Tiêu đề cuộc họp / sự kiện *"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '13px' }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: '8px' }}>
              <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} />
              <input type="time" value={evStartTime} onChange={(e) => setEvStartTime(e.target.value)} style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} />
              <input type="time" value={evEndTime} onChange={(e) => setEvEndTime(e.target.value)} style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <input type="text" placeholder="Địa điểm" value={evLocation} onChange={(e) => setEvLocation(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
              <select value={evCategory} onChange={(e) => setEvCategory(e.target.value as any)} style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }}>
                <option value="work">Công việc</option>
                <option value="important">Quan trọng</option>
                <option value="personal">Cá nhân</option>
              </select>
            </div>
            <input type="url" placeholder="Link họp trực tuyến (Google Meet / Teams / Zoom)" value={evMeetingUrl} onChange={(e) => setEvMeetingUrl(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <input type="text" placeholder="Khách mời bắt buộc (ngăn cách dấu phẩy)" value={evAttendees} onChange={(e) => setEvAttendees(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <input type="text" placeholder="Khách mời tùy chọn (Optional, ngăn cách dấu phẩy)" value={evOptionalAttendees} onChange={(e) => setEvOptionalAttendees(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 0.9fr 1.1fr', gap: '6px' }}>
              <select value={evRecurrenceFreq} onChange={(e) => setEvRecurrenceFreq(e.target.value)} style={{ padding: '7px 6px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} aria-label="Tần suất lặp">
                <option value="NONE">Không lặp lại</option>
                <option value="DAILY">Lặp hàng ngày</option>
                <option value="WEEKLY">Lặp hàng tuần</option>
                <option value="MONTHLY">Lặp hàng tháng</option>
                <option value="YEARLY">Lặp hàng năm</option>
              </select>
              <input type="number" min={1} max={30} disabled={evRecurrenceFreq === 'NONE'} value={evRecurrenceInterval} onChange={(e) => setEvRecurrenceInterval(Math.max(1, Number(e.target.value) || 1))} placeholder="Mỗi N" title="Khoảng cách lặp (Interval)" style={{ padding: '7px 6px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} />
              <input type="number" min={0} max={200} disabled={evRecurrenceFreq === 'NONE'} value={evRecurrenceCount} onChange={(e) => setEvRecurrenceCount(Math.max(0, Number(e.target.value) || 0))} placeholder="Số lần (0=∞)" title="Số lần lặp (0 = không giới hạn)" style={{ padding: '7px 6px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} />
              <select value={evReminderMinutes} onChange={(e) => setEvReminderMinutes(Number(e.target.value))} style={{ padding: '7px 6px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12px' }} aria-label="Nhắc lịch">
                <option value={-1}>Không nhắc lịch</option>
                <option value={0}>Nhắc đúng giờ</option>
                <option value={5}>Nhắc trước 5 phút</option>
                <option value={15}>Nhắc trước 15 phút</option>
                <option value={30}>Nhắc trước 30 phút</option>
                <option value={60}>Nhắc trước 1 giờ</option>
                <option value={1440}>Nhắc trước 1 ngày</option>
              </select>
            </div>
            <textarea rows={3} placeholder="Nội dung / chương trình họp..." value={evDescription} onChange={(e) => setEvDescription(e.target.value)} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <button type="button" onClick={() => setEditorOpen(false)} style={{ padding: '7px 12px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px', cursor: 'pointer' }}>
                Huỷ
              </button>
              <button type="button" disabled={!evTitle.trim()} onClick={() => handleSaveEvent(false)} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', backgroundColor: 'var(--mail-primary-blue)', color: 'var(--surface)', fontWeight: 600, fontSize: '12.5px', cursor: 'pointer' }}>
                Lưu sự kiện
              </button>
              {(evAttendees.includes('@') || evOptionalAttendees.includes('@')) && (
                <button type="button" disabled={!evTitle.trim() || sendingMeetingAction} onClick={() => handleSaveEvent(true)} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', backgroundColor: 'var(--mail-cat-green)', color: 'var(--surface)', fontWeight: 600, fontSize: '12.5px', cursor: 'pointer' }}>
                  {editingId ? 'Lưu & Gửi cập nhật .ics' : 'Lưu & Gửi lời mời .ics'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal đăng ký nguồn iCal */}
      {feedModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--modal-backdrop, rgba(0,0,0,0.35))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
          }}
        >
          <form
            onSubmit={handleAddFeed}
            style={{
              width: '440px',
              maxWidth: '94vw',
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              padding: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>
              Đăng ký lịch từ URL iCal (.ics)
            </div>
            <input type="text" placeholder="Tên lịch (VD: Lịch Google công việc)" value={feedName} onChange={(e) => setFeedName(e.target.value)} style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <input type="url" required placeholder="https://calendar.google.com/calendar/ical/.../basic.ics" value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px' }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button type="button" onClick={() => setFeedModalOpen(false)} style={{ padding: '7px 12px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '12.5px', cursor: 'pointer' }}>
                Huỷ
              </button>
              <button type="submit" disabled={syncingFeeds} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', backgroundColor: 'var(--mail-primary-blue)', color: 'var(--surface)', fontWeight: 600, fontSize: '12.5px', cursor: 'pointer' }}>
                {syncingFeeds ? 'Đang tải...' : 'Đăng ký & Đồng bộ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
