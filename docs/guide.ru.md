[English](guide.md) · [Русский](guide.ru.md)

# Интеграция AIReachable

> `@aireachable/core` и `@aireachable/vue` опубликованы в версии `0.2.0`; OpenAI-совместимый провайдер `0.2.0` подготовлен к публикации. Юридическая проверка бренда AIReachable не завершена. Примеры запускаются внутри репозитория; нужна Node.js 22.

AIReachable состоит из трёх частей: [ядро](../packages/core/README.ru.md) проверяет планы и вызывает зарегистрированные функции; [OpenAI-совместимый провайдер](../packages/provider-openai-compatible/README.ru.md) — одна из реализаций планировщика; [Vue-адаптер](../packages/vue/README.ru.md) даёт реактивный статус. Данные, навигация, сетевые эффекты, права и адрес модели принадлежат вашему приложению. В библиотеке нет поиска компонентов/DOM, сервера модели и backend.

## 1. Зарегистрируйте функции приложения

Какие действия разрешены, решает приложение, а не модель. Минимальный счётчик без UI-фреймворка:

```ts
import { CapabilityRuntime } from '@aireachable/core'
import type { Capability, Planner } from '@aireachable/core'

let count = 0
const add: Capability<{ amount: number }> = {
  name: 'counter.add',
  description: 'Add a positive integer to the counter',
  parameters: {
    type: 'object', additionalProperties: false, required: ['amount'],
    properties: { amount: { type: 'integer', minimum: 1 } },
  },
  schema: { parse(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount')) {
      throw new Error('Ожидается только { amount }')
    }
    const amount = (input as { amount: unknown }).amount
    if (!Number.isSafeInteger(amount) || (amount as number) < 1) {
      throw new Error('Нужно положительное безопасное целое число')
    }
    return { amount: amount as number }
  } },
  effect: 'local',
  confirmation: 'none', // Осознанный отказ: по умолчанию подтверждение обязательно.
  available: ({ amount }) => Number.isSafeInteger(count + amount),
  execute: ({ amount }) => { count += amount },
}
```

`description` и `parameters` помогают планировщику выбрать действие и аргументы. **Проверяет args только `schema.parse`**: не допускайте приведения типов, значений по умолчанию и лишних полей; верните JSON-безопасные данные, совпадающие с предложенными аргументами. `available` проверяет текущие условия, необязательный `authorize` — права (в том числе повторно после подтверждения). Действию с `effect: 'backend'`, включая автосохранение, обычно оставляют подтверждение по умолчанию. На сервере приложение обязано заново проверить права.

## 2. Передайте планировщик и контекст

Для проверки без модели используйте детерминированный планировщик:

```ts
const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}

const runtime = new CapabilityRuntime({
  planner,
  capabilities: [add],
  getContext: () => ({ count }), // Свежие простые JSON-данные, не реактивный proxy.
})

const result = await runtime.request('Добавь два')
console.log(result.status, count) // completed 2
```

Нужна более краткая цепочка вызовов? Необязательные `defineCapability` и
`createCapabilityBuilder` из [справочника ядра](../packages/core/README.ru.md)
собирают те же входные данные без ослабления проверок или подтверждения.

Готовый пример — [`examples/counter`](../examples/counter/README.ru.md). Для офлайн-режима выполните из корня `corepack pnpm install --frozen-lockfile`, `corepack pnpm build`, затем `corepack pnpm --filter @aireachable/example-counter start`.

Для настоящей модели замените `planner` провайдером с настройками **приложения**:

```ts
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

const modelPlanner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Прокси вашего приложения на том же источнике.
  model: 'your-model-name',
})
```

Вместо офлайн-экземпляра создайте новый `CapabilityRuntime({ planner: modelPlanner, capabilities: [add], getContext: () => ({ count }) })`. Библиотека не выбирает сервер и модель. Ключи для production-сервиса хранятся на backend приложения, не в браузерной сборке. Формат HTTP, ограничения и тайм-аут описаны в [справочнике провайдера](../packages/provider-openai-compatible/README.ru.md). Проверка с локальной моделью: запустите сервер по инструкции из [`examples/counter`](../examples/counter/README.ru.md), затем `corepack pnpm counter:model`.

