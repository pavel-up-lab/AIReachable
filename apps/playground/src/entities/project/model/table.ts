import { reactive } from 'vue'
import { state, type Project, type ProjectStatus } from './index'

export type ProjectFilter = ProjectStatus | 'All'

// Shared, session-only presentation state for both controls and registered actions.
export const table = reactive<{ query: string; filter: ProjectFilter }>({
  query: '',
  filter: 'All',
})

export function searchProjects(query: string): void {
  if (query.length > 120 || query !== query.trim()) throw new Error('Invalid search')
  table.query = query
  state.selectedId = null
}

export function filterProjects(filter: ProjectFilter): void {
  if (!['All', 'Planning', 'In progress', 'Done'].includes(filter))
    throw new Error('Invalid filter')
  table.filter = filter
  state.selectedId = null
}

export function showProjects(): void {
  state.selectedId = null
}

export function visibleProjects(): Project[] {
  const query = table.query.toLocaleLowerCase().trim()
  return state.projects.filter(
    (item) =>
      (table.filter === 'All' || item.status === table.filter) &&
      `${item.name} ${item.owner} ${item.summary}`.toLocaleLowerCase().includes(query),
  )
}

export function resetTable(): void {
  table.query = ''
  table.filter = 'All'
}
