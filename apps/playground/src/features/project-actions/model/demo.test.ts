import { beforeEach, describe, expect, it } from 'vitest'
import { capabilities, createDemoRuntime } from '../index'
import {
  createProject,
  deleteProject,
  getDemoContext,
  resetDemo,
  state,
  table,
  updateProject,
  visibleProjects,
} from '../../../entities/project'

beforeEach(resetDemo)

const fields = {
  name: 'Release center',
  summary: 'Coordinate the product launch.',
  owner: 'Morgan',
  status: 'Planning' as const,
  dueDate: '2027-01-15',
}

describe('front-end project workspace', () => {
  it('creates, edits and deletes local records without any backend', () => {
    const created = createProject(fields)
    expect(state.projects).toHaveLength(4)
    updateProject(created.id, { ...fields, status: 'Done', name: 'Released' })
    expect(state.projects.find(({ id }) => id === created.id)).toMatchObject({
      name: 'Released',
      status: 'Done',
    })
    state.selectedId = created.id
    deleteProject(created.id)
    expect(state.projects).toHaveLength(3)
    expect(state.selectedId).toBeNull()
    expect(() => createProject({ ...fields, dueDate: '2027-02-31' })).toThrow()
    resetDemo()
    expect(state.projects).toHaveLength(3)
  })

  it('registers local CRUD capabilities with strict argument validation', () => {
    expect(capabilities.map(({ name }) => name)).toEqual([
      'project.navigate',
      'project.search',
      'project.filter',
      'project.show_list',
      'project.create',
      'project.edit',
      'project.delete',
      'project.add_task',
    ])
    expect(capabilities.every(({ effect }) => effect === 'local')).toBe(true)
    const create = capabilities.find(({ name }) => name === 'project.create')!
    const schema = create.schema
    if (!('parse' in schema)) throw new Error('expected legacy fixture schema')
    expect(() => schema.parse({ ...fields, unexpected: true })).toThrow()
    expect(() => schema.parse({ ...fields, name: '' })).toThrow()
  })

  it('lets the assistant create and edit records only after confirmation', async () => {
    const runtime = createDemoRuntime({
      propose: async () => ({
        steps: [{ capability: 'project.create', args: fields }],
      }),
    })
    expect((await runtime.request('Create a release center')).status).toBe('pending')
    expect(state.projects).toHaveLength(3)
    expect((await runtime.confirm()).status).toBe('completed')
    expect(state.projects).toHaveLength(4)
    const id = state.projects.at(-1)!.id
    const editing = createDemoRuntime({
      propose: async () => ({
        steps: [
          {
            capability: 'project.edit',
            args: { ...fields, projectId: id, status: 'Done' },
          },
        ],
      }),
    })
    expect((await editing.request('Mark it done')).status).toBe('pending')
    expect(state.projects.at(-1)?.status).toBe('Planning')
    expect((await editing.confirm()).status).toBe('completed')
    expect(state.projects.at(-1)?.status).toBe('Done')
  })

  it('rejects deletion without removing a record', async () => {
    const runtime = createDemoRuntime({
      propose: async () => ({
        steps: [{ capability: 'project.delete', args: { projectId: 'atlas' } }],
      }),
    })
    expect((await runtime.request('Delete Atlas')).status).toBe('pending')
    expect(runtime.reject().status).toBe('rejected')
    expect(state.projects.some(({ id }) => id === 'atlas')).toBe(true)
    expect((await runtime.request('Delete Atlas')).status).toBe('pending')
    expect((await runtime.confirm()).status).toBe('completed')
    expect(state.projects.some(({ id }) => id === 'atlas')).toBe(false)
  })

  it('runs safe navigation and task addition without confirmation', async () => {
    const runtime = createDemoRuntime({
      propose: async () => ({
        steps: [
          { capability: 'project.navigate', args: { projectId: 'harbor' } },
          {
            capability: 'project.add_task',
            args: { projectId: 'harbor', title: 'Review docs' },
          },
        ],
      }),
    })
    expect((await runtime.request('Open Harbor and add a task')).status).toBe(
      'completed',
    )
    expect(state.selectedId).toBe('harbor')
    expect(state.projects.find(({ id }) => id === 'harbor')?.tasks.at(-1)?.title).toBe(
      'Review docs',
    )
  })

  it('lets the model search and filter the same table as the UI, then return from details', async () => {
    const runtime = createDemoRuntime({
      propose: async () => ({
        steps: [
          { capability: 'project.navigate', args: { projectId: 'atlas' } },
          { capability: 'project.search', args: { query: 'Leo' } },
          { capability: 'project.filter', args: { status: 'Planning' } },
          { capability: 'project.navigate', args: { projectId: 'harbor' } },
          { capability: 'project.show_list', args: {} },
        ],
      }),
    })
    expect(
      (await runtime.request('Find Leo’s planning projects, open Harbor and go back'))
        .status,
    ).toBe('completed')
    expect(state.selectedId).toBeNull()
    expect(table).toMatchObject({ query: 'Leo', filter: 'Planning' })
    expect(visibleProjects().map(({ id }) => id)).toEqual(['harbor'])
    expect(getDemoContext()).toMatchObject({
      screen: 'list',
      table: { query: 'Leo', filter: 'Planning', visibleProjectIds: ['harbor'] },
    })
  })

  it('rejects invalid table controls and keeps the view unchanged', async () => {
    for (const step of [
      { capability: 'project.filter', args: { status: 'Archived' } },
      { capability: 'project.search', args: { query: 'x'.repeat(121) } },
      { capability: 'project.show_list', args: { unexpected: true } },
    ]) {
      state.selectedId = 'atlas'
      const runtime = createDemoRuntime({ propose: async () => ({ steps: [step] }) })
      const result = await runtime.request('Change the table')
      expect(result.status).toBe('failed')
      expect(state.selectedId).toBe('atlas')
      expect(table).toMatchObject({ query: '', filter: 'All' })
    }
  })
})
