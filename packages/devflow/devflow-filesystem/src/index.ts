/**
 * Filesystem Service Provider for the devflow seam. Cards live under
 * `<root>/tasks/<id>/` as a `card.md` (YAML frontmatter projection + Markdown
 * body) plus an append-only `journal.jsonl`, the authoritative history. Reads
 * replay the journal through the Definition's fold; a structurally invalid
 * journal fails loudly with its file and line, and a drifted frontmatter
 * projection is warned and overridden, never adopted.
 * @module @deepseek-ai/dsh-devflow-filesystem
 */

import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { parse as parseYaml } from 'yaml'
import DevflowStore, { decodeJournalEntry, DevflowCardId, foldJournal, isCardLocation } from '@deepseek-ai/dsh-devflow'
import type { CardFilter, DevCard, DevflowJournalEntry, JournalFoldState } from '@deepseek-ai/dsh-devflow'

/** Filesystem provider configuration. */
export interface Config {
  /** Devflow root directory; a relative path resolves against the process cwd. */
  root?: string
}

/** Schemastery validator supplying the provider defaults. */
export const Config: z<Config> = z.object({
  root: z.string().default('.devflow'),
})

/** Card directory names: `<seq>-<slug>`, stable from creation. */
const CARD_DIRECTORY = /^[0-9]+-[a-z0-9][a-z0-9-]*$/

/**
 * Filesystem-backed `ctx.devflow` implementation (read side).
 *
 * Slice scope: `list`/`read` only; transitions arrive with the write-path
 * slice. Reads go through plain node filesystem calls — the devflow root is
 * workspace state the harness itself owns, like session persistence.
 */
export class FilesystemDevflowStore extends DevflowStore {
  static Config: z<Config> = Config

  private readonly root: string

  constructor(ctx: Context, config: Config) {
    super(ctx)
    this.root = resolve(config.root ?? '.devflow')
  }

  /**
   * List the cards under `<root>/tasks`, ordered by id.
   * @param filter - optional narrowing; omitted lists every card.
   * @returns the cards whose current location passes the filter.
   */
  async list(filter?: CardFilter): Promise<DevCard[]> {
    const tasksDir = join(this.root, 'tasks')
    let entries
    try {
      entries = await readdir(tasksDir, { withFileTypes: true, encoding: 'utf8' })
    } catch (error) {
      if (isAbsentPathError(error)) return []
      throw error
    }
    const cards: DevCard[] = []
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || !CARD_DIRECTORY.test(entry.name)) continue
      const card = await this.loadCard(DevflowCardId(entry.name))
      if (filter?.stage !== undefined && card.stage !== filter.stage) continue
      cards.push(card)
    }
    return cards
  }

  /**
   * Read one card by id.
   * @param id - the card id (its directory name).
   * @returns the card with journal-derived state.
   * @throws {Error} when the card directory or a required file is missing.
   */
  async read(id: DevflowCardId): Promise<DevCard> {
    return await this.loadCard(id)
  }

  private async loadCard(id: DevflowCardId): Promise<DevCard> {
    const directory = join(this.root, 'tasks', id)
    const journalPath = join(directory, 'journal.jsonl')
    const state = foldJournalFile(journalPath, await readRequired(journalPath, `card ${id}`))
    const cardPath = join(directory, 'card.md')
    const parsed = parseCardFile(cardPath, await readRequired(cardPath, `card ${id}`))
    this.warnProjectionDrift(id, cardPath, parsed.frontmatter, state)
    return {
      id,
      title: parsed.title,
      stage: state.stage,
      stageRevision: state.revision,
      ...state.blockedFrom !== undefined ? { blockedFrom: state.blockedFrom } : {},
      body: parsed.body,
      path: cardPath,
      artifacts: state.artifacts,
    }
  }

  private warnProjectionDrift(
    id: DevflowCardId,
    cardPath: string,
    frontmatter: Record<string, unknown>,
    state: JournalFoldState,
  ): void {
    const drifts: string[] = []
    const projectedStage = frontmatter.stage
    if (projectedStage !== undefined && projectedStage !== state.stage) {
      drifts.push(`stage ${JSON.stringify(projectedStage)} (journal: "${state.stage}")`)
    }
    const projectedRevision = frontmatter.stageRevision
    if (projectedRevision !== undefined && projectedRevision !== state.revision) {
      drifts.push(`stageRevision ${JSON.stringify(projectedRevision)} (journal: ${state.revision})`)
    }
    if (drifts.length === 0) return
    this.ctx.logger.warn(`devflow: projection drift for card ${id} at ${cardPath}: ${drifts.join('; ')}; the journal wins`)
  }
}

