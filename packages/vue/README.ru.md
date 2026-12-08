[English](README.md) · [Русский](README.ru.md)

# @aireachable/vue

Адаптер без UI для Vue 3.5+ и `@aireachable/core`. Он предоставляет результаты плана в виде refs; состояние приложения по-прежнему меняют зарегистрированные функции. В пакете нет компонентов, автоматизации DOM, роутера или endpoint модели.

> Версия `0.2.0` опубликована. Это самостоятельный справочник адаптера; полная интеграция — в `docs/guide.ru.md` исходного репозитория.

## Использование в setup компонента

```ts
import { reactive } from 'vue'
import { useCapabilityRuntime } from '@aireachable/vue'

const state = reactive({ count: 0 })
// Приложение передаёт Planner, например OpenAI-совместимый провайдер.
const planner = { propose: async () => ({ steps: [{ capability: 'counter.add', args: { amount: 1 } }] }) }
const assistant = useCapabilityRuntime({
  planner,
  capabilities: [{
    name: 'counter.add',
    description: 'Add a positive integer to the counter',
    effect: 'local' as const,
    confirmation: 'none' as const, // Осознанный отказ от подтверждения.
    schema: { parse(input: unknown) {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount') ||
          !Number.isSafeInteger(input.amount) || (input.amount as number) < 1) {
        throw new Error('Неверное количество')
      }
      return { amount: input.amount as number }
    } },
    execute: ({ amount }: { amount: number }) => { state.count += amount },
  }],
  getContext: () => ({ count: state.count }), // Простая копия, не реактивный proxy.
})

const result = await assistant.request('Добавь один')
// Vue отобразит state.count, result.status — результат ядра.
```

В настоящем компоненте вызывайте `useCapabilityRuntime()` внутри `setup`, а `request()` — в обработчике действия пользователя. Для записи на backend не указывайте `confirmation: 'none'`; если `assistant.pending.value` не равен `null`, показывайте подтверждение и вызывайте `assistant.confirm()` только после согласия, иначе — `assistant.reject()`. Не подтверждайте серверные изменения автоматически. Настройка модели и ключи принадлежат приложению. Помощник `pending` доступен в версии `0.2.0`; в версии `0.1.0` проверяйте `status`.

## Публичный API и жизненный цикл

`useCapabilityRuntime(options: RuntimeOptions)` возвращает `CapabilityRuntimeComposable`:

| Поле/метод | Контракт |
| --- | --- |
| `status` | Неглубокий readonly ref: сначала `null`, затем последний `RuntimeStatus` (включая `pending` и `failed`). |
| `pending` | Вычисляемый readonly ref с ожидающим подтверждения статусом либо `null`. Покажите `pending.step` и `effect`; подтверждайте/отклоняйте только по действию пользователя. |
| `busy` | Неглубокий readonly boolean ref активного `request`/`confirm`. |
| `error` | Неглубокий readonly ref с **выброшенной** ошибкой или `null`. Статусы ядра, например `failed`, находятся в `status`, не в `error`. |
| `request(instruction, options?)` | `Promise<RuntimeStatus>`; передайте `{ includeDescription: true }`, чтобы запросить у планировщика описание этого плана. Нельзя начинать при текущей операции или ожидающем плане. |
| `confirm()` | `Promise<RuntimeStatus>`; продолжает `pending`, может вернуть новый `pending`. |
| `reject()` | `RuntimeStatus`; отклоняет ожидающий шаг. |
| `cancel()` | Прерывает активный запрос/подтверждение; **не** отклоняет ожидающий план (для этого `reject()`). |

Каждый вызов создаёт отдельный runtime ядра. При вызове в Vue effect scope / `setup` уничтожение области прерывает активное действие и предотвращает дальнейшее обновление refs. Вне scope отменяйте незавершённую работу сами. Неверный порядок вызовов или использование после уничтожения scope выбрасывает `CapabilityRuntimeUsageError` (тоже экспортируется); другие выброшенные ошибки попадают в `error` и пробрасываются вызывающему коду. Отмена кооперативна: она не прерывает уже выполняющийся `execute` и не откатывает последствия. При частичной ошибке проверяйте `result.completed`.

Типы `RuntimeOptions` и `RuntimeStatus` реэкспортируются из ядра. Контракты функций, варианты результатов, подтверждение и лимиты — в README, поставляемом с пакетом `@aireachable/core`.
