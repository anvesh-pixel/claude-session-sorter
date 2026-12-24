import type { EngineInterface, Register } from 'claude-code'

// Origins that mean "the person typed this": terminal, phone/web bridge, desktop app (SDK host).
const USER_ORIGINS = new Set(['composer', 'bridge', 'sdk'])
// Written by 0.2.x: ids already asked about. Read only, so an update never re-asks.
const LEGACY_KEY = 'asked-sessions'
const STORE_KEY = 'nudges'
const KEEP = 500
// The first turn can be a slash command, or be interrupted before the sorter runs.
// So: look at the first few prompts, and remind at most twice per session.
const MAX_TURNS = 3
const MAX_NUDGES = 2

const CONTEXT = [
  'session-sorter: this new session has not been filed yet.',
  'Handle the request fully first. Then, as the LAST step of this turn (before wrap_up / your closing message),',
  'invoke the session-sorter skill (Skill tool; listed as `session-sorter:session-sorter` or `session-sorter`) and follow it: it skips silently if this session is already in a',
  'sidebar section or was started by another session, otherwise files it or asks the user once, as the skill and its rules file say.',
  'If no mcp__ccd_sidebar__* tools are listed or deferred (no sidebar), ignore this note entirely and say nothing about it.',
].join(' ')

// [session id, reminders sent]; MAX_NUDGES also stands for "answered, leave it alone".
type Entry = [string, number]

const isEntry = (x: unknown): x is Entry =>
  Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number'

const read = (stored: unknown): Entry[] => (Array.isArray(stored) ? stored.filter(isEntry) : [])

const write = (entries: Entry[], id: string, count: number): Entry[] =>
  [...entries.filter(([key]) => key !== id), [id, count] as Entry].slice(-KEEP)

// Filed or answered: never remind this session again.
const settle = async ($: EngineInterface): Promise<void> => {
  const id = await $.session.id()
  await $.store.set(STORE_KEY, write(read(await $.store.get(STORE_KEY)), id, MAX_NUDGES))
}

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta || !USER_ORIGINS.has(e.origin.kind)) {
      return next(e)
    }

    if ((await $.session.turns()) > MAX_TURNS) {
      return next(e)
    }

    const id = await $.session.id()
    const legacy = await $.store.get(LEGACY_KEY)
    if (Array.isArray(legacy) && legacy.includes(id)) {
      return next(e)
    }

    const entries = read(await $.store.get(STORE_KEY))
    const sent = entries.find(([key]) => key === id)?.[1] ?? 0
    if (sent >= MAX_NUDGES) {
      return next(e)
    }

    await $.store.set(STORE_KEY, write(entries, id, sent + 1))

    return next({ ...e, context: [...(e.context ?? []), CONTEXT] })
  }).catch(($, e, next) => next(e))

  // The sorter's question got an answer, "No section" included.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const ran = await next(e)
    const isSorter = e.questions.some(q => q.header === 'Section')
    if (isSorter && ran.deny === undefined && ran.isError !== true) {
      await settle($)
    }

    return ran
  }).catch(($, e, next) => next(e))

  // Auto-filed, or moved on request: there is nothing left to ask.
  on('tool.call', { tool: 'mcp__ccd_sidebar__move_sessions' }, async ($, e, next) => {
    const ran = await next(e)
    const ids: unknown = (e as { session_ids?: unknown }).session_ids
    if (Array.isArray(ids) && ids.includes('self') && ran.deny === undefined && ran.isError !== true) {
      await settle($)
    }

    return ran
  }).catch(($, e, next) => next(e))
}
