// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { DevflowCardId } from '@deepseek-ai/dsh-devflow'
import type { DevCard } from '@deepseek-ai/dsh-devflow/client'
import { DevflowBoardAction, type DevflowBoardActionProps } from '../src/client/DevflowBoardAction.tsx'
// Type-only: pulls the plugin's LocaleNamespaceMap merge into this program.
import type {} from '../src/client/index.ts'
import { createBoardSource } from '../src/client/board.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
})

const t: DevflowBoardActionProps['t'] = makeTranslate(zh)

function card(over: Omit<Partial<DevCard>, 'id'> & { id: string }): DevCard {
  return {
    root: '/workspace/.devflow',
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
      card({ id: '0001-active', stage: 'developing', stageRevision: 4 }),
      card({ id: '0002-later', stage: 'done', stageRevision: 8 }),
      card({ id: '0004-queued', stage: 'ready', stageRevision: 3 }),
      card({ id: '0005-sketch', stage: 'draft', stageRevision: 1 }),
      card({ id: '0006-shaping', stage: 'designing', stageRevision: 2 }),
      card({ id: '0003-parked', stage: 'blocked', blockedFrom: 'reviewing', stageRevision: 6 }),
    ])
    const trigger = screen.getByRole('button', { name: '5 张研发卡进行中' })
    fireEvent.click(trigger)
    const board = screen.getByRole('list', { name: '研发流程看板' })
    const rows = board.querySelectorAll('li')
    expect(rows).toHaveLength(6)
    // Active cards first in id order; done cards settle to the tail.
    expect(rows[0]!.textContent).toContain('0001-active')
    expect(rows[0]!.textContent).toContain('开发中')
    expect(rows[0]!.textContent).toContain('rev 4')
    expect(rows[1]!.textContent).toContain('0003-parked')
    expect(rows[1]!.textContent).toContain('受阻')
    expect(rows[1]!.textContent).toContain('来自 评审')
    expect(rows[2]!.textContent).toContain('0004-queued')
    expect(rows[2]!.textContent).toContain('待开发')
    expect(rows[3]!.textContent).toContain('0005-sketch')
    expect(rows[3]!.textContent).toContain('需求草稿')
    expect(rows[4]!.textContent).toContain('0006-shaping')
    expect(rows[4]!.textContent).toContain('方案设计')
    expect(rows[5]!.textContent).toContain('0002-later')
    expect(rows[5]!.textContent).toContain('已完成')
    // Read-only: rows carry no buttons or inputs.
    expect(board.querySelectorAll('button, input')).toHaveLength(0)
  })

  it('labels a single active card with the singular pill copy', () => {
    renderBoard([card({ id: '0001-solo' })])
    expect(screen.getByRole('button', { name: '1 张研发卡进行中' })).toBeTruthy()
  })

  it('summarizes totals in the footer and collapses through the panel header button', () => {
    renderBoard([
      card({ id: '0001-a', stage: 'developing' }),
      card({ id: '0002-b', stage: 'done' }),
    ])
    const trigger = screen.getByRole('button', { name: '1 张研发卡进行中' })
    fireEvent.click(trigger)
    expect(screen.getByText('2 张卡片 · 1 张已完成')).toBeTruthy()
    // The progress bar mirrors the seam's seven-stage pipeline; a drifted
    // mirror changes this count.
    const board = screen.getByRole('list', { name: '研发流程看板' })
    expect(board.querySelector('li')?.querySelectorAll('i')).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: '收起看板' }))
    expect(screen.queryByRole('list', { name: '研发流程看板' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('renders an empty warning progress run for a blocked card whose journal lost its origin stage', () => {
    // Malformed durable input: fold guarantees blockedFrom for blocked cards,
    // but the component renders whatever one fetch delivered.
    renderBoard([card({ id: '0001-lost', stage: 'blocked' })])
    fireEvent.click(screen.getByRole('button', { name: '1 张研发卡进行中' }))
    const row = screen.getByRole('list', { name: '研发流程看板' }).querySelector('li')
    expect(row?.querySelectorAll('i[data-tone]')).toHaveLength(0)
  })

  it('labels an all-done board idle and closes on Escape', () => {
    renderBoard([card({ id: '0001-a', stage: 'done' })])
    const trigger = screen.getByRole('button', { name: '研发看板' })
    fireEvent.keyDown(trigger, { key: 'Escape' })
    fireEvent.click(trigger)
    expect(screen.getByRole('list', { name: '研发流程看板' })).toBeTruthy()
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(screen.getByRole('list', { name: '研发流程看板' })).toBeTruthy()
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('list', { name: '研发流程看板' })).toBeNull()
  })
})
