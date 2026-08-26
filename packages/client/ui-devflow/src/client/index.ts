/**
 * Devflow board plugin, browser half: contributes one control in the session
 * header's right-aligned utility cluster whose popover renders the workspace
 * task board read-only from the page's top-right corner; clicking a row swaps
 * the list for that card's read-only detail (requirement Markdown, named
 * pipeline, artifacts), fetched per open through the existing Remote read
 * face and refreshed with the board on every forwarded devflow event. The board arrives through
 * the Remote `devflow` namespace, scoped to the currently selected session —
 * the fetch sends only that session's id and the host resolves its workspace
 * to a devflow root, so switching sessions switches boards and no file path
 * ever crosses the wire. It fetches once per established connection
 * (`connection/reset`, which also fires on the first connect), once per real
 * selection change, and once per forwarded `devflow/stage-changed` or
 * `devflow/card-created` event — into a declared store, so the pill and the
 * open panel always show one fetch's cards. The plugin issues no mutations:
 * card moves belong to the model tools and the `/devflow` intervention plane.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DevflowCardId } from '@deepseek-ai/dsh-devflow/client'
import { DevflowBoardAction } from './DevflowBoardAction.tsx'
import type { DevflowBoardInjected } from './DevflowBoardAction.tsx'
import { CLOSED_DETAIL, createBoardSource, createDetailSource } from './board.ts'
import { en, NS, zh, type DevflowKey } from './locales.ts'
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the ctx.remote merge and the forwarded-event key face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: pulls the generated devflow Remote namespace declaration.
import type {} from '@deepseek-ai/dsh-devflow/remote'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Devflow board copy. */
    'devflow': DevflowKey
  }
}

export type { DevflowBoardActionProps, DevflowBoardInjected } from './DevflowBoardAction.tsx'
export { createBoardSource, createDetailSource } from './board.ts'
export type { DevflowBoardSnapshot, DevflowBoardSource, DevflowDetailSnapshot, DevflowDetailSource } from './board.ts'

/**
 * Required services for locale registration, the Remote fetch, and the
 * header-slot contribution. `remote.devflow` is the mounted namespace
 * sub-service: depending on it defers activation until the Remote assembly
 * mounted the devflow contribution, so the activation fetch cannot race it.
 */
export const inject = ['sessions', 'slots', 'locale', 'remote', 'remote.devflow']

/**
 * Client plugin body: register the dictionaries, wire the board fetches, and
 * contribute the header action.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-devflow: dictionaries')
  const board = createBoardSource()
  const detail = createDetailSource()
  const currentSession = (): string | undefined => ctx.sessions.list.getSnapshot().current
  // Every fetch carries the epoch it belongs to, so an out-of-order
  // settlement — even for the same card id — can never clobber a newer one.
  let detailEpoch = 0
  const closeCardDetail = (): void => {
    detailEpoch += 1
    detail.set(CLOSED_DETAIL)
  }
  const loadDetail = async (id: DevflowCardId, epoch: number): Promise<void> => {
    try {
      const result = await ctx.remote.devflow.detail(id, currentSession())
      if (epoch !== detailEpoch) return
      if (!result.ok) {
        closeCardDetail()
        return
      }
      // Timeline agents backlink only to sessions the client can open.
      const known = new Set<string>(ctx.sessions.list.getSnapshot().ids)
      const openableSessions = [...new Set(result.value.entries.flatMap((entry) => {
        const by = entry.by
        return by?.kind === 'agent' && by.session !== undefined && known.has(by.session) ? [by.session] : []
      }))]
      detail.set({
        id,
        card: result.value.card,
        entries: result.value.entries,
        holder: result.value.holder,
        openableSessions,
      })
    } catch {
      // A missing card or a transient wire failure closes back to the list.
      if (epoch === detailEpoch) closeCardDetail()
    }
  }
  const openCardDetail = (id: DevflowCardId): void => {
    detailEpoch += 1
    detail.set({ ...CLOSED_DETAIL, id })
    void loadDetail(id, detailEpoch)
  }
  const openSession = (id: string): void => { ctx.sessions.open(id as SessionId) }
  const refresh = async (): Promise<void> => {
    // The open detail rides every board refresh, so an event-driven refetch
    // updates both views from the same trigger. It advances the epoch: the
    // refetch supersedes any fetch still in flight.
    const openId = detail.getSnapshot().id
    if (openId !== undefined) {
      detailEpoch += 1
      void loadDetail(openId, detailEpoch)
    }
    try {
      const result = await ctx.remote.devflow.list(undefined, currentSession())
      board.set({ cards: result.ok ? result.value : undefined })
    } catch {
      // A composition without the Host devflow service (or a transient wire
      // failure) simply shows no board; the next stage-changed retries.
      board.set({ cards: undefined })
    }
  }
  // The board is a view of the selected session's workspace; only a real
  // selection change refetches, because the list store publishes far more
  // often than the selection moves. An open detail belongs to the old
  // workspace and closes.
  let watched = currentSession()
  ctx.effect(() => ctx.sessions.list.subscribe(() => {
    const next = currentSession()
    if (next === watched) return
    watched = next
    closeCardDetail()
    void refresh()
  }), 'ui-devflow: session scope refresh')
  ctx.effect(() => ctx.remote.$on('devflow/stage-changed', () => { void refresh() }), 'ui-devflow: board refresh')
  ctx.effect(() => ctx.remote.$on('devflow/card-created', () => { void refresh() }), 'ui-devflow: creation refresh')
  // Plugin activation precedes the first connection, so the initial board
  // load rides connection/reset; the immediate fetch below only serves an
  // HMR remount on an already-open connection.
  ctx.effect(() => ctx.on('connection/reset', () => { void refresh() }), 'ui-devflow: connection refresh')
  void refresh()
  ctx.slots.inject(
    'conversation.session.header.utilities',
    () => ctx.slots.register({
      name: 'conversation.session.header.utilities',
      id: 'devflow-board',
      // The right-aligned utility cluster is the design's top-right anchor;
      // the board reads before the session-log control (default order 0).
      order: -10,
      locale: NS,
      inject: (): DevflowBoardInjected => ({
        hooks: { devflowBoard: board, devflowDetail: detail },
        openCardDetail,
        closeCardDetail,
        openSession,
      }),
    }, DevflowBoardAction),
  )
}
