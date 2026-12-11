/**
 * DSH-Go waiting discipline: one system-prompt section that states the
 * 180-second single-wait cap and the 30-second progress-check rule, plus a
 * pre-dispatch gate that refuses a tool call whose own timeout argument asks
 * for a longer wait.
 *
 * The section renders right after the persona prefix, the earliest free slot in
 * the composed prompt, so the rule leads the model-facing instructions instead
 * of trailing them. The gate covers what prose cannot: a model-chosen wait
 * budget above the cap is denied with a corrective reason before the tool runs.
 * @module @deepseek-ai/dsh-go-wait-policy
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-system-prompt'

/** Cordis plugin name. */
export const name = 'go-wait-policy'

/** Services this row needs: the prompt registry and the tools pipeline. */
export const inject = ['systemPrompt', 'tools']

/** The system-prompt section this row registers. */
export const WAIT_POLICY_SECTION = 'deployment:wait-policy'

/** Default cap for one blocking wait, in milliseconds (three minutes). */
export const DEFAULT_LIMIT_MS = 180_000

/** Progress-check cadence this row's text states, in seconds. */
export const PROGRESS_INTERVAL_SECONDS = 30

/**
 * Order 0 is the persona prefix and order 500 the plan policy; 20 places this
 * rule between them, ahead of every other instruction the prompt composes.
 */
const WAIT_POLICY_ORDER = 20

/** Argument names that carry a caller-requested wait or timeout budget. */
const TIMEOUT_ARGUMENTS = ['timeoutMs', 'timeout_ms'] as const

/** Plugin config: the cap and whether the gate enforces it. */
export interface Config {
  /**
   * Longest single wait or timeout one model-chosen call may request, in
   * milliseconds. The section text and the gate both read this value.
   */
  limitMs?: number
  /** Refuse a tool call whose timeout argument exceeds {@link Config.limitMs}. */
  enforce?: boolean
}

/** Runtime schema for the wait-policy row. */
export const Config: z<Config> = z.object({
  limitMs: z.number().min(1000).default(DEFAULT_LIMIT_MS),
  enforce: z.boolean().default(true),
})

/**
 * Render the wait-discipline text for one cap.
 * @param limitMs - the single-wait cap the text states, in milliseconds.
 * @returns the section text.
 */
export function waitPolicyPrompt(limitMs: number = DEFAULT_LIMIT_MS): string {
  const seconds = Math.round(limitMs / 1000)
  return [
    'Wait discipline (hard rule):',
    `- No single wait, timeout, or blocking call may exceed ${seconds} seconds (${limitMs} ms). That covers shell commands, job waits, agent waits, polling loops, and any tool call that blocks before returning.`,
    `- While waiting on long-running work, check progress at least every ${PROGRESS_INTERVAL_SECONDS} seconds: read the job output, the log, or an intermediate result, then continue.`,
    `- Work that needs more than ${seconds} seconds must be split into consecutive batches of at most ${seconds} seconds each, with a progress check between batches.`,
    '- Prefer background execution over one long blocking call: start the work with `run_in_background: true`, then collect it with `job_output` using `wait: true` and a `timeout_ms` within the cap. A shell call that reaches its timeout is moved to a background job; collect it instead of re-issuing the same long wait.',
    `- A tool call that requests a timeout above ${limitMs} ms is rejected before it runs; reissue it within the cap or start it in the background.`,
  ].join('\n')
}

/**
 * Read the largest wait budget one parsed call's arguments request.
 * @param args - parsed tool arguments; non-objects request nothing.
 * @returns the largest positive finite timeout argument, or `undefined`.
 */
export function requestedTimeoutMs(args: unknown): number | undefined {
  if (args === null || typeof args !== 'object') return undefined
  const record = args as Record<string, unknown>
  let requested: number | undefined
  for (const key of TIMEOUT_ARGUMENTS) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      requested = requested === undefined ? value : Math.max(requested, value)
    }
  }
  return requested
}

/**
 * Compose the corrective reason a denied call returns to the model.
 * @param toolName - the tool whose wait budget was refused.
 * @param requestedMs - the budget the call asked for, in milliseconds.
 * @param limitMs - the cap in force, in milliseconds.
 * @returns the denial reason.
 */
export function denialReason(toolName: string, requestedMs: number, limitMs: number): string {
  return `Wait budget exceeded: ${toolName} requested ${requestedMs} ms, above the ${limitMs} ms single-wait cap. `
    + `Split the work into batches of at most ${limitMs} ms, or start it with \`run_in_background: true\` and collect it with \`job_output\` `
    + `(\`wait: true\`, \`timeout_ms\` <= ${limitMs}), checking progress at least every ${PROGRESS_INTERVAL_SECONDS} seconds.`
}

/**
 * Register the wait-discipline section and, unless disabled, the timeout gate.
 * @param ctx - context whose prompt registry and tool pipeline receive the contributions.
 * @param config - the resolved row configuration.
 */
export function apply(ctx: Context, config: Config): void {
  const limitMs = config.limitMs ?? DEFAULT_LIMIT_MS
  ctx.systemPrompt.section({
    name: WAIT_POLICY_SECTION,
    order: WAIT_POLICY_ORDER,
    interpolate: false,
    text: () => waitPolicyPrompt(limitMs),
    retirement: 'The waiting discipline no longer applies.',
  })
  if (!(config.enforce ?? true)) return
  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    const requested = requestedTimeoutMs(exec.arguments)
    if (requested !== undefined && requested > limitMs) {
      return { kind: 'deny', reason: denialReason(exec.name, requested, limitMs) }
    }
    return next()
  })
}
