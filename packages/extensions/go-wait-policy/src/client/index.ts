/**
 * DSH-Go waiting discipline, browser half: one Settings section that edits the
 * wait cap, the progress-check rule, its interval, and the refusal gate. The
 * fields are volatile Host config, so a write here lands in the profile's
 * configuration patch and applies on the next read.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import { NS, en, zh } from './locales.ts'
import { WaitPolicySection, type PolicySettings, type WaitPolicyInjected } from './WaitPolicySection.tsx'

/** Required services: the settings ledger, copy, and the section slot. */
export const inject = ['slots', 'locale', 'configForms']

/**
 * Client plugin body: register the dictionaries and contribute the Settings
 * section that edits the waiting-discipline fields.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'go-wait-policy: dictionaries')
  const t = ctx.locale.bind(NS)
  const form = ctx.configForms.get<PolicySettings>(NS)
  ctx.effect(() => ctx.configForms.whileServed([NS], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'wait-policy',
    order: 61,
    label: () => t('nav'),
    locale: NS,
    inject: (): WaitPolicyInjected => ({
      hooks: { policy: form },
      write: (field, value) => form.set(field, value),
    }),
  }, WaitPolicySection))), 'go-wait-policy: settings section')
}
