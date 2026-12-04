import { beforeEach, describe, expect, it } from 'vitest'
import { capabilities, createDemoRuntime, resetDemo, savedCopy, state } from './demo'

beforeEach(resetDemo)

describe('host capabilities', () => {
  it('registers both-screen capabilities and updates nested reactive state', async () => {
    expect(capabilities.map((item) => item.name)).toEqual([
      'project.navigate', 'project.change_detail', 'project.add_task', 'project.submit_local_demo',
    ])
    const navigate = capabilities[0]!
    const edit = capabilities[1]!
    const add = capabilities[2]!
    await navigate.execute(navigate.schema.parse({ projectId: 'atlas' }))
    await edit.execute(edit.schema.parse({ projectId: 'atlas', field: 'status', value: 'Done' }))
    await add.execute(add.schema.parse({ projectId: 'atlas', title: 'Release notes' }))
    expect(state.selectedId).toBe('atlas')
    expect(state.projects[0]?.details.status).toBe('Done')
    expect(state.projects[0]?.tasks.at(-1)?.title).toBe('Release notes')
    expect(savedCopy('atlas')).toBeUndefined()
    expect(() => edit.schema.parse({ projectId: 'atlas', field: 'status', value: 'Bad' })).toThrow()
    expect(() => add.schema.parse({ projectId: 'atlas', title: 'ok', extra: 1 })).toThrow()
  })

  it('requires explicit runtime confirmation before simulated persistence', async () => {
    // The test supplies a model proposal without contacting the real endpoint.
    const runtime = createDemoRuntime({ propose: async () => ({ steps: [
      { capability: 'project.navigate', args: { projectId: 'harbor' } },
      { capability: 'project.submit_local_demo', args: { projectId: 'harbor' } },
    ] }) })
    const pending = await runtime.request('Save Harbor locally')
    expect(pending.status).toBe('pending')
    expect(state.selectedId).toBe('harbor')
    expect(savedCopy('harbor')).toBeUndefined()
    expect(runtime.reject().status).toBe('rejected')
    expect(savedCopy('harbor')).toBeUndefined()
    const next = await runtime.request('Save Harbor locally')
    expect(next.status).toBe('pending')
    expect((await runtime.confirm()).status).toBe('completed')
    expect(savedCopy('harbor')?.savedRevision).toBe(1)
    expect(state.lastSaved).toContain('LOCAL DEMO')
  })
})
