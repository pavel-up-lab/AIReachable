export {
  state,
  resetDemo,
  project,
  selected,
  getDemoContext,
  createProject,
  updateProject,
  deleteProject,
  addProjectTask,
} from './model'
export type { Project, ProjectInput, ProjectStatus } from './model'
export {
  table,
  searchProjects,
  filterProjects,
  showProjects,
  visibleProjects,
  resetTable,
} from './model/table'
export type { ProjectFilter } from './model/table'
