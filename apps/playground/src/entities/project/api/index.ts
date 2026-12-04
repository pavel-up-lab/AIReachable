import { project, state } from '../model/index'

// Host-owned backend action: JSONPlaceholder acknowledges, but never persists.
export async function submitToMockApi(projectId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const source = project(projectId)
  const response = await fetchImpl('https://jsonplaceholder.typicode.com/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      title: source.name,
      body: JSON.stringify({
        status: source.details.status, owner: source.details.owner,
        tasks: source.tasks.map(({ title }) => title),
      }),
      userId: 1,
    }),
  })
  if (response.status !== 201) throw new Error('Mock API did not accept the request')
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || !('id' in result) ||
      typeof result.id !== 'number' || !Number.isSafeInteger(result.id) || result.id <= 0) {
    throw new Error('Mock API returned an invalid response')
  }
  source.acknowledgedRequests++
  state.lastResponse = `JSONPlaceholder acknowledged ${source.name} as post #${result.id}. This is a fake response: nothing was saved remotely.`
}
