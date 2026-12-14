/** Behavior suite for the DSH-Go waiting discipline: prompt section, timeout gate, and its off switch. */

import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import * as WaitPolicy from '../src/index.ts'

const signal = new AbortController().signal

/** Boot the minimal spine and the row under test; the caller adds tools and config overrides. */
/** Plain-value form of the row's schema input, as a profile entry spells it. */
type ConfigInput = { limitMs?: number; progressCheck?: boolean; progressIntervalMs?: number; enforce?: boolean }

async function harness(config: ConfigInput = {}): Promise<Context> {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(WaitPolicy, config)
  ctx.tools.register(defineContentToolFixture({
    name: 'probe',
    description: 'p',
    parameters: {},
    async execute() {
      return [{ type: 'text', text: 'ok' }]
    },
  }))
  return ctx
}

function probe(ctx: Context, callId: string, arguments_: unknown): ReturnType<typeof executeToolFixture> {
  return executeToolFixture(ctx, { callId: callId as ToolCallId, name: 'probe', arguments: arguments_, signal })
}

describe('go-wait-policy prompt section', () => {
  it('renders the capped wait rule into the assembled prompt', async () => {
    const ctx = await harness()
    const text = renderPrompt(await ctx.systemPrompt.assemble())
    expect(text).toContain('Wait discipline (hard rule):')
    expect(text).toContain('No single wait, timeout, or blocking call may exceed 180 seconds (180000 ms).')
    expect(text).toContain('check progress at least every 30 seconds')
    expect(text).toContain('split into consecutive batches of at most 180 seconds each')
  })

  it('states the configured cap instead of the default', async () => {
    const ctx = await harness({ limitMs: 60_000 })
    const text = renderPrompt(await ctx.systemPrompt.assemble())
    expect(text).toContain('No single wait, timeout, or blocking call may exceed 60 seconds (60000 ms).')
  })

  it('formats the denial reason with the tool name, request, and cap', () => {
    expect(WaitPolicy.denialReason('pwsh', 600_000, 180_000))
      .toContain('pwsh requested 600000 ms, above the 180000 ms single-wait cap')
  })

  it('omits the progress-check rule when the check is switched off', async () => {
    const ctx = await harness({ progressCheck: false })
    const text = renderPrompt(await ctx.systemPrompt.assemble())
    expect(text).not.toContain('check progress at least every')
    expect(text).toContain('must be split into consecutive batches of at most 180 seconds each.')
  })

  it('states the configured progress interval', async () => {
    const ctx = await harness({ progressIntervalMs: 60_000 })
    const text = renderPrompt(await ctx.systemPrompt.assemble())
    expect(text).toContain('check progress at least every 60 seconds')
  })

  it('omits the gate warning when enforcement is off', async () => {
    const ctx = await harness({ enforce: false })
    const text = renderPrompt(await ctx.systemPrompt.assemble())
    expect(text).not.toContain('is rejected before it runs')
  })

  it('drops the progress clause from the denial reason when the check is off', () => {
    expect(WaitPolicy.denialReason('pwsh', 600_000, 180_000, { progressCheck: false }))
      .not.toContain('checking progress')
  })
})

describe('go-wait-policy timeout gate', () => {
  it('denies a call whose timeout argument exceeds the cap', async () => {
    const ctx = await harness()
    const result = await probe(ctx, 'call-1', { timeoutMs: 600_000 })
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([{ type: 'text', text: 'Error: Wait budget exceeded: probe requested 600000 ms, above the 180000 ms single-wait cap. Split the work into batches of at most 180000 ms, or start it with `run_in_background: true` and collect it with `job_output` (`wait: true`, `timeout_ms` <= 180000), checking progress at least every 30 seconds.' }])
  })

  it('denies the snake_case spelling the same way', async () => {
    const ctx = await harness()
    const result = await probe(ctx, 'call-2', { timeout_ms: 180_001 })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toContain('above the 180000 ms single-wait cap')
  })

  it('allows a call within the cap', async () => {
    const ctx = await harness()
    const result = await probe(ctx, 'call-3', { timeoutMs: 180_000 })
    expect(result.isError).not.toBe(true)
    expect(result.content).toEqual([{ type: 'text', text: 'ok' }])
  })

  it('allows a call that requests no timeout at all', async () => {
    const ctx = await harness()
    const result = await probe(ctx, 'call-4', {})
    expect(result.isError).not.toBe(true)
  })

  it('does not deny when enforcement is off', async () => {
    const ctx = await harness({ enforce: false })
    const result = await probe(ctx, 'call-5', { timeoutMs: 600_000 })
    expect(result.isError).not.toBe(true)
    expect(result.content).toEqual([{ type: 'text', text: 'ok' }])
  })
})
