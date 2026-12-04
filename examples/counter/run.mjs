import { COUNTER_REQUEST, createCounter } from './dist/index.js'

const { state, runtime } = createCounter()
const result = await runtime.request(COUNTER_REQUEST)
console.log(JSON.stringify({ status: result.status, count: state.count }))
