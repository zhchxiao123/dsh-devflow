// Web e2e scenario: the session-header devflow board over the real host. No
// model call is involved — an overlay mounts the filesystem store over a
// seeded card directory plus the browser board plugin, and the assertion
// chain is the whole read path: store → gateway `devflow/list` → the client's
// board snapshot → the header action pill and its read-only popover.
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
const SEED_ID = 'devflow-board-web-e2e'

// Mirrored from packages/client/ui-devflow/src/client/locales.ts (`en`); the
// lane must not import Client packages, so a drift fails as a missed locator.
const PILL_ONE = '1 devflow card in progress'
const BOARD_ARIA = 'Devflow board'

describe.skipIf(MODE === 'record')('web e2e: devflow board', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let devflowRoot: string

  beforeAll(async () => {
    devflowRoot = await mkdtemp(join(tmpdir(), 'dsh-devflow-e2e-'))
    const cardDir = join(devflowRoot, 'tasks', '0001-demo')
    await mkdir(cardDir, { recursive: true })
    await writeFile(join(cardDir, 'card.md'), '---\ntitle: Demo card\n---\nBody.\n')
    await writeFile(join(cardDir, 'journal.jsonl'), '{"rev":1,"at":"2026-08-26T00:00:00Z","type":"created","by":{"kind":"human"}}\n')
    const overlayPath = join(devflowRoot, 'devflow.overlay.yml')
    await writeFile(overlayPath, [
      '- insert:',
      '    - id: devflow',
      "      name: '@deepseek-ai/dsh-devflow-filesystem'",
      '      config:',
      `        root: ${JSON.stringify(devflowRoot)}`,
      '    - id: ui-devflow',
      "      name: '@deepseek-ai/dsh-client-ui-devflow'",
      '',
    ].join('\n'))

    // The devflow packages are opt-ins outside the launcher's dependency
    // closure, so link them into the flat module fallback the scaffold's
    // profile resolves through — the same step a real deployment performs
    // with `dsh plugin add`.
    const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))
    const harnessHome = join(devflowRoot, '.dsh-home')
    const flatModules = join(harnessHome, 'profiles', 'node_modules', '@deepseek-ai')
    await mkdir(flatModules, { recursive: true })
    for (const [name, dir] of [
      ['dsh-devflow', 'packages/devflow/devflow'],
      ['dsh-devflow-filesystem', 'packages/devflow/devflow-filesystem'],
      ['dsh-client-ui-devflow', 'packages/client/ui-devflow'],
    ] as const) {
      await symlink(join(repoRoot, dir), join(flatModules, name))
    }

    scaffold = await launchWebScaffold({ extraOverlayPath: overlayPath, harnessHome })
    await seedSession(scaffold, await readFile(FIXTURE, 'utf8'), SEED_ID)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.baseUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })

    const groupRow = page.locator('[role="treeitem"]').first()
    await groupRow.waitFor({ timeout: 15_000 })
    await groupRow.click()
    const sessionRow = page.locator('[role="treeitem"]').nth(1)
    await sessionRow.waitFor({ timeout: 10_000 })
    await sessionRow.click()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    if (devflowRoot !== undefined) await rm(devflowRoot, { recursive: true, force: true })
  })

  it('shows the workspace board in the session header without a refresh', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-devflow-board'))
    const trigger = page.getByRole('button', { name: PILL_ONE })
    await trigger.waitFor({ timeout: 15_000 })
    await trigger.click()

    const board = page.getByRole('list', { name: BOARD_ARIA })
    const row = board.getByRole('listitem').first()
    await row.waitFor({ timeout: 10_000 })
    await expect.poll(() => row.textContent()).toContain('0001-demo')
    await expect.poll(() => row.textContent()).toContain('Demo card')

    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 60_000)
})
