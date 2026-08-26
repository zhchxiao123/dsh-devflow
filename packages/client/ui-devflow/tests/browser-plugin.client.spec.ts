/**
 * ui-devflow plugin halves: the browser entry's dictionary and header-slot
 * registrations against the real SlotRegistry (with fiber teardown proving
 * removal — HMR safety), the Remote fetch wiring, the inert node entry, and
 * the invariant companion's ownership reservation.
 */
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import InvariantRegistry from '@deepseek-ai/dsh-invariants'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { stubSettingsScope } from '@deepseek-ai/dsh-client-test-runtime'
import { apply as applyLocale, inject as localeInject } from '@deepseek-ai/dsh-client-locale/client'
import { apply, inject } from '../src/client/index.ts'
import type { DevflowBoardInjected } from '../src/client/index.ts'
import { apply as applyNode } from '../src/index.ts'
import * as DevflowInvariant from '../src/invariant.ts'
import { en, NS, zh } from '../src/client/locales.ts'

/** Slot ledger reader: entry ids currently registered in the header utility list. */
function headerEntryIds(ctx: Context): (string | undefined)[] {
  return ctx.slots
    .entries('conversation.session.header.utilities')
    .map(entry => entry.options.id)
}

interface Bench {
  ctx: Context
  fiber: ReturnType<Context['plugin']>
  listCalls: number
  /** The session id argument of each Remote list fetch, in call order. */
  listSessions: (string | undefined)[]
  /** The (card id, session id) argument pairs of each Remote detail fetch. */
  readCalls: [string, string | undefined][]
  /** Session ids the plugin asked the client sessions service to open. */
  openedSessions: string[]
  listeners: { event: string; listener: () => void }[]
  /** Subscribers of the stubbed client sessions list store. */
  sessionSubscribers: (() => void)[]
  setCurrentSession: (id: string | undefined) => void
}

/** Boot the browser half over a real slot tree and a scripted Remote devflow namespace. */
async function bench(listResult: () => unknown): Promise<Bench> {
  const ctx = new Context()
  let current: string | undefined = 'ses-one'
  const state: Bench = {
    ctx,
    fiber: undefined as never,
    listCalls: 0,
    listSessions: [],
    readCalls: [],
    openedSessions: [],
    listeners: [],
    sessionSubscribers: [],
    setCurrentSession: (id) => {
      current = id
      for (const notify of state.sessionSubscribers) notify()
    },
  }
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({
    name: 'root',
    children: {
      'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
    },
  } as never, () => null)
  ctx.provide('sessions', {
    list: {
      getSnapshot: () => ({ current, ids: ['ses-known'] }),
      subscribe: (listener: () => void) => {
        state.sessionSubscribers.push(listener)
        return () => {
          const index = state.sessionSubscribers.indexOf(listener)
          if (index >= 0) state.sessionSubscribers.splice(index, 1)
        }
      },
    },
    open: (id: string) => { state.openedSessions.push(id) },
  } as never)
  ctx.provide('connection', { api: { settings: {} }, isLoopback: false } as never)
  const devflowNamespace = {
    list: (_filter?: unknown, sessionId?: string) => {
      state.listCalls += 1
      state.listSessions.push(sessionId)
      return Promise.resolve(listResult())
    },
    detail: (id: string, sessionId?: string) => {
      state.readCalls.push([id, sessionId])
      return Promise.resolve({
        ok: true,
        value: {
          card: { id, title: `Card ${id}` },
          entries: [
            { rev: 1, at: 't1', type: 'created', by: { kind: 'agent', session: 'ses-known' } },
            { rev: 2, at: 't2', type: 'transition', from: 'draft', to: 'designing', by: { kind: 'agent', session: 'ses-gone' } },
          ],
          holder: { owner: { kind: 'human' }, heartbeatAt: 't2' },
        },
      })
    },
  }
  ctx.provide('remote', {
    devflow: devflowNamespace,
    $on: (event: string, listener: () => void) => {
      state.listeners.push({ event, listener })
      return () => {}
    },
  } as never)
  ctx.provide('remote.devflow', devflowNamespace as never)
  ctx.provide('settingsScope', { bind: () => stubSettingsScope().scope } as never)
  await ctx.plugin({ inject: localeInject, apply: applyLocale }).await()
  ctx.locale.setLocale('zh')
  state.fiber = ctx.plugin({ inject: [...inject], apply })
  await state.fiber.await()
  return state
}

