// Web e2e scenario: the session-scoped devflow board over the real host, two
// workspaces from the start. No model call is involved — an overlay mounts the
// filesystem store, the board plugin, and the /devflow command plane over two
// seeded sessions whose workspaces each carry one card. The assertion chain is
// the whole read path (store → gateway `devflow/list` with the viewing
// session's id → host-side session-to-root resolution → the client board
// snapshot → the floating pill and panel), the workspace isolation on session
// switch, and the live refetch when the current workspace's card moves through
// the command executor.
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  launchWebScaffold, seedSession, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const FIXTURE = fileURLToPath(new URL('./snapshots/fresh-round-trip/session.jsonl', import.meta.url))
const MODE = webSnapshotMode()

// Mirrored from packages/client/ui-devflow/src/client/locales.ts (`en`); the
// lane must not import Client packages, so a drift fails as a missed locator.
const PILL_ONE = '1 devflow card in progress'
const BOARD_ARIA = 'Devflow board'

describe.skipIf(MODE === 'record')('web e2e: devflow board across workspaces', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let base: string

  async function seedWorkspace(name: string, cardId: string, cardTitle: string): Promise<string> {
    const workspace = join(base, name)
    const cardDir = join(workspace, '.devflow', 'tasks', cardId)
    await mkdir(cardDir, { recursive: true })
    await writeFile(
      join(cardDir, 'card.md'),
      `---\ntitle: ${cardTitle}\n---\n\n## Requirement heading\n\nShip the ${name} slice.\n\n- [ ] acceptance one\n`,
    )
    await writeFile(join(cardDir, 'journal.jsonl'), '{"rev":1,"at":"2026-08-26T00:00:00Z","type":"created","by":{"kind":"human"}}\n')
    return workspace
  }

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dsh-devflow-e2e-'))
    const alpha = await seedWorkspace('alpha-ws', '0001-alpha-card', 'Alpha card')
    const beta = await seedWorkspace('beta-ws', '0001-beta-card', 'Beta card')
    const overlayPath = join(base, 'devflow.overlay.yml')
    await writeFile(overlayPath, [
      '- insert:',
      '    - id: devflow',
      "      name: '@deepseek-ai/dsh-devflow-filesystem'",
      '      config:',
      `        root: ${JSON.stringify(join(base, 'default-root'))}`,
      '    - id: ui-devflow',
      "      name: '@deepseek-ai/dsh-client-ui-devflow'",
      '    - id: command-devflow',
      "      name: '@deepseek-ai/dsh-command-devflow'",
      '',
    ].join('\n'))

    // The devflow packages are opt-ins outside the launcher's dependency
    // closure, so link them into the flat module fallback the scaffold's
    // profile resolves through — the same step a real deployment performs
    // with `dsh plugin add`.
    const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))
    const harnessHome = join(base, '.dsh-home')
    const flatModules = join(harnessHome, 'profiles', 'node_modules', '@deepseek-ai')
    await mkdir(flatModules, { recursive: true })
    for (const [name, dir] of [
      ['dsh-devflow', 'packages/devflow/devflow'],
      ['dsh-devflow-filesystem', 'packages/devflow/devflow-filesystem'],
      ['dsh-client-ui-devflow', 'packages/client/ui-devflow'],
      ['dsh-command-devflow', 'packages/devflow/command-devflow'],
    ] as const) {
      await symlink(join(repoRoot, dir), join(flatModules, name))
    }

    scaffold = await launchWebScaffold({ extraOverlayPath: overlayPath, harnessHome })
    const fixtureText = await readFile(FIXTURE, 'utf8')
    await seedSession(scaffold, fixtureText, 'devflow-ws-alpha', undefined, alpha)
    await seedSession(scaffold, fixtureText, 'devflow-ws-beta', undefined, beta)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.baseUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    if (base !== undefined) await rm(base, { recursive: true, force: true })
  })

  /**
   * Open the board of the seeded session at `index` under the one loose-group
   * row (both seeds are ungrouped, so their sidebar order carries no workspace
   * label — each test derives which workspace it sees from the board itself).
   */
  async function openSessionBoard(index: 1 | 2): Promise<string> {
    const sessionRow = page.locator('[role="treeitem"]').nth(index)
    await sessionRow.waitFor({ timeout: 15_000 })
    await sessionRow.click()
    const trigger = page.getByRole('button', { name: PILL_ONE })
    await trigger.waitFor({ timeout: 15_000 })
    await trigger.click()
    return await boardRowText()
  }

  /** The open board's first row text. */
  async function boardRowText(): Promise<string> {
    const board = page.getByRole('list', { name: BOARD_ARIA })
    const row = board.getByRole('listitem').first()
    await row.waitFor({ timeout: 10_000 })
    return await row.textContent() ?? ''
  }

  it('shows each session its own workspace board and switches with the selection', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-devflow-board'))
    const group = page.locator('[role="treeitem"]').first()
    await group.waitFor({ timeout: 15_000 })
    await group.click()

    const first = await openSessionBoard(1)
    const second = await openSessionBoard(2)
    // One session sees exactly the alpha workspace's card, the other exactly
    // the beta one's — never both, never the other's.
    const firstCard = /0001-(alpha|beta)-card/.exec(first)?.[1]
    const secondCard = /0001-(alpha|beta)-card/.exec(second)?.[1]
    expect([firstCard, secondCard].sort()).toEqual(['alpha', 'beta'])
    expect(first).not.toContain(firstCard === 'alpha' ? 'beta' : 'alpha')
    expect(second).not.toContain(secondCard === 'alpha' ? 'beta' : 'alpha')

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 120_000)

  it('updates the open board live when the current workspace card moves through /devflow', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-devflow-board-live'))
    // Still on the second session with its board open; the deterministic
    // command plane commits the move host-side without a model turn, and the
    // forwarded stage-changed refetches the open board.
    const before = await boardRowText()
    expect(before).toContain('draft')
    const cardId = /0001-(?:alpha|beta)-card/.exec(before)?.[0]
    if (cardId === undefined) throw new Error(`no card id in board row: ${before}`)
    const input = page.locator('textarea').first()
    await input.waitFor({ timeout: 10_000 })
    await input.fill(`/devflow move ${cardId} designing`)
    await input.press('Enter')
    await expect.poll(() => boardRowText(), { timeout: 15_000 }).toContain('designing')

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 60_000)

  it('opens a read-only card detail from its row and keeps it live across a move', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-devflow-detail'))
    // Still on the second session with its board open at the list; entering
    // the detail renders the requirement Markdown fetched through the read face.
    const board = page.getByRole('list', { name: BOARD_ARIA })
    await board.getByRole('listitem').first().getByRole('button').click()
    const detail = page.getByRole('region', { name: 'Card detail' })
    await detail.waitFor({ timeout: 10_000 })
    await page.getByRole('heading', { name: 'Requirement heading' }).waitFor({ timeout: 10_000 })
    expect(await detail.textContent()).toContain('acceptance one')
    expect(await detail.textContent()).toContain('No artifacts yet')

    // The aggregated detail also delivered the journal timeline: the seeded
    // creation and the previous test's committed move are both entries.
    const timeline = page.getByRole('list', { name: 'Timeline' })
    await timeline.waitFor({ timeout: 10_000 })
    expect(await timeline.textContent()).toContain('created')
    expect(await timeline.textContent()).toContain('draft → designing')

    // The open detail follows a command-plane move live: the current pipeline
    // stage advances from designing (the previous test's move) to ready.
    const current = detail.locator('[class*="pipelineStage"][data-current]')
    await expect.poll(() => current.textContent()).toBe('designing')
    const cardId = /0001-(?:alpha|beta)-card/.exec(await detail.textContent() ?? '')?.[0]
    if (cardId === undefined) throw new Error('no card id in the open detail')
    const input = page.locator('textarea').first()
    await input.fill(`/devflow move ${cardId} ready`)
    await input.press('Enter')
    await expect.poll(() => current.textContent(), { timeout: 15_000 }).toBe('ready')
    // The new journal entry appears in the open timeline live.
    await expect.poll(() => timeline.textContent(), { timeout: 15_000 }).toContain('designing → ready')

    // Back returns to the list without closing the panel.
    await page.getByRole('button', { name: 'Back to board' }).click()
    await board.getByRole('listitem').first().waitFor({ timeout: 10_000 })

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 60_000)
})
