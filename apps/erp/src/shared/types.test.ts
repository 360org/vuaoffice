import { describe, it, expect } from 'vitest'
import { VUA_ERP_IPC } from './ipc-events'

describe('VUA_ERP_IPC', () => {
  it('defines all required IPC channels', () => {
    expect(VUA_ERP_IPC.GET_STATUS).toBe('vua-erp:get-status')
    expect(VUA_ERP_IPC.OPEN_BROWSER).toBe('vua-erp:open-browser')
    expect(VUA_ERP_IPC.RELOAD_INSTANCE).toBe('vua-erp:reload-instance')
    expect(VUA_ERP_IPC.SYNC_OFFLINE).toBe('vua-erp:sync-offline')
  })
})
