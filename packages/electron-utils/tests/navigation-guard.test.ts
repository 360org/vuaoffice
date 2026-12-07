import { EventEmitter } from 'node:events'
import type { App } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { installNavigationGuard } from '../src/navigation-guard'

class MockContents extends EventEmitter {
  private readonly kind: string
  private readonly currentUrl: string
  windowOpenHandler?: (details: { url: string }) => { action: string }

  constructor(kind: string, currentUrl: string) {
    super()
    this.kind = kind
    this.currentUrl = currentUrl
  }

  getType(): string {
    return this.kind
  }

  getURL(): string {
    return this.currentUrl
  }

  setWindowOpenHandler(handler: (details: { url: string }) => { action: string }): void {
    this.windowOpenHandler = handler
  }
}

function setupApp() {
  const app = new EventEmitter() as unknown as App & EventEmitter
  installNavigationGuard(app)
  return app
}

describe('installNavigationGuard', () => {
  it('blocks will-navigate on non-webview contents except same-URL reloads', () => {
    const app = setupApp()
    const contents = new MockContents('window', 'genoffice-app://erp/index.html')
    app.emit('web-contents-created', {}, contents)

    const crossNav = { url: 'https://evil.example/phish', preventDefault: vi.fn() }
    contents.emit('will-navigate', crossNav)
    expect(crossNav.preventDefault).toHaveBeenCalledTimes(1)

    const sameNav = { url: 'genoffice-app://erp/index.html', preventDefault: vi.fn() }
    contents.emit('will-navigate', sameNav)
    expect(sameNav.preventDefault).not.toHaveBeenCalled()
    expect(contents.windowOpenHandler?.({ url: 'https://example.com' })).toEqual({ action: 'deny' })
  })

  it('exempts webview guests from global will-navigate lockdown while keeping default-deny window open', () => {
    const app = setupApp()
    const guest = new MockContents('webview', 'https://vuahethong.net/odoo/sales/1534')
    app.emit('web-contents-created', {}, guest)

    const internalNav = {
      url: 'https://vuahethong.net/my/orders/1534?access_token=abc',
      preventDefault: vi.fn(),
    }
    guest.emit('will-navigate', internalNav)
    expect(internalNav.preventDefault).not.toHaveBeenCalled()
    expect(guest.windowOpenHandler?.({ url: 'https://example.com' })).toEqual({ action: 'deny' })
  })
})
