import { createCounter } from './dist/index.js'

const { state, runtime } = createCounter()
const result = await runtime.request('Add two')
console.log(JSON.stringify({ status: result.status, count: state.count }))
