import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COUNTER_REQUEST, createCounter, createModelPlanner } from '../dist/index.js'

test('a local counter runs without UI or network', async () => {
  const { state, runtime } = createCounter()
  assert.equal((await runtime.request(COUNTER_REQUEST)).status, 'completed')
  assert.equal(state.count, 2)
})

test('model mode uses the real provider contract without making a network request during setup', () => {
  const { runtime } = createCounter(createModelPlanner())
  assert.equal(typeof runtime.request, 'function')
})

test('an invalid proposal does not change the counter', async () => {
  const { state, runtime } = createCounter({
    propose: async () => ({
      steps: [{ capability: 'counter.add', args: { amount: -1 } }],
    }),
  })
  const result = await runtime.request('Subtract one')
  assert.equal(result.status, 'failed')
  assert.equal(result.failed.reason, 'invalid_args')
  assert.equal(state.count, 0)
})

test('a planner cannot bypass the declared capability', async () => {
  const { state, runtime } = createCounter({
    propose: async () => ({
      steps: [{ capability: 'counter.set', args: { count: 999 } }],
    }),
  })
  assert.equal((await runtime.request('Set to 999')).status, 'invalid_plan')
  assert.equal(state.count, 0)
})
