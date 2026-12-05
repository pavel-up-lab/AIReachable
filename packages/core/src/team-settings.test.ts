import { describe, expect, it, vi } from 'vitest'
import {
  CapabilityRuntime,
  type Capability,
  type PlanRequest,
  type Step,
} from './index.js'

type Screen = 'home' | 'team-settings'
type Team = {
  id: string
  members: { profile: { id: string; role: string } }[]
  notifications: { channel: string; enabled: boolean }[]
  revision: number
  exists: boolean
}

function exact<T extends Record<string, unknown>>(
  input: unknown,
  keys: (keyof T)[],
  valid: (value: Record<string, unknown>) => boolean,
): T {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(input, key)) ||
    !valid(input as Record<string, unknown>)
  )
    throw new Error('invalid arguments')
  return input as T
}

const noArgs = {
  parse: (input: unknown) => exact<Record<string, never>>(input, [], () => true),
}
const roleArgs = {
  parse: (input: unknown) =>
    exact<{ memberId: string; role: string }>(
      input,
      ['memberId', 'role'],
      ({ memberId, role }) => typeof memberId === 'string' && typeof role === 'string',
    ),
}
const notificationArgs = {
  parse: (input: unknown) =>
    exact<{ channel: string; enabled: boolean }>(
      input,
      ['channel', 'enabled'],
      ({ channel, enabled }) =>
        typeof channel === 'string' && typeof enabled === 'boolean',
    ),
}

const open = { capability: 'team.openSettings', args: {} }
const promote = {
  capability: 'team.setMemberRole',
  args: { memberId: 'm1', role: 'admin' },
}
const disableEmail = {
  capability: 'team.setNotification',
  args: { channel: 'email', enabled: false },
}
const remove = { capability: 'team.delete', args: {} }

function teamPage(steps: Step[], options: { failDelete?: boolean } = {}) {
  let screen: Screen = 'home'
  const team: Team = {
    id: 'team-7',
    members: [{ profile: { id: 'm1', role: 'viewer' } }],
    notifications: [{ channel: 'email', enabled: true }],
    revision: 1,
    exists: true,
  }
  const calls: string[] = []
  const getContext = () => ({
    screen,
    team: {
      id: team.id,
      members: team.members.map(({ profile }) => ({ profile: { ...profile } })),
      notifications: team.notifications.map((setting) => ({ ...setting })),
      revision: team.revision,
      exists: team.exists,
    },
  })
  const capabilities: Capability<unknown>[] = [
    {
      name: 'team.openSettings',
      description: 'Navigate from home to team administration',
      effect: 'local',
      confirmation: 'none',
      schema: noArgs,
      available: () => screen === 'home' && team.exists,
      execute: () => {
        calls.push('open')
        screen = 'team-settings'
      },
    },
    {
      name: 'team.setMemberRole',
      description: 'Change a nested team member role',
      parameters: { memberId: 'member id', role: 'new role' },
      effect: 'local',
      confirmation: 'none',
      schema: roleArgs,
      available: (args: unknown) => {
        const { memberId } = args as { memberId: string }
        return (
          screen === 'team-settings' &&
          team.exists &&
          team.members.some(({ profile }) => profile.id === memberId)
        )
      },
      execute: (args: unknown) => {
        const { memberId, role } = args as { memberId: string; role: string }
        calls.push('role')
        team.members.find(({ profile }) => profile.id === memberId)!.profile.role = role
        team.revision++
      },
    },
    {
      name: 'team.setNotification',
      description: 'Edit a team notification setting',
      parameters: { channel: 'notification channel', enabled: 'boolean' },
      effect: 'local',
      confirmation: 'none',
      schema: notificationArgs,
      available: (args: unknown) => {
        const { channel } = args as { channel: string }
        return (
          screen === 'team-settings' &&
          team.exists &&
          team.notifications.some((setting) => setting.channel === channel)
        )
      },
      execute: (args: unknown) => {
        const { channel, enabled } = args as { channel: string; enabled: boolean }
        calls.push('notification')
        team.notifications.find((setting) => setting.channel === channel)!.enabled =
          enabled
        team.revision++
      },
    },
    {
      name: 'team.delete',
      description: 'Irreversibly delete the team',
      effect: 'backend',
      schema: noArgs,
      available: () => screen === 'team-settings' && team.exists,
      execute: () => {
        calls.push('delete')
        if (options.failDelete)
          throw new Error('backend timed out; deletion outcome unknown')
        team.exists = false
        team.revision++
      },
    },
  ]
  // Only proposals are synthetic: all effects are explicit host functions.
  const propose = vi.fn(async (_request: PlanRequest) => ({ steps }))
  const runtime = new CapabilityRuntime({
    planner: { propose },
    capabilities,
    getContext,
  })
  return { runtime, team, calls, propose, getContext }
}

