// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { DevCard } from '@deepseek-ai/dsh-devflow/client'
import { DevflowBoardAction, type DevflowBoardActionProps } from '../src/client/DevflowBoardAction.tsx'
import { createBoardSource } from '../src/client/board.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
})

const t: DevflowBoardActionProps['t'] = makeTranslate(zh)

function card(over: Partial<DevCard> & { id: string }): DevCard {
  return {
    title: `Card ${over.id}`,
    stage: 'developing',
    stageRevision: 4,
    body: '',
    path: `tasks/${over.id}/card.md`,
    artifacts: [],
    ...over,
    id: DevflowCardId(over.id),
  }
}

function renderBoard(cards: DevCard[] | undefined) {
  const board = createBoardSource()
  board.set({ cards })
  function useDevflowBoard<T>(select: (snapshot: { cards: DevCard[] | undefined }) => T): T {
    return select(board.getSnapshot())
  }
  const props = { useDevflowBoard, t } as unknown as DevflowBoardActionProps
  return render(<DevflowBoardAction {...props} />)
}

describe('DevflowBoardAction', () => {
  it('renders nothing without a fetched, non-empty board', () => {
    const empty = renderBoard(undefined)
    expect(empty.container.childElementCount).toBe(0)
    cleanup()
    const zero = renderBoard([])
    expect(zero.container.childElementCount).toBe(0)
  })

  it('shows the active count on the pill and the read-only rows in the popover', () => {
    renderBoard([
      card({ id: '0002-later', stage: 'done', stageRevision: 8 }),
      card({ id: '0001-active', stage: 'developing', stageRevision: 4 }),
      card({ id: '0003-parked', stage: 'blocked', blockedFrom: 'reviewing', stageRevision: 6 }),
    ])
    const trigger = screen.getByRole('button', { name: '2 张研发卡进行中' })
    fireEvent.click(trigger)
    const board = screen.getByRole('list', { name: '研发流程看板' })
    const rows = board.querySelectorAll('li')
    expect(rows).toHaveLength(3)
    // Active cards first in id order; done cards settle to the tail.
    expect(rows[0]!.textContent).toContain('0001-active')
    expect(rows[0]!.textContent).toContain('开发中')
    expect(rows[0]!.textContent).toContain('rev 4')
    expect(rows[1]!.textContent).toContain('0003-parked')
    expect(rows[1]!.textContent).toContain('受阻')
    expect(rows[1]!.textContent).toContain('来自 评审')
    expect(rows[2]!.textContent).toContain('0002-later')
    expect(rows[2]!.textContent).toContain('已完成')
    // Read-only: rows carry no buttons or inputs.
    expect(board.querySelectorAll('button, input')).toHaveLength(0)
  })

  it('labels an all-done board idle and closes on Escape', () => {
    renderBoard([card({ id: '0001-a', stage: 'done' })])
    const trigger = screen.getByRole('button', { name: '研发看板' })
    fireEvent.click(trigger)
    expect(screen.getByRole('list', { name: '研发流程看板' })).toBeTruthy()
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('list', { name: '研发流程看板' })).toBeNull()
  })
})
