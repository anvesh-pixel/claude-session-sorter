import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

// Stands for the engine beneath the mod: a session at `turns`, and a store.
const engine = (on: On, start: Record<string, unknown> = {}) => {
  const state = { turns: 1, store: { ...start } as Record<string, unknown>, notes: 0, isError: false }
  on('session.turns', () => ({ value: state.turns }))
  on('session.id', () => ({ value: 's1' }))
  on('store.get', (_, e) => ({ value: state.store[e.key] as never }))
  on('store.set', (_, e) => {
    state.store[e.key] = e.value
    return { value: undefined }
  })
  on('prompt.submit', (_, e) => {
    state.notes += (e.context ?? []).filter(c => c.startsWith('session-sorter:')).length
    return { text: e.text }
  })
  on('tool.call', () => (state.isError ? { result: 'dismissed', isError: true } : { result: {} }) as never)
  return state
}

const typed = { text: 'hi', origin: { kind: 'composer' }, wait: false } as const
const ask = {
  tool: 'AskUserQuestion',
  questions: [{ header: 'Section', question: 'Where?', multiSelect: false, options: [] }],
} as never

test('reminds on the first prompt, retries once, then stops', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit(typed)
  expect(s.notes).toBe(1)
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(2)
  s.turns = 3
  await $.prompt.submit(typed)
  expect(s.notes).toBe(2)
})

test('an answered question ends the reminders', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit(typed)
  await $.tool.call(ask)
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(1)
})

test('an unanswered question is retried', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit(typed)
  s.isError = true
  await $.tool.call(ask)
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(2)
})

test('a session past the window is left alone', async ($, on) => {
  const s = engine(on)
  s.turns = 4
  await $.prompt.submit(typed)
  expect(s.notes).toBe(0)
})

test('a session 0.2 already asked is left alone', async ($, on) => {
  const s = engine(on, { 'asked-sessions': ['s1'] })
  await $.prompt.submit(typed)
  expect(s.notes).toBe(0)
})

test('scheduled runs get no reminder', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit({ text: 'hi', origin: { kind: 'scheduled-trigger' } } as never)
  expect(s.notes).toBe(0)
})

test('a slash command first still gets a reminder on the next prompt', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit({ ...typed, text: '/init', command: 'init' } as never)
  expect(s.notes).toBe(0)
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(1)
})

const move = (ids: string[]) =>
  ({ tool: 'mcp__ccd_sidebar__move_sessions', session_ids: ids, section_id: 'x' }) as never

test('auto-filing this session ends the reminders', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit(typed)
  await $.tool.call(move(['self']))
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(1)
})

test('moving only other sessions, or a failed move, does not', async ($, on) => {
  const s = engine(on)
  await $.prompt.submit(typed)
  await $.tool.call(move(['local_other']))
  s.isError = true
  await $.tool.call(move(['self']))
  s.turns = 2
  await $.prompt.submit(typed)
  expect(s.notes).toBe(2)
})
