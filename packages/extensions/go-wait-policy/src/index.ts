/**
 * DSH-Go waiting discipline: one system-prompt section that states the
 * single-wait cap and the progress-check rule, plus a pre-dispatch gate that
 * refuses a tool call whose own timeout argument asks for a longer wait.
 *
 * The section renders right after the persona prefix, the earliest free slot in
 * the composed prompt, so the rule leads the model-facing instructions instead
 * of trailing them. The gate covers what prose cannot: a model-chosen wait
 * budget above the cap is denied with a corrective reason before the tool runs.
 *
 * Every knob is a volatile Config field, so the plugin page's configuration
 * form edits the running rule without reloading the row: the cap, the progress
 * check and its interval, and whether the gate enforces the cap at all.
 * @module @deepseek-ai/dsh-go-wait-policy
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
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

/** Default progress-check cadence, in milliseconds (thirty seconds). */
export const DEFAULT_PROGRESS_INTERVAL_MS = 30_000

/**
 * Order 0 is the persona prefix and order 500 the plan policy; 20 places this
 * rule between them, ahead of every other instruction the prompt composes.
 */
const WAIT_POLICY_ORDER = 20

/** Argument names that carry a caller-requested wait or timeout budget. */
const TIMEOUT_ARGUMENTS = ['timeoutMs', 'timeout_ms'] as const

/** Upper bound for the progress-check interval, in milliseconds (one hour). */
const MAX_PROGRESS_INTERVAL_MS = 3_600_000

/** Plugin config: every field is live-editable from the plugin page. */
export interface Config {
  /**
   * Longest single wait or timeout one model-chosen call may request, in
   * milliseconds. The section text and the gate both read this value.
   */
  limitMs?: Volatile<number>
  /** Whether the progress-check rule is stated in the section. */
  progressCheck?: Volatile<boolean>
  /** Cadence the progress-check rule states, in milliseconds. */
  progressIntervalMs?: Volatile<number>
  /** Refuse a tool call whose timeout argument exceeds {@link Config.limitMs}. */
  enforce?: Volatile<boolean>
}

/** Runtime schema for the wait-policy row. */
export const Config = z.object({
  limitMs: z.number().min(1000).max(24 * 3_600_000).default(DEFAULT_LIMIT_MS).volatile(),
  progressCheck: z.boolean().default(true).volatile(),
  progressIntervalMs: z.number().min(1000).max(MAX_PROGRESS_INTERVAL_MS).default(DEFAULT_PROGRESS_INTERVAL_MS).volatile(),
  enforce: z.boolean().default(true).volatile(),
})

/** Resolved knobs one prompt render or one gate check reads. */
export interface WaitPolicyOptions {
  /** Single-wait cap in milliseconds. */
  limitMs?: number
  /** Whether the progress-check rule is stated. */
  progressCheck?: boolean
  /** Progress-check cadence in milliseconds. */
  progressIntervalMs?: number
  /** Whether the section warns that the gate rejects calls above the cap. */
  enforce?: boolean
}

/**
 * Render the wait-discipline text for one resolved configuration.
 * @param options - the cap, progress-check policy, and gate policy to state.
 * @returns the section text.
 */
export function waitPolicyPrompt(options: WaitPolicyOptions = {}): string {
  const limitMs = options.limitMs ?? DEFAULT_LIMIT_MS
  const seconds = Math.round(limitMs / 1000)
  const check = options.progressCheck ?? true
  const intervalSeconds = Math.round((options.progressIntervalMs ?? DEFAULT_PROGRESS_INTERVAL_MS) / 1000)
  const lines = [
    'Wait discipline (hard rule):',
    `- No single wait, timeout, or blocking call may exceed ${seconds} seconds (${limitMs} ms). That covers shell commands, job waits, agent waits, polling loops, and any tool call that blocks before returning.`,
  ]
  if (check) {
    lines.push(`- While waiting on long-running work, check progress at least every ${intervalSeconds} seconds: read the job output, the log, or an intermediate result, then continue.`)
  }
  lines.push(`- Work that needs more than ${seconds} seconds must be split into consecutive batches of at most ${seconds} seconds each${check ? ', with a progress check between batches' : ''}.`)
  lines.push('- Prefer background execution over one long blocking call: start the work with `run_in_background: true`, then collect it with `job_output` using `wait: true` and a `timeout_ms` within the cap. A shell call that reaches its timeout is moved to a background job; collect it instead of re-issuing the same long wait.')
  if (options.enforce ?? true) {
    lines.push(`- A tool call that requests a timeout above ${limitMs} ms is rejected before it runs; reissue it within the cap or start it in the background.`)
  }
  return lines.join('\n')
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
 * @param options - the progress-check policy the reason repeats.
 * @returns the denial reason.
 */
export function denialReason(
  toolName: string,
  requestedMs: number,
  limitMs: number,
  options: WaitPolicyOptions = {},
): string {
  const check = options.progressCheck ?? true
  const intervalSeconds = Math.round((options.progressIntervalMs ?? DEFAULT_PROGRESS_INTERVAL_MS) / 1000)
  return `Wait budget exceeded: ${toolName} requested ${requestedMs} ms, above the ${limitMs} ms single-wait cap. `
    + `Split the work into batches of at most ${limitMs} ms, or start it with \`run_in_background: true\` and collect it with \`job_output\` `
    + `(\`wait: true\`, \`timeout_ms\` <= ${limitMs})${check ? `, checking progress at least every ${intervalSeconds} seconds` : ''}.`
}

/**
 * Register the wait-discipline section and the timeout gate.
 * @param ctx - context whose prompt registry and tool pipeline receive the contributions.
 * @param config - the resolved, live row configuration.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const options = (): WaitPolicyOptions => ({
    limitMs: config.limitMs?.get() ?? DEFAULT_LIMIT_MS,
    progressCheck: config.progressCheck?.get() ?? true,
    progressIntervalMs: config.progressIntervalMs?.get() ?? DEFAULT_PROGRESS_INTERVAL_MS,
    enforce: config.enforce?.get() ?? true,
  })
  ctx.systemPrompt.section({
    name: WAIT_POLICY_SECTION,
    order: WAIT_POLICY_ORDER,
    interpolate: false,
    text: () => waitPolicyPrompt(options()),
    retirement: 'The waiting discipline no longer applies.',
  })
  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    const current = options()
    if (!(current.enforce ?? true)) return next()
    const limitMs = current.limitMs ?? DEFAULT_LIMIT_MS
    const requested = requestedTimeoutMs(exec.arguments)
    if (requested !== undefined && requested > limitMs) {
      return { kind: 'deny', reason: denialReason(exec.name, requested, limitMs, current) }
    }
    return next()
  })
}
