[English](README.md) · [Русский](README.ru.md)

# Vue-адаптер среды выполнения возможностей

Композиционная функция без интерфейса для Vue 3.5+ и `@capability-runtime/core`. Импортируйте её из
`@capability-runtime/vue` (не из `@intentui`: это название уже используется другим проектом).
Приложение предоставляет глобально доступные возможности, планировщик и контекст;
пакет не зависит от роутера, DOM или конкретного приложения.

```ts
import { computed, reactive } from 'vue'
import { useCapabilityRuntime } from '@capability-runtime/vue'

const state = reactive({ selectedId: 'item-1' })
const planner = { propose: async () => ({ steps: [] }) }
const capabilities = [{
  name: 'items.select',
  description: 'Select an item',
  effect: 'local' as const,
  confirmation: 'required' as const,
  schema: { parse: (value: unknown) => value },
  execute: async (_args: unknown) => { /* host action */ },
}]

const runtime = useCapabilityRuntime({
  planner,
  capabilities,
  // Create plain JSON-safe data on every call. Never return Vue reactive
  // proxies (even nested ones), functions, cycles, or class instances.
  getContext: () => ({ selectedId: state.selectedId }),
})

const needsConfirmation = computed(() => runtime.status.value?.status === 'pending')
await runtime.request('Select an item')
if (needsConfirmation.value) await runtime.confirm() // or runtime.reject()
```

`status`, `busy` и `error` — неглубокие readonly-рефы. Каждый вызов
`useCapabilityRuntime()` создаёт независимый экземпляр среды выполнения ядра.
Пока план ожидает подтверждения, перед следующим запросом нужно вызвать
`confirm()` или `reject()`. `request()` возвращает результат ядра без изменений,
в том числе статусы `no_changes`, `pending` и `failed`; вызов в неподходящий
момент выбрасывает `CapabilityRuntimeUsageError` — это ошибка использования,
а не статус результата. `error` хранит выброшенные ошибки и очищается
в начале следующего допустимого действия.

`cancel()` прерывает выполняющееся действие (но не отклоняет план, ожидающий
подтверждения). При вызове в области эффектов Vue или при настройке компонента
уничтожение этой области прерывает активное действие и предотвращает дальнейшие
обновления реактивных значений. Вне области эффектов управляйте выполняющимися
действиями самостоятельно через `cancel()`. Прерывание кооперативное: оно **не**
отменяет уже выполненные побочные эффекты, не останавливает выполняющуюся
функцию-возможность и не гарантирует атомарный результат. Возвращённый результат
ядра может иметь статус `failed` при наличии завершённых шагов: проверяйте его,
а не исходите из предположения, что отмена откатывает работу.
