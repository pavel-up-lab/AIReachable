import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDesk } from '../dist/index.js'

const planner = { propose: async () => ({ steps: [
  { capability: 'note.open', args: { id: 'n1' } },
  { capability: 'note.archive', args: { id: 'n1' } },
] }) }

test('a framework-free host can navigate, pause, and archive only after confirmation', async () => {
  const { desk, runtime } = createDesk(planner)
  const pending = await runtime.request('Archive Release notes')
  assert.equal(pending.status, 'pending')
  assert.equal(desk.currentId, 'n1')
  assert.equal(desk.notes[0].archived, false)
  assert.deepEqual(desk.archivedIds, [])
  const completed = await runtime.confirm()
  assert.equal(completed.status, 'completed')
  assert.deepEqual(completed.completed.map(({ step }) => step.capability), ['note.open', 'note.archive'])
  assert.equal(desk.notes[0].archived, true)
  assert.deepEqual(desk.archivedIds, ['n1'])
})

test('rejecting the confirmation leaves only the completed navigation', async () => {
  const { desk, runtime } = createDesk(planner)
  assert.equal((await runtime.request('Archive note')).status, 'pending')
  const result = runtime.reject()
  assert.equal(result.status, 'rejected')
  assert.equal(result.completed.length, 1)
  assert.equal(desk.notes[0].archived, false)
  assert.deepEqual(desk.archivedIds, [])
})

test('permission revoked without changing planner context prevents the archive', async () => {
  const { desk, runtime } = createDesk(planner)
  assert.equal((await runtime.request('Archive note')).status, 'pending')
  desk.canArchive = false
  const result = await runtime.confirm()
  assert.equal(result.status, 'failed')
  assert.equal(result.failed.reason, 'denied')
  assert.equal(result.failed.outcomeUnknown, false)
  assert.equal(result.completed.length, 1)
  assert.equal(desk.notes[0].archived, false)
  assert.deepEqual(desk.archivedIds, [])
})

test('invalid model args never reach host functions', async () => {
  const { desk, runtime } = createDesk({ propose: async () => ({ steps: [
    { capability: 'note.open', args: { id: 'n1', extra: true } },
  ] }) })
  const result = await runtime.request('Open a note')
  assert.equal(result.status, 'failed')
  assert.equal(result.failed.reason, 'invalid_args')
  assert.equal(desk.currentId, null)
})
