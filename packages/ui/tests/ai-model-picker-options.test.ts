import { describe, expect, it } from 'vitest'
import { AI_PROVIDERS, defaultAiSettings } from '@genoffice/ai-provider'
import {
  aiModelPickerGroups,
  aiModelPickerSelection,
  formatModelDisplayName,
  withAiModelSelection,
} from '../src/ai-model-picker-options'

const anthropicModels = AI_PROVIDERS.find((m) => m.id === 'anthropic')!.models

describe('aiModelPickerGroups', () => {
  it('always returns VuaAI Pro with default pack when using default settings', () => {
    expect(aiModelPickerGroups(defaultAiSettings(), false)).toEqual([
      { id: 'vuaaipro', label: 'VuaAI Pro', models: ['vuaai-daily'] },
    ])
  })

  it('keeps VuaAI Pro as the active picker group even when other vendor keys are present', () => {
    const settings = defaultAiSettings()
    settings.providers.anthropic = { apiKey: 'k', model: 'claude-next' }
    settings.providers.custom = { apiKey: '', model: 'llama', baseUrl: 'http://localhost:11434/v1' }
    const groups = aiModelPickerGroups(settings, true)
    expect(groups).toEqual([{ id: 'vuaaipro', label: 'VuaAI Pro', models: ['vuaai-daily'] }])
  })

  it('lists licensed server packs and filters out legacy hardcoded model names', () => {
    const settings = defaultAiSettings()
    settings.providers.vuaaipro = {
      ...settings.providers.vuaaipro,
      model: 'chau-le-ba/pack/premium',
      models: ['claude-3-5-sonnet', 'chau-le-ba/pack/pro', 'gpt-4o'],
    } as typeof settings.providers.vuaaipro & { models?: string[] }
    expect(aiModelPickerGroups(settings, false)).toEqual([
      {
        id: 'vuaaipro',
        label: 'VuaAI Pro',
        models: ['chau-le-ba/pack/premium', 'chau-le-ba/pack/pro'],
      },
    ])
  })

  it('formats pack display names concisely', () => {
    expect(formatModelDisplayName('chau-le-ba/pack/premium')).toBe('premium')
    expect(formatModelDisplayName('org/vuaai-daily')).toBe('vuaai-daily')
    expect(formatModelDisplayName('')).toBe('')
  })
})

describe('selection round trip', () => {
  it('switches provider and model in one write and reads back', () => {
    const settings = defaultAiSettings()
    settings.providers.anthropic = { apiKey: 'k', model: anthropicModels[0]! }
    const next = withAiModelSelection(settings, {
      provider: 'anthropic',
      model: anthropicModels[1]!,
    })
    expect(next.provider).toBe('anthropic')
    expect(next.providers.anthropic.apiKey).toBe('k')
    expect(aiModelPickerSelection(next)).toEqual({
      provider: 'anthropic',
      model: anthropicModels[1],
    })
    expect(settings.providers.anthropic.model).toBe(anthropicModels[0])
  })

  it('falls back to VuaAI Pro when the stored provider is unusable', () => {
    const settings = defaultAiSettings()
    settings.provider = 'anthropic'
    expect(aiModelPickerSelection(settings).provider).toBe('vuaaipro')
  })
})

describe('custom endpoints', () => {
  const settings = () => ({
    ...defaultAiSettings(),
    customEndpoints: [
      {
        id: 'a',
        name: 'Ollama',
        baseUrl: 'http://localhost:11434/v1',
        apiKey: '',
        model: 'llama3',
      },
      {
        id: 'b',
        name: '',
        baseUrl: 'https://gw.example.com/v1',
        apiKey: 'k',
        model: 'gpt-x',
        models: ['gpt-y'],
      },
      { id: 'c', name: 'Empty', baseUrl: '', apiKey: '', model: 'm' },
    ],
    customEndpoint: 'a',
  })

  it('picking a model on another endpoint activates that endpoint', () => {
    const start = { ...settings(), provider: 'custom' as const }
    expect(aiModelPickerSelection(start)).toEqual({
      provider: 'custom',
      endpoint: 'a',
      model: 'llama3',
    })
    const next = withAiModelSelection(start, { provider: 'custom', endpoint: 'b', model: 'gpt-y' })
    expect(aiModelPickerSelection(next)).toEqual({
      provider: 'custom',
      endpoint: 'b',
      model: 'gpt-y',
    })
    expect(next.providers.custom).toEqual({
      apiKey: 'k',
      model: 'gpt-y',
      baseUrl: 'https://gw.example.com/v1',
    })
    expect(next.customEndpoints!.find((e) => e.id === 'a')!.model).toBe('llama3')
  })
})