## 3. Обрабатывайте результат и подтверждение

Для действия с подтверждением покажите предложение человеку перед выполнением. Ниже **фрагмент**, не часть запускаемого счётчика; `api` и `canSave` предоставляет приложение:

```ts
const save: Capability<{ amount: number }> = {
  name: 'counter.save',
  description: 'Save the counter through the application backend',
  parameters: add.parameters,
  schema: add.schema,
  effect: 'backend', // Без override: по умолчанию ждём подтверждения.
  authorize: () => canSave(), // Функция приложения.
  execute: ({ amount }) => api.saveCounter(amount),
}
const runtimeWithSave = new CapabilityRuntime({
  planner: modelPlanner, capabilities: [add, save], getContext: () => ({ count }),
})
```

Зарегистрировав `save` в **новом экземпляре** runtime вместе с `[add, save]` и модельным планировщиком, который может предложить это действие, приложение обрабатывает результат так (`askUserToConfirm` — ваш UI, не функция библиотеки):

```ts
const outcome = await runtimeWithSave.request('Сохрани счётчик')
if (outcome.status === 'pending') {
  // Сначала покажите человеку outcome.pending.step и outcome.effect.
  const approved = await askUserToConfirm(outcome.pending.step)
  const next = approved ? await runtimeWithSave.confirm() : runtimeWithSave.reject()
  // Проверьте next.status: возможны следующее подтверждение или частичная ошибка.
}
```

На экземпляр runtime возможен один ожидающий план. При ошибке `completed` содержит ранее выполненные шаги; место остановки указано в `failed` и `unattempted`. Автоматического отката и гарантированных повторов/идемпотентности нет. Перед повтором операции с `outcomeUnknown: true` проверьте фактическое состояние backend. Все статусы, причины ошибок и порядок вызовов — в [справочнике ядра](../packages/core/README.ru.md).

## Что видит модель

На каждый запрос ядро передаёт планировщику инструкцию, **весь** зарегистрированный каталог `name`/`description`/необязательных `parameters` и свежий результат `getContext()`. Например, «открой Atlas» может соответствовать действию `project.navigate`, если контекст содержит `{ id: 'atlas', name: 'Atlas launch' }`. Модель **не получает** DOM, компоненты, `schema.parse`, `available`, `authorize` или `execute`. Она предлагает **всю цепочку один раз**; ядро обновляет контекст и проверяет каждый шаг, но не перепланирует их через модель. Верный выбор функции и идентификатора не гарантируется.

У OpenAI-совместимого провайдера `messages[1].content` — **строка с JSON** `{ instruction, capabilities, context }`, а не вложенный объект. System prompt просит только `{"steps":[{"capability":"name","args":{}}]}` (либо `{"steps":[]}`). Endpoint получает переданные вами данные; оставляйте описания и контекст минимальными, без секретов. Полученный JSON — недоверенное предложение: ядро отклонит неизвестные функции и неверные аргументы. Провайдер не использует механизм tool/function calling. Подробности транспорта — в [его справочнике](../packages/provider-openai-compatible/README.ru.md).

## Vue и границы

Для Vue передайте **те же** `{ planner, capabilities, getContext }` в `useCapabilityRuntime()` внутри `setup`. Его `status`, `busy` и `error` — неглубокие readonly refs; методы возвращают статусы ядра. Отмена и завершение scope описаны в [справочнике Vue](../packages/vue/README.ru.md).

Playground — **потребитель**, а не часть библиотеки: он использует вымышленные данные и локальный Vite-прокси для моделей на loopback; к остальным введённым на странице endpoint обращается браузер напрямую (нужен CORS). См. [запуск playground](../apps/playground/README.ru.md), [границы архитектуры](architecture/package-boundaries.ru.md) и [чек-лист перед npm-релизом](release-checklist.ru.md).
