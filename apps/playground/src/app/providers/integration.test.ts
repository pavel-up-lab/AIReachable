import { describe, expect, it, vi } from 'vitest'
import { createPlaygroundOptions, externalPlanOptions } from './integration'
import { capabilities } from '../../features/project-actions'
import { getDemoContext } from '../../entities/project'

describe('application integration', () => {
  it('passes host capabilities, fresh context and configured planner to the runtime', () => {
    const options = createPlaygroundOptions(capabilities, {
      baseUrl: 'https://models.example/v1',
      model: 'test-model',
      protocol: 'compact',
    })
    expect(options.capabilities).toBe(capabilities)
    expect(options.getContext()).toEqual(getDemoContext())
    expect(options.planner).toHaveProperty('propose')
  })

  it('exposes current context and capability guidance without a local model', async () => {
    const propose = vi.spyOn(externalPlanOptions.planner, 'propose')
    const { CapabilityRuntime } = await import('@aireachable/core')
    const runtime = new CapabilityRuntime(externalPlanOptions)
    const description = runtime.describe()

    expect(description.context).toEqual(getDemoContext())
    expect(description.capabilities.map(({ name }) => name)).toEqual(
      capabilities.map(({ name }) => name),
    )
    expect(
      description.capabilities.find(({ name }) => name === 'project.create'),
    ).toHaveProperty('parameters')

    const result = await runtime.submit({
      steps: [{ capability: 'project.create', args: {} }],
    })

    expect(result).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(propose).not.toHaveBeenCalled()
    propose.mockRestore()
  })
})
