/**
 * The waiting-discipline Settings page: the cap on any single wait, the progress
 * check it requires, and the gate that refuses an over-long wait. Every control
 * writes straight to the Host document, so the values live in the profile's
 * configuration patch and apply on the next read.
 */
import { useCallback, useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import styles from './WaitPolicySection.module.css'

/** The Host `go-wait-policy` fields this page edits. */
export interface PolicySettings {
  /** Longest single wait, in milliseconds. */
  limitMs: number
  /** Whether long work must check progress while it waits. */
  progressCheck: boolean
  /** Longest gap between two progress checks, in milliseconds. */
  progressIntervalMs: number
  /** Whether a call requesting a longer wait is refused. */
  enforce: boolean
}

/** Accepted settings and the writer supplied by the plugin. */
export interface WaitPolicyInjected {
  hooks: { policy: HostObservable<ConfigFormSnapshot<PolicySettings>> }
  /**
   * Write one field.
   * @param field - field inside the namespace.
   * @param value - requested value.
   * @returns whether the Host accepted it; transport failures reject.
   */
  write(field: keyof PolicySettings, value: unknown): Promise<boolean>
}

/** Props the renderer binds for the waiting-discipline page. */
export type WaitPolicySectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'go-wait-policy'>
  & InjectFace<WaitPolicyInjected>

type T = WaitPolicySectionProps['t']

const MIN_SECONDS = 1
const MAX_SECONDS = 86_400

/**
 * Parse one whole-seconds field.
 * @param text - what the input holds.
 * @returns the second count, or undefined when it is not a whole number in range.
 */
function parseSeconds(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined
  const seconds = Number(text.trim())
  return seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ? seconds : undefined
}

/**
 * Render one seconds row; the draft exists only while the user types, so the
 * displayed value always follows the accepted one.
 * @param props - row copy, current seconds, and the write to run on commit.
 * @returns the labelled number input.
 */
function SecondsRow({ label, hint, seconds, onCommit, t }: {
  label: string
  hint: string
  seconds: number
  onCommit: (seconds: number) => void
  t: T
}) {
  const [draft, setDraft] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  return <label className={styles.row}>
    <span className={styles.text}>
      <span className={styles.title}>{label}</span>
      <span className={styles.hint}>{hint}</span>
    </span>
    <input
      className={styles.input}
      type="number"
      inputMode="numeric"
      min={MIN_SECONDS}
      max={MAX_SECONDS}
      value={draft ?? String(seconds)}
      aria-invalid={invalid}
      onChange={(event) => {
        setDraft(event.currentTarget.value)
        setInvalid(false)
      }}
      onBlur={() => {
        if (draft === undefined) return
        const next = parseSeconds(draft)
        setDraft(undefined)
        if (next === undefined) {
          setInvalid(true)
          return
        }
        if (next !== seconds) onCommit(next)
      }}
    />
    {invalid && <span role="alert" className={styles.error}>{t('invalid')}</span>}
  </label>
}

/**
 * Render the waiting-discipline section.
 * @param props - runtime shell props, the page's copy, and the Host face.
 * @returns the settings section element.
 */
export function WaitPolicySection({ usePolicy, write, t }: WaitPolicySectionProps) {
  const policy = usePolicy(value => value)
  const settings = policy.value
  const [failed, setFailed] = useState(false)

  const save = useCallback((field: keyof PolicySettings, value: unknown): void => {
    setFailed(false)
    void write(field, value).then((accepted) => { setFailed(!accepted) }, () => { setFailed(true) })
  }, [write])
  const commitLimit = useCallback((seconds: number) => { save('limitMs', seconds * 1000) }, [save])
  const commitInterval = useCallback((seconds: number) => { save('progressIntervalMs', seconds * 1000) }, [save])
  const setProgressCheck = useCallback((checked: boolean) => { save('progressCheck', checked) }, [save])
  const setEnforce = useCallback((checked: boolean) => { save('enforce', checked) }, [save])

  const writable = policy.status === 'ready' && policy.writable
  return <div className={styles.page}>
    <p className={styles.intro}>{t('description')}</p>
    <SecondsRow
      label={t('limit.title')}
      hint={t('limit.hint')}
      seconds={settings === undefined ? 180 : Math.round(settings.limitMs / 1000)}
      onCommit={commitLimit}
      t={t}
    />
    <label className={styles.row}>
      <span className={styles.text}>
        <span className={styles.title}>{t('progress.title')}</span>
        <span className={styles.hint}>{t('progress.hint')}</span>
      </span>
      <Switch
        checked={settings?.progressCheck === true}
        label={t('progress.title')}
        disabled={!writable}
        onChange={setProgressCheck}
      />
    </label>
    <SecondsRow
      label={t('interval.title')}
      hint={t('interval.hint')}
      seconds={settings === undefined ? 30 : Math.round(settings.progressIntervalMs / 1000)}
      onCommit={commitInterval}
      t={t}
    />
    <label className={styles.row}>
      <span className={styles.text}>
        <span className={styles.title}>{t('enforce.title')}</span>
        <span className={styles.hint}>{t('enforce.hint')}</span>
      </span>
      <Switch
        checked={settings?.enforce === true}
        label={t('enforce.title')}
        disabled={!writable}
        onChange={setEnforce}
      />
    </label>
    {policy.status === 'unavailable' && <p role="status" className={styles.unavailable}>{t('description')}</p>}
    {failed && <p role="alert" className={styles.error}>{t('writeFailed')}</p>}
  </div>
}
