import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { IconChevronDownOutline14, StateDot, useDismissOnOutsidePointer, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { CardLocation, DevCard } from '@deepseek-ai/dsh-devflow/client'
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

/** Full props for the session-header devflow board action. */
export type DevflowBoardActionProps =
  PropsRuntime<'conversation.session.header.actions'>
  & InjectFace<DevflowBoardInjected>
  & PropsLocale<typeof NS>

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
 * Session-header entry point for the workspace devflow board. It renders
 * nothing until a fetch delivered at least one card, so a workspace without
 * devflow never grows a control for a capability it is not using.
 * @param props - runtime slot currency, the board store, and the namespace translator.
 * @returns the trigger and its read-only board popover, or null when there is nothing to show.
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

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div ref={rootRef} className={css.root} onKeyDown={onKeyDown}>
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
          <ul className={css.menu} aria-label={t('board.aria')}>
            {rows.map((card) => {
              const dot = dotState(card.stage)
              return (
                <li key={card.id} className={isActive(card) ? css.row : `${css.row} ${css.rowSettled}`}>
                  {dot === undefined ? null : <StateDot state={dot} className={css.rowDot} />}
                  <span className={css.id}>{card.id}</span>
                  <span className={css.title} title={card.title}>{card.title}</span>
                  <span className={css.stage} title={stageLabel(card.stage, t)}>
                    {stageLabel(card.stage, t)}
                    {card.blockedFrom === undefined ? '' : ` (${t('row.blockedFrom', { stage: stageLabel(card.blockedFrom, t) })})`}
                  </span>
                  <span className={css.revision}>{t('row.revision', { revision: card.stageRevision })}</span>
                </li>
              )
            })}
          </ul>
        )
        : null}
    </div>
  )
}
