import { describe, expect, it } from 'vitest'
import { createPlaygroundOptions } from './integration'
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
})
