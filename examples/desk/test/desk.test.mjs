import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarizePlan } from '@aireachable/core'
import { createDesk } from '../dist/index.js'

const planner = {
  propose: async () => ({
    steps: [
      { capability: 'note.open', args: { id: 'n1' } },
      { capability: 'note.archive', args: { id: 'n1' } },
    ],
  }),
}

test('a framework-free host can navigate, pause, and archive only after confirmation', async () => {
  const { desk, runtime } = createDesk(planner)
  const pending = await runtime.request('Archive Release notes')
  assert.equal(pending.status, 'pending')
  assert.equal(desk.currentId, 'n1')
  assert.equal(desk.notes[0].archived, false)
  assert.deepEqual(desk.archivedIds, [])
  const completed = await runtime.confirm()
  assert.equal(completed.status, 'completed')
  assert.deepEqual(
    completed.completed.map(({ step }) => step.capability),
    ['note.open', 'note.archive'],
  )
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
  assert.deepEqual(summarizePlan(result), {
    status: 'failed',
    completed: [{ index: 0, capability: 'note.open' }],
    current: {
      index: 1,
      capability: 'note.archive',
      state: 'failed',
      reason: 'denied',
      outcomeUnknown: false,
    },
    remaining: [],
  })
  assert.equal(desk.notes[0].archived, false)
  assert.deepEqual(desk.archivedIds, [])
})

test('invalid model args never reach host functions', async () => {
  const { desk, runtime } = createDesk({
    propose: async () => ({
      steps: [{ capability: 'note.open', args: { id: 'n1', extra: true } }],
    }),
  })
  const result = await runtime.request('Open a note')
  assert.equal(result.status, 'failed')
  assert.equal(result.failed.reason, 'invalid_args')
  assert.equal(desk.currentId, null)
})

test('nested checklist fields are validated before the host action runs', async () => {
  const steps = (items) => [
    { capability: 'note.open', args: { id: 'n1' } },
    { capability: 'note.setChecklist', args: { note: { id: 'n1' }, items } },
  ]
  const valid = createDesk({
    propose: async () => ({
      steps: steps([{ title: 'Review API' }, { title: 'Publish docs' }]),
    }),
  })
  assert.equal((await valid.runtime.request('Prepare the release')).status, 'completed')
  assert.deepEqual(valid.desk.notes[0].checklist, ['Review API', 'Publish docs'])

  for (const items of [
    [{ title: 'Review API', unexpected: true }],
    [{ title: '' }],
    [{ title: 3 }],
    [],
  ]) {
    const { desk, runtime } = createDesk({
      propose: async () => ({ steps: steps(items) }),
    })
    const result = await runtime.request('Prepare the release')
    assert.equal(result.status, 'failed')
    assert.equal(result.failed.reason, 'invalid_args')
    assert.deepEqual(
      result.completed.map(({ step }) => step.capability),
      ['note.open'],
    )
    assert.deepEqual(desk.notes[0].checklist, [])
  }
})
