import { reactive } from 'vue'

export type Project = {
  id: string
  name: string
  summary: string
  details: { status: 'Planning' | 'In progress' | 'Done'; owner: string }
  tasks: { id: string; title: string }[]
  acknowledgedRequests: number
}

const samples = (): Project[] => [
  { id: 'atlas', name: 'Atlas launch', summary: 'Ship the customer-facing planning workspace.',
    details: { status: 'In progress', owner: 'Maya' },
    tasks: [{ id: 'a1', title: 'Review launch checklist' }, { id: 'a2', title: 'Prepare stakeholder update' }], acknowledgedRequests: 0 },
  { id: 'harbor', name: 'Harbor migration', summary: 'Move the onboarding flow to the new platform.',
    details: { status: 'Planning', owner: 'Leo' },
    tasks: [{ id: 'h1', title: 'Map existing dependencies' }], acknowledgedRequests: 0 },
]

// Fictional data only: never send real application data to this public demo API.
export const state = reactive<{ projects: Project[]; selectedId: string | null; lastResponse: string }>({
  projects: samples(), selectedId: null, lastResponse: '',
})

export function resetDemo(): void {
  state.projects = samples()
  state.selectedId = null
  state.lastResponse = ''
}

export function project(id: string): Project {
  const found = state.projects.find((item) => item.id === id)
  if (!found) throw new Error('Unknown project')
  return found
}

export function selected(id: string): boolean {
  return state.selectedId === id && state.projects.some((item) => item.id === id)
}

export function getDemoContext() {
  return {
    screen: state.selectedId === null ? 'list' : 'details',
    selectedId: state.selectedId,
    projects: state.projects.map(({ id, name, summary, details, tasks, acknowledgedRequests }) =>
      ({ id, name, summary, details: { ...details }, tasks: tasks.map(({ id, title }) => ({ id, title })), acknowledgedRequests })),
  }
}
