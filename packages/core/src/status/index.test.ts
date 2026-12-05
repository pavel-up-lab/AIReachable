import { describe, expect, it } from 'vitest'
import {
  isFailure,
  isPending,
  progress,
  summarizePlan,
  type RuntimeStatus,
} from '../index.js'

describe('status helpers', () => {
  it('narrows pending and failure without modifying statuses', () => {
    const statuses: RuntimeStatus[] = [
      {
        status: 'pending',
        pending: { index: 0, step: { capability: 'save', args: {} } },
        effect: 'backend',
        plan: [{ capability: 'save', args: {} }],
        completed: [],
        unattempted: [{ capability: 'save', args: {} }],
      },
      {
        status: 'failed',
        failed: {
          index: 1,
          step: { capability: 'save', args: {} },
          reason: 'denied',
          outcomeUnknown: false,
        },
        completed: [{ index: 0, step: { capability: 'open', args: {} } }],
        unattempted: [],
      },
    ]
    if (isPending(statuses[0]!)) expect(statuses[0].effect).toBe('backend')
    if (isFailure(statuses[1]!)) expect(statuses[1].failed.reason).toBe('denied')
    expect(progress(statuses[1]!)).toEqual({
      completed: statuses[1]!.completed,
      unattempted: [],
    })
  })

  it('distinguishes completed, current and remaining steps for each outcome', () => {
    const open = { capability: 'note.open', args: { id: 'secret' } }
    const save = { capability: 'note.save', args: { token: 'secret' } }
    const notify = { capability: 'note.notify', args: {} }
    const completed = [{ index: 0, step: open }]
    const pending: RuntimeStatus = {
      status: 'pending',
      completed,
      pending: { index: 1, step: save },
      effect: 'backend',
      plan: [open, save, notify],
      unattempted: [save, notify],
    }
    const failed: RuntimeStatus = {
      status: 'failed',
      completed,
      failed: { index: 1, step: save, reason: 'execution_error', outcomeUnknown: true },
      unattempted: [notify],
    }
    const rejected: RuntimeStatus = {
      status: 'rejected',
      completed,
      declined: { index: 1, step: save },
      unattempted: [save, notify],
    }
    const base = {
      completed: [{ index: 0, capability: 'note.open' }],
      remaining: [{ capability: 'note.notify' }],
    }
    expect(summarizePlan(pending)).toEqual({
      status: 'pending',
      ...base,
      current: { index: 1, capability: 'note.save', state: 'pending' },
    })
    expect(summarizePlan(failed)).toEqual({
      status: 'failed',
      ...base,
      current: {
        index: 1,
        capability: 'note.save',
        state: 'failed',
        reason: 'execution_error',
        outcomeUnknown: true,
      },
    })
    expect(summarizePlan(rejected)).toEqual({
      status: 'rejected',
      ...base,
      current: { index: 1, capability: 'note.save', state: 'rejected' },
    })
    expect(
      summarizePlan({
        status: 'completed',
        completed: [...completed, { index: 1, step: save }],
        unattempted: [],
      }),
    ).toEqual({
      status: 'completed',
      completed: [
        { index: 0, capability: 'note.open' },
        { index: 1, capability: 'note.save' },
      ],
      current: null,
      remaining: [],
    })
    expect(
      summarizePlan({ status: 'invalid_plan', completed: [], unattempted: [] }),
    ).toEqual({
      status: 'invalid_plan',
      completed: [],
      current: null,
      remaining: [],
    })
    expect(JSON.stringify(summarizePlan(failed))).not.toContain('secret')
    expect(failed.failed.step.args).toEqual({ token: 'secret' })
  })
})
