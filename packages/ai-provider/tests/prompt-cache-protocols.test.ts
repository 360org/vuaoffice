import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentMessage, AgentToolCall } from '@genoffice/agent-core'
import { streamForProvider } from '../src/stream'
import { resetUsageRejectedGateways } from '../src/protocols/openai-compatible'
import type { AiTokenUsage } from '../src/types'
import { errorResponse, okResponse, sseStream } from './test-utils'

afterEach(() => {
  vi.unstubAllGlobals()
  resetUsageRejectedGateways()
})

function collector(sessionId?: string) {
  const deltas: string[] = []
  const toolCalls: AgentToolCall[] = []
  const usages: AiTokenUsage[] = []
  return {
    deltas,
    toolCalls,
    usages,
    cb: {
      signal: new AbortController().signal,
      ...(sessionId ? { sessionId } : {}),
      onDelta: (text: string) => deltas.push(text),
      onToolCall: (call: AgentToolCall) => toolCalls.push(call),
      onUsage: (usage: AiTokenUsage) => usages.push(usage),
    },
  }
}

const okOpenAiSse = () =>
  sseStream([
    'data: {"choices":[{"delta":{"content":"ok"}}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":10,"prompt_tokens_details":{"cached_tokens":80}}}',
    'data: [DONE]',
    '',
  ])

describe('prompt caching across OpenAI-compatible & Responses protocols', () => {
  it('sends prompt_cache_key from sessionId on vuaaipro (openai-compatible)', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: { body?: string }) => {
        bodies.push(JSON.parse(init!.body!) as Record<string, unknown>)
        return okResponse(okOpenAiSse())
      }),
    )
    const c = collector('sess-vuaaipro-123')
    await streamForProvider(
      'vuaaipro',
      { apiKey: 'k', model: 'vuaai-daily', baseUrl: 'http://127.0.0.1:3600/v1' },
      'sys',
      [{ role: 'user', text: 'hello' }],
      [],
      512,
      c.cb,
    )
    expect(bodies[0]!['prompt_cache_key']).toBe('sess-vuaaipro-123')
    expect(c.usages).toEqual([{ inputTokens: 100, outputTokens: 10, cacheReadTokens: 80 }])
  })

  it('retries once without prompt_cache_key when a strict gateway rejects it and remembers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(errorResponse(400, 'Extra inputs are not permitted: prompt_cache_key'))
      .mockImplementation(async () => okResponse(okOpenAiSse()))
    vi.stubGlobal('fetch', fetchMock)

    await streamForProvider(
      'custom',
      { apiKey: 'k', model: 'llama3', baseUrl: 'http://localhost:11434/v1' },
      'sys',
      [{ role: 'user', text: 'hi' }],
      [],
      256,
      collector('sess-local-1').cb,
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const retryBody = JSON.parse((fetchMock.mock.calls[1]![1] as { body: string }).body) as Record<
      string,
      unknown
    >
    expect(retryBody['prompt_cache_key']).toBeUndefined()

    await streamForProvider(
      'custom',
      { apiKey: 'k', model: 'llama3', baseUrl: 'http://localhost:11434/v1' },
      'sys',
      [{ role: 'user', text: 'next' }],
      [],
      256,
      collector('sess-local-1').cb,
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const thirdBody = JSON.parse((fetchMock.mock.calls[2]![1] as { body: string }).body) as Record<
      string,
      unknown
    >
    expect(thirdBody['prompt_cache_key']).toBeUndefined()
  })

  it('extracts DeepSeek prompt_cache_hit_tokens and flat cache_read_input_tokens / cache_creation', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          okResponse(
            sseStream([
              'data: {"choices":[{"delta":{"content":"ds"}}]}',
              'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":500,"completion_tokens":20,"prompt_cache_hit_tokens":420}}',
              'data: [DONE]',
              '',
            ]),
          ),
        )
        .mockResolvedValueOnce(
          okResponse(
            sseStream([
              'data: {"choices":[{"delta":{"content":"proxy"}}]}',
              'data: {"choices":[],"usage":{"prompt_tokens":900,"completion_tokens":30,"cache_read_input_tokens":750,"cache_creation_input_tokens":100}}',
              'data: [DONE]',
              '',
            ]),
          ),
        ),
    )

    const c1 = collector()
    await streamForProvider('deepseek', { apiKey: 'k', model: 'deepseek-v4-pro' }, 'sys', [], [], 256, c1.cb)
    expect(c1.usages).toEqual([{ inputTokens: 500, outputTokens: 20, cacheReadTokens: 420 }])

    const c2 = collector()
    await streamForProvider('vuaaipro', { apiKey: 'k', model: 'vuaai-daily' }, 'sys', [], [], 256, c2.cb)
    expect(c2.usages).toEqual([
      { inputTokens: 900, outputTokens: 30, cacheReadTokens: 750, cacheWriteTokens: 100 },
    ])
  })

  it('adds OpenRouter cache_control blocks for Claude models without mutating non-Claude models', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: { body?: string }) => {
        bodies.push(JSON.parse(init!.body!) as Record<string, unknown>)
        return okResponse(okOpenAiSse())
      }),
    )
    const history: AgentMessage[] = [
      { role: 'user', text: 'first' },
      { role: 'assistant', text: 'reply' },
      { role: 'user', text: 'second' },
    ]
    await streamForProvider(
      'openrouter',
      { apiKey: 'k', model: 'anthropic/claude-sonnet-4.6' },
      'sys prompt',
      history,
      [],
      512,
      collector('sess-or-1').cb,
    )
    const msgs = bodies[0]!['messages'] as Array<{ role: string; content: unknown }>
    expect(msgs[0]).toEqual({
      role: 'system',
      content: [{ type: 'text', text: 'sys prompt', cache_control: { type: 'ephemeral' } }],
    })
    expect(msgs[1]).toEqual({ role: 'user', content: 'first' })
    expect(msgs[2]).toEqual({
      role: 'assistant',
      content: [{ type: 'text', text: 'reply', cache_control: { type: 'ephemeral' } }],
    })
    expect(msgs[3]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: 'second', cache_control: { type: 'ephemeral' } }],
    })

    await streamForProvider(
      'openrouter',
      { apiKey: 'k', model: 'openai/gpt-5' },
      'sys prompt',
      history,
      [],
      512,
      collector('sess-or-2').cb,
    )
    const gptMsgs = bodies[1]!['messages'] as Array<{ role: string; content: unknown }>
    expect(gptMsgs[0]).toEqual({ role: 'system', content: 'sys prompt' })
  })

  it('sends prompt_cache_key on OpenAI Responses API when sessionId is present', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: { body?: string }) => {
        bodies.push(JSON.parse(init!.body!) as Record<string, unknown>)
        return okResponse(
          sseStream([
            'data: {"type":"response.output_text.delta","delta":"done"}',
            'data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":400,"output_tokens":20,"input_tokens_details":{"cached_tokens":320}}}}',
            '',
          ]),
        )
      }),
    )
    const c = collector('sess-resp-99')
    await streamForProvider(
      'openai',
      { apiKey: 'k', model: 'gpt-6.1-terra' },
      'sys',
      [{ role: 'user', text: 'hi' }],
      [],
      512,
      c.cb,
    )
    expect(bodies[0]!['prompt_cache_key']).toBe('sess-resp-99')
    expect(c.usages).toEqual([{ inputTokens: 400, outputTokens: 20, cacheReadTokens: 320 }])
  })
})