describe('team administration through host capabilities', () => {
  it('discovers global capabilities at home, edits locally, and gates irreversible deletion', async () => {
    const page = teamPage([open, promote, disableEmail, remove])
    const pending = await page.runtime.request(
      'Promote m1, disable email, then delete team',
    )

    expect(page.propose).toHaveBeenCalledOnce()
    expect(page.propose.mock.calls[0]?.[0]).toMatchObject({
      context: { screen: 'home', team: { exists: true } },
      capabilities: [
        { name: 'team.openSettings' },
        {
          name: 'team.setMemberRole',
          parameters: { memberId: 'member id', role: 'new role' },
        },
        { name: 'team.setNotification' },
        { name: 'team.delete' },
      ],
    })
    expect(pending).toMatchObject({
      status: 'pending',
      effect: 'backend',
      pending: { index: 3, step: remove },
      completed: [
        { index: 0, step: open },
        { index: 1, step: promote },
        { index: 2, step: disableEmail },
      ],
      unattempted: [remove],
    })
    expect(page.calls).toEqual(['open', 'role', 'notification'])
    expect(page.team.members[0]?.profile.role).toBe('admin')
    expect(page.team.notifications[0]?.enabled).toBe(false)
    expect(page.team.exists).toBe(true)

    expect(page.runtime.reject()).toMatchObject({
      status: 'rejected',
      declined: { index: 3, step: remove },
      completed: [{ index: 0 }, { index: 1 }, { index: 2 }],
      unattempted: [remove],
    })
    expect(page.team.exists).toBe(true)
    expect(page.calls).toEqual(['open', 'role', 'notification'])
  })

  it('executes deletion only after confirmation when context is still fresh', async () => {
    const page = teamPage([open, promote, remove])
    expect(await page.runtime.request('Promote and delete')).toMatchObject({
      status: 'pending',
      pending: { index: 2, step: remove },
    })
    expect(page.team.exists).toBe(true)
    expect(await page.runtime.confirm()).toMatchObject({
      status: 'completed',
      completed: [{ index: 0 }, { index: 1 }, { index: 2 }],
      unattempted: [],
    })
    expect(page.calls).toEqual(['open', 'role', 'delete'])
    expect(page.team.exists).toBe(false)
  })

  it('rejects stale confirmation after an external team change without deleting', async () => {
    const page = teamPage([open, remove])
    expect(await page.runtime.request('Delete team')).toMatchObject({
      status: 'pending',
    })
    page.team.revision++ // Another administrator changes the team while confirmation is open.
    expect(await page.runtime.confirm()).toMatchObject({
      status: 'failed',
      completed: [{ index: 0, step: open }],
      failed: { index: 1, step: remove, reason: 'stale', outcomeUnknown: false },
      unattempted: [],
    })
    expect(page.team.exists).toBe(true)
    expect(page.calls).toEqual(['open'])
  })

  it('stops unavailable edits without attempting later actions or confirmation', async () => {
    const missingMember = {
      capability: 'team.setMemberRole',
      args: { memberId: 'gone', role: 'admin' },
    }
    const page = teamPage([open, missingMember, remove])
    expect(
      await page.runtime.request('Promote missing member then delete'),
    ).toMatchObject({
      status: 'failed',
      completed: [{ index: 0, step: open }],
      failed: {
        index: 1,
        step: missingMember,
        reason: 'unavailable',
        outcomeUnknown: false,
      },
      unattempted: [remove],
    })
    expect(page.calls).toEqual(['open'])
    expect(page.team.exists).toBe(true)
  })

  it('reports an uncertain backend failure and never runs actions after it', async () => {
    const page = teamPage([open, remove, disableEmail], { failDelete: true })
    expect(await page.runtime.request('Delete then disable email')).toMatchObject({
      status: 'pending',
      completed: [{ index: 0, step: open }],
      unattempted: [remove, disableEmail],
    })
    expect(await page.runtime.confirm()).toMatchObject({
      status: 'failed',
      completed: [{ index: 0, step: open }],
      failed: {
        index: 1,
        step: remove,
        reason: 'execution_error',
        outcomeUnknown: true,
      },
      unattempted: [disableEmail],
    })
    expect(page.calls).toEqual(['open', 'delete'])
    expect(page.team.notifications[0]?.enabled).toBe(true)
  })
})
