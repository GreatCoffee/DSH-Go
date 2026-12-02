import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { MenuRegistry } from '@deepseek-ai/dsh-client-ui-context-menu/src/client/registry.ts'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { expect, it, onTestFinished, vi } from 'vitest'
import { apply, inject, ROW_ACTION_SLOT } from '../src/client/index.ts'

/** The built-in hover button this bundle shadows: present, never the winner. */
function ArchiveStub(): null { return null }

/** A second row action that must survive the shadow untouched. */
function PinStub(): null { return null }

/**
 * Mount the browser half over a real slot registry with the other services
 * stubbed: declare the row action list, seat the two built-in actions at their
 * shipped priorities, then load the plugin.
 * @returns the registry and the loaded fiber.
 */
async function bench() {
  const ctx = new Context()
  onTestFinished(() => { void ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.slots
  onTestFinished(slots.register({
    name: 'root',
    children: { [ROW_ACTION_SLOT]: { kind: 'list', scope: 'root' } },
  } as never, () => null))
  onTestFinished(slots.register({ name: ROW_ACTION_SLOT, id: 'archive', order: 100, locale: 'workspace' }, ArchiveStub))
  onTestFinished(slots.register({ name: ROW_ACTION_SLOT, id: 'pin', order: 200, locale: 'workspace' }, PinStub))
  const menu = new MenuRegistry(vi.fn())
  onTestFinished(() => { menu.dispose() })
  ctx.provide('contextMenus', { register: menu.register.bind(menu) } as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  ctx.provide('uiWorkspace', { deleteSession: vi.fn(async () => {}) } as never)
  const fiber = ctx.plugin({ inject, apply })
  await fiber.await()
  return { slots, fiber }
}

it('shadows the built-in archive cell with an empty component at priority -1', async () => {
  const { slots } = await bench()
  const cells = slots.entriesOfSlot(ROW_ACTION_SLOT).map(entry => [entry.options.id, entry.options.priority ?? 0])
  expect(cells).toEqual([['archive', -1], ['pin', 0]])
  const winner = slots.entriesOfSlot(ROW_ACTION_SLOT)[0]!
  expect(winner.component).not.toBe(ArchiveStub)
  const render = winner.component as () => null
  expect(render()).toBeNull()
  // The built-in registration is outranked, not displaced: it stays in the ledger.
  expect(slots.entries(ROW_ACTION_SLOT).filter(entry => entry.options.id === 'archive')).toHaveLength(2)
})

it('hands the cell back to the built-in action when the plugin unloads', async () => {
  const { slots, fiber } = await bench()
  await fiber.dispose()
  const winner = slots.entriesOfSlot(ROW_ACTION_SLOT).find(entry => entry.options.id === 'archive')
  expect(winner?.component).toBe(ArchiveStub)
  expect(winner?.options.priority ?? 0).toBe(0)
})