describe('ui-devflow browser half', () => {
  it('declares the services it binds, including the mounted devflow namespace', () => {
    expect(inject).toEqual(['sessions', 'slots', 'locale', 'remote', 'remote.devflow'])
  })

  it('registers the header action, and fiber teardown removes it (HMR safety)', async () => {
    const { ctx, fiber } = await bench(() => ({ ok: true, value: [] }))
    expect(headerEntryIds(ctx)).toContain('devflow-board')
    // The registration-side seat hands the renderer the plugin-owned board store.
    const entry = ctx.slots
      .entries('conversation.session.header.utilities')
      .find(candidate => candidate.options.id === 'devflow-board')
    const seat = (entry?.inject as (() => DevflowBoardInjected) | undefined)?.()
    expect(seat?.hooks.devflowBoard.getSnapshot()).toEqual({ cards: [] })
    await fiber.dispose()
    expect(headerEntryIds(ctx)).not.toContain('devflow-board')
  })

  it('fetches at activation, per established connection, and per forwarded devflow event', async () => {
    const state = await bench(() => ({ ok: true, value: [] }))
    expect(state.listCalls).toBe(1)
    expect(state.listeners.map(entry => entry.event).sort()).toEqual(['devflow/card-created', 'devflow/stage-changed'])
    for (const entry of state.listeners) entry.listener()
    expect(state.listCalls).toBe(3)
    // The first connection lands after activation, so its reset re-fetches the
    // board that the activation fetch could not reach.
    state.ctx.emit('connection/reset')
    expect(state.listCalls).toBe(4)
    // Every fetch is scoped to the currently selected session.
    expect(state.listSessions).toEqual(['ses-one', 'ses-one', 'ses-one', 'ses-one'])
    await state.fiber.dispose()
    state.ctx.emit('connection/reset')
    expect(state.listCalls).toBe(4)
  })

  it('refetches the board for the newly selected session, and only on a real selection change', async () => {
    const state = await bench(() => ({ ok: true, value: [] }))
    expect(state.listSessions).toEqual(['ses-one'])
    state.setCurrentSession('ses-two')
    expect(state.listSessions).toEqual(['ses-one', 'ses-two'])
    // A list-store publish without a selection change does not refetch.
    for (const notify of state.sessionSubscribers) notify()
    expect(state.listCalls).toBe(2)
    // Clearing the selection refetches the default board.
    state.setCurrentSession(undefined)
    expect(state.listSessions).toEqual(['ses-one', 'ses-two', undefined])
    await state.fiber.dispose()
    state.setCurrentSession('ses-three')
    expect(state.listCalls).toBe(3)
  })

  it('contains a failed or rejected fetch instead of breaking activation', async () => {
    let mode: 'error' | 'throw' = 'error'
    const state = await bench(() => {
      if (mode === 'throw') throw new Error('wire down')
      return { ok: false, error: { code: 'internal', message: 'absent' } }
    })
    expect(state.listCalls).toBe(1)
    mode = 'throw'
    state.listeners[0]!.listener()
    expect(state.listCalls).toBe(2)
    await state.fiber.dispose()
  })

  it('fetches an opened detail session-scoped, refreshes it per event, and closes it on session switch', async () => {
    const state = await bench(() => ({ ok: true, value: [] }))
    const entry = state.ctx.slots
      .entries('conversation.session.header.utilities')
      .find(candidate => candidate.options.id === 'devflow-board')
    const seat = (entry?.inject as (() => DevflowBoardInjected) | undefined)?.()
    if (seat === undefined) throw new Error('missing board seat')

    seat.openCardDetail('0001-a' as never)
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBe('0001-a')
    await Promise.resolve()
    expect(state.readCalls).toEqual([['0001-a', 'ses-one']])
    await Promise.resolve()
    const loaded = seat.hooks.devflowDetail.getSnapshot()
    expect(loaded.card).toMatchObject({ id: '0001-a' })
    expect(loaded.entries).toHaveLength(2)
    expect(loaded.holder).toMatchObject({ owner: { kind: 'human' } })
    // Only sessions the client list knows become backlinks.
    expect(loaded.openableSessions).toEqual(['ses-known'])

    // The session backlink intent routes to the client sessions service.
    seat.openSession('ses-known')
    expect(state.openedSessions).toEqual(['ses-known'])

    // A forwarded devflow event refetches the open detail with the board.
    state.listeners[0]!.listener()
    await Promise.resolve()
    expect(state.readCalls).toHaveLength(2)

    // Back to the list stops the event-driven detail refetch.
    seat.closeCardDetail()
    state.listeners[0]!.listener()
    await Promise.resolve()
    expect(state.readCalls).toHaveLength(2)

    // A session switch closes an open detail: the card belongs to the old workspace.
    seat.openCardDetail('0002-b' as never)
    state.setCurrentSession('ses-two')
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBeUndefined()

    // A settlement arriving after the detail closed must not resurrect it.
    seat.openCardDetail('0003-c' as never)
    seat.closeCardDetail()
    await Promise.resolve()
    await Promise.resolve()
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBeUndefined()
  })

  it('closes the detail when its fetch fails or rejects', async () => {
    let mode: 'error' | 'throw' = 'error'
    const state = await bench(() => ({ ok: true, value: [] }))
    const entry = state.ctx.slots
      .entries('conversation.session.header.utilities')
      .find(candidate => candidate.options.id === 'devflow-board')
    const seat = (entry?.inject as (() => DevflowBoardInjected) | undefined)?.()
    if (seat === undefined) throw new Error('missing board seat')
    const namespace = state.ctx.get('remote.devflow') as { detail: (id: string, sessionId?: string) => Promise<unknown> }
    namespace.detail = () => {
      if (mode === 'throw') throw new Error('wire down')
      return Promise.resolve({ ok: false, error: { code: 'internal', message: 'absent' } })
    }

    seat.openCardDetail('0001-a' as never)
    await Promise.resolve()
    await Promise.resolve()
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBeUndefined()

    mode = 'throw'
    seat.openCardDetail('0001-a' as never)
    await Promise.resolve()
    await Promise.resolve()
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBeUndefined()

    // A rejection landing after another card opened must not close IT.
    namespace.detail = () => Promise.reject(new Error('late failure'))
    seat.openCardDetail('0001-a' as never)
    namespace.detail = (id: string) => Promise.resolve({ ok: true, value: { card: { id }, entries: [] } })
    seat.openCardDetail('0002-b' as never)
    await Promise.resolve()
    await Promise.resolve()
    expect(seat.hooks.devflowDetail.getSnapshot().id).toBe('0002-b')
  })

  it('registers both dictionaries under its own namespace and releases them with the fiber', async () => {
    const { ctx, fiber } = await bench(() => ({ ok: true, value: [] }))
    const translate = ctx.locale.bind(NS)
    expect(translate('board.aria')).toBe(zh['board.aria'])
    ctx.locale.setLocale('en')
    expect(translate('board.aria')).toBe(en['board.aria'])
    await fiber.dispose()
    expect(translate('board.aria')).not.toBe(en['board.aria'])
  })

  it('keeps the English dictionary key-identical to the Chinese source of truth', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  })
})

describe('ui-devflow node half', () => {
  it('contributes no host behavior', () => {
    expect(applyNode).not.toThrow()
  })
})

describe('ui-devflow invariant companion', () => {
  it('reserves package ownership under its declared companion name', async () => {
    const ctx = new Context()
    await ctx.plugin(InvariantRegistry, { enabled: true })
    const fiber = ctx.plugin(DevflowInvariant)
    await fiber.await()
    expect(DevflowInvariant.name).toBe('client-ui-devflow-invariant')
    expect(DevflowInvariant.inject).toEqual(['invariants'])
    await fiber.dispose()
  })
})
