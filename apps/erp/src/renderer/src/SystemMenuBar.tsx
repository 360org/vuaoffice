import React, { useEffect, useRef, useState } from 'react'
import { useDismissablePopover } from '@genoffice/ui'
import { menuIconKey, type SystemMenuNode } from '../../shared/menus'
import { MenuIcon } from './menu-icons'

interface Props {
  apps: SystemMenuNode[]
  activeAppId?: number
  onOpen: (node: SystemMenuNode) => void
  /** bumped when the backend view takes focus, so open dropdowns close */
  dismissSignal: number
}

type OpenState = { key: string; left: number; top: number } | null

function Caret() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function MenuRow({ node, onPick }: { node: SystemMenuNode; onPick: (n: SystemMenuNode) => void }) {
  return (
    <button type="button" className="sm-item" onClick={() => onPick(node)}>
      <span className="sm-item-icon">
        <MenuIcon name={menuIconKey(node)} size={16} />
      </span>
      <span className="sm-item-label">{node.name}</span>
    </button>
  )
}

/** leaves of every depth under a group, in order — deeper levels are flattened, never dropped */
function leaves(node: SystemMenuNode): SystemMenuNode[] {
  return node.children.flatMap((c) => (c.children.length > 0 ? leaves(c) : [c]))
}

/**
 * Dropdown body: direct items first, then one titled column per group. Groups lay out in columns
 * (Office-style mega menu) so a long config menu stays readable instead of one endless list.
 */
function SubmenuPanel({ node, onPick }: { node: SystemMenuNode; onPick: (n: SystemMenuNode) => void }) {
  const direct = node.children.filter((c) => c.children.length === 0)
  const groups = node.children.filter((c) => c.children.length > 0)
  const cols = Math.min(3, (direct.length > 0 ? 1 : 0) + groups.length)
  return (
    <div className="sm-panel" style={{ gridTemplateColumns: `repeat(${Math.max(1, cols)}, minmax(220px, auto))` }}>
      {direct.length > 0 && (
        <section className="sm-group">
          {direct.map((item) => (
            <MenuRow key={item.id} node={item} onPick={onPick} />
          ))}
        </section>
      )}
      {groups.map((group) => (
        <section key={group.id} className="sm-group">
          <div className="sm-group-title">{group.name}</div>
          {leaves(group).map((item) => (
            <MenuRow key={item.id} node={item} onPick={onPick} />
          ))}
        </section>
      ))}
    </div>
  )
}

export function SystemMenuBar({ apps, activeAppId, onOpen, dismissSignal }: Props): React.ReactElement | null {
  const [open, setOpen] = useState<OpenState>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  useEffect(() => setOpen(null), [dismissSignal])

  useDismissablePopover(open !== null, () => setOpen(null), {
    inside: () => [rootRef.current, popRef.current],
    escape: true,
  })

  if (apps.length === 0) return null
  const activeApp = apps.find((a) => a.id === activeAppId)

  const toggle = (key: string, e: React.MouseEvent<HTMLElement>) => {
    if (open?.key === key) return setOpen(null)
    const r = e.currentTarget.getBoundingClientRect()
    setOpen({ key, left: r.left, top: r.bottom + 4 })
  }
  const pick = (node: SystemMenuNode) => {
    setOpen(null)
    onOpen(node)
  }
  const openSection = activeApp?.children.find((c) => `s-${c.id}` === open?.key)

  // app switching stays in the system's own apps menu (systray, right side) — no duplicate here
  if (!activeApp) return null
  return (
    <div className="sm-bar" ref={rootRef}>
      <nav className="sm-sections" aria-label={activeApp.name}>
        {activeApp.children.map((section) => {
          const hasSub = section.children.length > 0
          const active = open?.key === `s-${section.id}`
          return (
            <button
              key={section.id}
              type="button"
              className={`rb-big${active ? ' active' : ''}`}
              onClick={(e) => (hasSub ? toggle(`s-${section.id}`, e) : pick(section))}
            >
              <span className="rb-big-icon">
                <MenuIcon name={menuIconKey(section)} />
              </span>
              <span className="sm-label">
                {section.name}
                {hasSub && <Caret />}
              </span>
            </button>
          )
        })}
      </nav>

      {open && openSection && (
        <div ref={popRef} className="sm-popover" style={{ left: open.left, top: open.top }}>
          <SubmenuPanel node={openSection} onPick={pick} />
        </div>
      )}
    </div>
  )
}
