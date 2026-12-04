import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, watchEffect } from 'vue'
import { useCapabilityRuntime } from '@capability-runtime/vue'
import { capabilities, createDemoOptions, createDemoRuntime } from '../index'
import { resetDemo, state } from '../../../entities/project'

beforeEach(resetDemo)
afterEach(() => vi.restoreAllMocks())

function mockPost() {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 101 }), {
    status: 201, headers: { 'Content-Type': 'application/json' },
  }))
}

describe('host capabilities', () => {
  it('registers both-screen capabilities and updates nested reactive state', async () => {
    expect(capabilities.map((item) => item.name)).toEqual([
      'project.navigate', 'project.change_detail', 'project.add_task', 'project.submit_mock_api',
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
    expect(state.projects[0]?.acknowledgedRequests).toBe(0)
    expect(() => edit.schema.parse({ projectId: 'atlas', field: 'status', value: 'Bad' })).toThrow()
    expect(() => add.schema.parse({ projectId: 'atlas', title: 'ok', extra: 1 })).toThrow()
  })

  it('requires confirmation before a real HTTP POST to the mock API', async () => {
    const fetchMock = mockPost()
    // The test supplies a model proposal without contacting the real endpoint.
    const runtime = createDemoRuntime({ propose: async () => ({ steps: [
      { capability: 'project.navigate', args: { projectId: 'harbor' } },
      { capability: 'project.submit_mock_api', args: { projectId: 'harbor' } },
    ] }) })
    const pending = await runtime.request('Submit Harbor to mock API')
    expect(pending.status).toBe('pending')
    expect(state.selectedId).toBe('harbor')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(runtime.reject().status).toBe('rejected')
    expect(fetchMock).not.toHaveBeenCalled()
    const next = await runtime.request('Submit Harbor to mock API')
    expect(next.status).toBe('pending')
    expect((await runtime.confirm()).status).toBe('completed')
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://jsonplaceholder.typicode.com/posts')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toMatchObject({ title: 'Harbor migration', userId: 1 })
    expect(state.projects[1]?.acknowledgedRequests).toBe(1)
    expect(state.lastResponse).toContain('nothing was saved remotely')
  })

  it('drives reactive navigation, editing, and mock HTTP confirmation through the Vue adapter', async () => {
    const fetchMock = mockPost()
    const scope = effectScope()
    const adapter = scope.run(() => useCapabilityRuntime(createDemoOptions({
      propose: async () => ({ steps: [
        { capability: 'project.navigate', args: { projectId: 'atlas' } },
        { capability: 'project.change_detail', args: { projectId: 'atlas', field: 'status', value: 'Done' } },
        { capability: 'project.add_task', args: { projectId: 'atlas', title: 'Publish release notes' } },
        { capability: 'project.submit_mock_api', args: { projectId: 'atlas' } },
      ] }),
    })))!
    const observed: string[] = []
    scope.run(() => watchEffect(() => {
      observed.push(`${state.selectedId ?? 'list'}:${state.projects[0]?.details.status}:${adapter.status.value?.status ?? 'empty'}`)
    }, { flush: 'sync' }))

    try {
      expect(adapter.status.value).toBeNull()
      expect((await adapter.request('Publish Atlas')).status).toBe('pending')
      expect(adapter.busy.value).toBe(false)
      expect(adapter.error.value).toBeNull()
      expect(state.projects[0]?.tasks.at(-1)?.title).toBe('Publish release notes')
      expect(fetchMock).not.toHaveBeenCalled()
      expect(observed).toContain('atlas:Done:pending')

      expect((await adapter.confirm()).status).toBe('completed')
      expect(adapter.status.value?.status).toBe('completed')
      expect(fetchMock).toHaveBeenCalledOnce()
      expect(JSON.parse((fetchMock.mock.calls[0]![1]?.body as string)).body).toContain('Publish release notes')
      expect(state.projects[0]?.acknowledgedRequests).toBe(1)
      expect(observed).toContain('atlas:Done:completed')
    } finally {
      scope.stop()
    }
  })

  it('stops and reports uncertain outcome if the mock API request fails', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const runtime = createDemoRuntime({ propose: async () => ({ steps: [
      { capability: 'project.navigate', args: { projectId: 'atlas' } },
      { capability: 'project.submit_mock_api', args: { projectId: 'atlas' } },
    ] }) })
    expect((await runtime.request('Submit Atlas')).status).toBe('pending')
    const result = await runtime.confirm()
    expect(result.status).toBe('failed')
    if (result.status === 'failed') {
      expect(result.completed).toHaveLength(1)
      expect(result.failed.reason).toBe('execution_error')
      expect(result.failed.outcomeUnknown).toBe(true)
    }
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(state.projects[0]?.acknowledgedRequests).toBe(0)
    expect(state.lastResponse).toBe('')
  })
})
