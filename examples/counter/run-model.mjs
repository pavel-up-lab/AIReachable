import { COUNTER_REQUEST, createCounter, createModelPlanner } from './dist/index.js'

const { state, runtime } = createCounter(createModelPlanner())
const result = await runtime.request(COUNTER_REQUEST)
console.log(JSON.stringify({ request: COUNTER_REQUEST, result, count: state.count }))
