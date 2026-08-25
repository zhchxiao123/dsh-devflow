import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { escapeDismissHandler, IconChevronDownOutline14, StateDot, useDismissOnOutsidePointer, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { CardLocation, DevCard, DevStage } from '@deepseek-ai/dsh-devflow/client'
import type { DevflowBoardSource } from './board.ts'
import { NS } from './locales.ts'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import css from './DevflowBoardAction.module.css'

/** Registration-side board seat: the plugin-owned observable snapshot. */
export interface DevflowBoardInjected {
  hooks: {
    /** Current board snapshot, bound by the slot renderer. */
    devflowBoard: DevflowBoardSource
  }
}

/** Full props for the floating devflow board control. */
export type DevflowBoardActionProps =
  PropsRuntime<'conversation.session.header.utilities'>
  & InjectFace<DevflowBoardInjected>
  & PropsLocale<typeof NS>

/**
 * Mirrored from `DEV_STAGES` in `@deepseek-ai/dsh-devflow`: the client bundle
 * purity gate forbids cross-plugin value imports, so the closed pipeline order
 * is restated here. `satisfies` rejects a non-stage member, and the component
 * suite pins the segment count, so drift fails loudly.
 */
const STAGE_ORDER = ['draft', 'designing', 'ready', 'developing', 'reviewing', 'testing', 'done'] as const satisfies readonly DevStage[]

/** A card that still needs work: anything not yet `done`. */
function isActive(card: DevCard): boolean {
  return card.stage !== 'done'
}

/** Status marker semantics per location; pre-active stages carry no dot. */
function dotState(stage: CardLocation): StateDotState | undefined {
  switch (stage) {
    case 'developing':
    case 'reviewing':
    case 'testing':
      return 'ongoing'
    case 'blocked':
      return 'warning'
    case 'done':
      return 'done'
    case 'draft':
    case 'designing':
    case 'ready':
      return undefined
  }
}

/** Localized stage word for a row and its accessible name. */
function stageLabel(stage: CardLocation, t: TranslateNS<typeof NS>): string {
  return t(`stage.${stage}`)
}

/** Active cards first in id order, then done cards in id order. */
function ordered(cards: readonly DevCard[]): DevCard[] {
  return [...cards].sort((left, right) => {
    const activeLeft = isActive(left)
    if (activeLeft !== isActive(right)) return activeLeft ? -1 : 1
    return left.id.localeCompare(right.id)
  })
}

/**
 * Segment fill of one card's stage progress bar: how many pipeline stages the
 * card has reached and the tone of the reached run. A blocked card shows its
 * interrupted stage in the warning tone.
 * @param card - the rendered card.
 * @returns filled segment count (1-based) and the run's tone.
 */
function stageProgress(card: DevCard): { fill: number; tone: StateDotState } {
  const index = STAGE_ORDER.indexOf(card.stage as (typeof STAGE_ORDER)[number])
  if (index >= 0) return { fill: index + 1, tone: card.stage === 'done' ? 'done' : 'ongoing' }
  const from = card.blockedFrom === undefined ? -1 : STAGE_ORDER.indexOf(card.blockedFrom)
  return { fill: from + 1, tone: 'warning' }
}

/**
 * Floating workspace devflow board, anchored at the conversation area's
 * top-right corner through a body portal (a header ancestor's stacking
 * context must not trap it). Collapsed it is one pill with the active count;
 * expanded it adds the read-only panel: per-card state dot, id, title, stage,
 * a stage progress bar, and the revision, plus a totals footer. It renders
 * nothing until a fetch delivered at least one card, so a workspace without
 * devflow never grows a control for a capability it is not using.
 * @param props - runtime slot currency, the board store, and the namespace translator.
 * @returns the floating pill and its board panel, or null when there is nothing to show.
 */
export function DevflowBoardAction({ useDevflowBoard, t }: DevflowBoardActionProps) {
  const cards = useDevflowBoard(snapshot => snapshot.cards)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const rows = useMemo(() => ordered(cards ?? []), [cards])
  const activeCount = useMemo(() => (cards ?? []).filter(isActive).length, [cards])

  useDismissOnOutsidePointer(rootRef, open, setOpen)

  if (cards === undefined || cards.length === 0) return null

  const pillLabel = activeCount > 0
    ? t(activeCount === 1 ? 'pill.active.one' : 'pill.active.other', { count: activeCount })
    : t('pill.idle')
  const doneCount = rows.length - activeCount

  return createPortal(
    <div ref={rootRef} className={css.root} onKeyDown={escapeDismissHandler(open, setOpen, triggerRef)}>
      <button
        ref={triggerRef}
        type="button"
        className={css.trigger}
        aria-expanded={open}
        aria-label={pillLabel}
        onClick={() => { setOpen(current => !current) }}
      >
        {activeCount > 0 ? <StateDot state="ongoing" className={css.triggerDot} /> : null}
        <span className={css.count}>{pillLabel}</span>
        <IconChevronDownOutline14 className={open ? css.triggerOpen : undefined} />
      </button>
      {open
        ? (
          <section className={css.panel} aria-label={t('panel.title')}>
            <header className={css.panelHeader}>
              <span className={css.panelTitle}>{t('panel.title')}</span>
              <button
                type="button"
                className={css.panelCollapse}
                aria-label={t('panel.collapse')}
                onClick={() => { setOpen(false); triggerRef.current?.focus() }}
              >
                –
              </button>
            </header>
            <ul className={css.list} aria-label={t('board.aria')}>
              {rows.map((card) => {
                const dot = dotState(card.stage)
                const progress = stageProgress(card)
                return (
                  <li key={card.id} className={isActive(card) ? css.row : `${css.row} ${css.rowSettled}`}>
                    <div className={css.rowMain}>
                      {dot === undefined ? null : <StateDot state={dot} className={css.rowDot} />}
                      <span className={css.id}>{card.id}</span>
                      <span className={css.title} title={card.title}>{card.title}</span>
                      <span className={css.stage} data-tone={progress.tone}>
                        {stageLabel(card.stage, t)}
                        {card.blockedFrom === undefined ? '' : ` (${t('row.blockedFrom', { stage: stageLabel(card.blockedFrom, t) })})`}
                      </span>
                    </div>
                    <div className={css.rowMeta}>
                      <span className={css.progress} aria-hidden>
                        {STAGE_ORDER.map((stage, index) => (
                          <i
                            key={stage}
                            className={css.segment}
                            data-tone={index < progress.fill ? progress.tone : undefined}
                            data-current={index === progress.fill - 1 ? true : undefined}
                          />
                        ))}
                      </span>
                      <span className={css.revision}>{t('row.revision', { revision: card.stageRevision })}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
            <footer className={css.panelFooter}>
              <span>{t('panel.summary', { total: rows.length, done: doneCount })}</span>
            </footer>
          </section>
        )
        : null}
    </div>,
    document.body,
  )
}
