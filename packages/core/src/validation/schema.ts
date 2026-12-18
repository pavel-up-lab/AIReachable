import type { RuntimeSchema, StandardSchemaV1 } from '../types/index.js'
import { safeData } from './safe-data.js'

function isStandardSchema<T>(
  schema: RuntimeSchema<T>,
): schema is StandardSchemaV1<unknown, T> {
  return (
    '~standard' in schema &&
    schema['~standard']?.version === 1 &&
    typeof schema['~standard'].validate === 'function'
  )
}

export async function parseSchema<T>(
  schema: RuntimeSchema<T>,
  input: unknown,
): Promise<T> {
  const inertInput = safeData(input)

  if (!isStandardSchema(schema)) return schema.parse(inertInput)

  const result = await schema['~standard'].validate(inertInput)
  if (result.issues) throw new Error('schema validation failed')

  return safeData(result.value) as T
}

export function exportInputSchema<T>(
  schema: RuntimeSchema<T>,
): Record<string, unknown> | undefined {
  if (!isStandardSchema(schema)) return undefined

  const converter = schema['~standard'].jsonSchema?.input
  if (!converter) return undefined

  return safeData(converter({ target: 'draft-2020-12' })) as Record<string, unknown>
}

export function exportOutputSchema<T>(
  schema: RuntimeSchema<T>,
): Record<string, unknown> {
  if (!isStandardSchema(schema) || !schema['~standard'].jsonSchema?.output) {
    throw new TypeError('schema cannot be exported as JSON Schema')
  }

  return safeData(
    schema['~standard'].jsonSchema.output({ target: 'draft-2020-12' }),
  ) as Record<string, unknown>
}
