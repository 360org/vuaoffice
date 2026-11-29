/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  loadAiTokenUsage,
  recordAiTokenUsage,
  resetAiTokenUsage,
} from '../src/main/ai-token-tracker'
import type { AiTokenUsageStats, DailyAiTokenUsage } from '../src/shared/home-api'

describe('AI Token Usage & Chart Tracker Suite', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-usage-test-'))
  const testFile = join(tmpDir, 'ai-token-usage.json')

  it('case 1: starts with empty stats and generates recent 7 days continuous timeline', () => {
    const stats = loadAiTokenUsage(testFile)
    expect(stats.inputTokens).toBe(0)
    expect(stats.outputTokens).toBe(0)
    expect(stats.cachedTokens).toBe(0)
    expect(stats.totalTokens).toBe(0)
    expect(stats.requestsCount).toBe(0)
    expect(stats.estimatedCostUsd).toBe(0)
    expect(Array.isArray(stats.dailyUsage)).toBe(true)
    expect(stats.dailyUsage!.length).toBe(7)
  })

  it('case 2: records legacy cachedTokens field (backward compat)', () => {
    const updated = recordAiTokenUsage(
      { inputTokens: 10000, outputTokens: 2000, cachedTokens: 5000 },
      testFile,
    )
    expect(updated.inputTokens).toBe(10000)
    expect(updated.outputTokens).toBe(2000)
    expect(updated.cachedTokens).toBe(5000)
    expect(updated.totalTokens).toBe(12000)
    expect(updated.requestsCount).toBe(1)
    // Cost: (10000*3 + 2000*15 - 5000*2.7) / 1M = (30000+30000-13500)/1M = 0.0465 → 0.047
    expect(updated.estimatedCostUsd).toBeCloseTo(0.047, 3)
  })

  it('case 3: aggregates multiple calls into today record in dailyUsage', () => {
    const updated = recordAiTokenUsage(
      { inputTokens: 5000, outputTokens: 1000, cachedTokens: 2000 },
      testFile,
    )
    expect(updated.inputTokens).toBe(15000)
    expect(updated.outputTokens).toBe(3000)
    expect(updated.cachedTokens).toBe(7000)
    expect(updated.totalTokens).toBe(18000)
    expect(updated.requestsCount).toBe(2)

    const today = updated.dailyUsage![updated.dailyUsage!.length - 1]
    expect(today.totalTokens).toBe(18000)
    expect(today.requestsCount).toBe(2)
    expect(today.cachedTokens).toBe(7000)
  })

  it('case 4: resets usage stats cleanly and maintains 7 continuous timeline days', () => {
    const reset = resetAiTokenUsage(testFile)
    expect(reset.totalTokens).toBe(0)
    expect(reset.requestsCount).toBe(0)
    expect(reset.dailyUsage!.length).toBe(7)
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('case 5: accepts cacheReadTokens (AiTokenUsage field name)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-cache-test-'))
    const f = join(dir, 'ai-token-usage.json')
    const updated = recordAiTokenUsage(
      { inputTokens: 8000, outputTokens: 1500, cacheReadTokens: 6000 },
      f,
    )
    expect(updated.cachedTokens).toBe(6000)
    expect(updated.totalTokens).toBe(9500)
    // Cost: (8000*3 + 1500*15 - 6000*2.7) / 1M = (24000+22500-16200)/1M = 0.0303 → 0.030
    expect(updated.estimatedCostUsd).toBeCloseTo(0.030, 3)
    rmSync(dir, { recursive: true, force: true })
  })

  it('case 6: cacheReadTokens takes priority over cachedTokens when both present', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-priority-test-'))
    const f = join(dir, 'ai-token-usage.json')
    const updated = recordAiTokenUsage(
      { inputTokens: 5000, outputTokens: 500, cacheReadTokens: 3000, cachedTokens: 999 },
      f,
    )
    // cacheReadTokens wins
    expect(updated.cachedTokens).toBe(3000)
    rmSync(dir, { recursive: true, force: true })
  })

  it('case 7: cost discount is correct — cached tokens reduce cost', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-cost-test-'))
    const f1 = join(dir, 'no-cache.json')
    const f2 = join(dir, 'with-cache.json')
    const noCached = recordAiTokenUsage(
      { inputTokens: 10000, outputTokens: 1000 },
      f1,
    )
    const withCached = recordAiTokenUsage(
      { inputTokens: 10000, outputTokens: 1000, cacheReadTokens: 8000 },
      f2,
    )
    // cached version must be cheaper
    expect(withCached.estimatedCostUsd).toBeLessThan(noCached.estimatedCostUsd)
    rmSync(dir, { recursive: true, force: true })
  })

  it('case 8: zero cached tokens produces no negative cost adjustment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-zero-cache-'))
    const f = join(dir, 'ai-token-usage.json')
    const stats = recordAiTokenUsage(
      { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 0 },
      f,
    )
    // (1000*3 + 100*15 - 0) / 1M = 4500/1M = 0.0045 → 0.005
    expect(stats.estimatedCostUsd).toBeCloseTo(0.005, 3)
    expect(stats.cachedTokens).toBe(0)
    rmSync(dir, { recursive: true, force: true })
  })

  it('case 9: daily usage correctly tracks cacheReadTokens across days', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-daily-cache-'))
    const f = join(dir, 'ai-token-usage.json')
    recordAiTokenUsage({ inputTokens: 500, outputTokens: 100, cacheReadTokens: 400 }, f)
    const stats = recordAiTokenUsage({ inputTokens: 300, outputTokens: 50, cacheReadTokens: 200 }, f)
    const today = stats.dailyUsage![stats.dailyUsage!.length - 1]
    expect(today.cachedTokens).toBe(600)
    expect(stats.cachedTokens).toBe(600)
    rmSync(dir, { recursive: true, force: true })
  })

  it('case 10: handles undefined/NaN cached tokens gracefully', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vuaoffice-ai-nan-test-'))
    const f = join(dir, 'ai-token-usage.json')
    const stats = recordAiTokenUsage(
      { inputTokens: 1000, outputTokens: 200, cacheReadTokens: undefined },
      f,
    )
    expect(stats.cachedTokens).toBe(0)
    const stats2 = recordAiTokenUsage(
      { inputTokens: 500, outputTokens: 100, cacheReadTokens: NaN as any },
      f,
    )
    expect(stats2.cachedTokens).toBe(0)
    rmSync(dir, { recursive: true, force: true })
  })
})