export default FilesystemDevflowStore

interface ParsedCardFile {
  title: string
  frontmatter: Record<string, unknown>
  body: string
}

/**
 * Decode and fold one journal file, attributing every failure to its line.
 * @param path - the journal path, used in failure messages.
 * @param text - the complete journal text.
 * @returns the folded card state.
 * @throws {Error} `path:line` prefixed decode failures, `path` prefixed fold failures.
 */
export function foldJournalFile(path: string, text: string): JournalFoldState {
  const entries: DevflowJournalEntry[] = []
  const lines = text.split('\n')
  for (const [index, line] of lines.entries()) {
    if (line.trim().length === 0) continue
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch (error) {
      throw new Error(`${path}:${index + 1}: invalid JSON: ${message(error)}`)
    }
    try {
      entries.push(decodeJournalEntry(value))
    } catch (error) {
      throw new Error(`${path}:${index + 1}: ${message(error)}`)
    }
  }
  try {
    return foldJournal(entries)
  } catch (error) {
    throw new Error(`${path}: ${message(error)}`)
  }
}

/**
 * Parse a card file into frontmatter and body; the frontmatter is a projection
 * whose only required field is `title`.
 * @param path - the card file path, used in failure messages.
 * @param raw - the complete card file text.
 * @returns the parsed card file.
 * @throws {Error} when the frontmatter block or its `title` is missing or invalid.
 */
export function parseCardFile(path: string, raw: string): ParsedCardFile {
  const parsed = splitFrontmatter(raw)
  if (parsed === undefined) {
    throw new Error(`${path}: card file must start with a YAML frontmatter block`)
  }
  let data: unknown
  try {
    data = parseYaml(parsed.yaml)
  } catch (error) {
    throw new Error(`${path}: invalid YAML frontmatter: ${message(error)}`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`${path}: frontmatter must be a YAML mapping`)
  }
  const frontmatter = data as Record<string, unknown>
  const title = frontmatter.title
  if (typeof title !== 'string' || title.length === 0) {
    throw new Error(`${path}: frontmatter requires a non-empty "title"`)
  }
  const stage = frontmatter.stage
  if (stage !== undefined && !isCardLocation(stage)) {
    throw new Error(`${path}: frontmatter "stage" is not a stage or "blocked"`)
  }
  return { title, frontmatter, body: parsed.body.trim() }
}

function splitFrontmatter(raw: string): { yaml: string; body: string } | undefined {
  const lines = raw.split('\n')
  if (lines[0]?.trimEnd() !== '---') return undefined
  for (let index = 1; index < lines.length; index++) {
    if (lines[index]?.trimEnd() === '---') {
      return { yaml: lines.slice(1, index).join('\n'), body: lines.slice(index + 1).join('\n') }
    }
  }
  return undefined
}

async function readRequired(path: string, owner: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (isAbsentPathError(error)) {
      throw new Error(`devflow: ${owner} is missing its required file ${path}`)
    }
    throw error
  }
}

function isAbsentPathError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && (error.code === 'ENOENT' || error.code === 'ENOTDIR')
}

function message(error: unknown): string {
  /* v8 ignore next -- JSON.parse, yaml, and the journal fold throw Error instances; String() guards a hostile custom throw. */
  return error instanceof Error ? error.message : String(error)
}
