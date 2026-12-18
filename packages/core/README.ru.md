[English](README.md) · [Русский](README.ru.md)

# @aireachable/core

P0 runtime поддерживает Standard Schema V1 для входа и результата,
декларативные effects/policies, доверенный host-owned principal,
`ContextEnvelope`, preconditions, одноразовые preview-токены и стабильные
редактированные ошибки. MCP/WebMCP проходят через тот же execution path и не
могут подтверждать действие. Полная матрица требований и честные границы
гарантий: [`docs/p0-runtime.md`](../../docs/p0-runtime.md).

Независимое от UI ядро AIReachable. Приложение регистрирует функции и передаёт `Planner`; ядро проверяет JSON-план и вызывает только эти функции. В пакете нет транспорта модели, управления DOM, роутера или backend.

## Публичные экспорты

Из `@aireachable/core`: `CapabilityRuntime`, необязательные помощники `defineCapability`, `defineArguments`, `createCapabilityBuilder`, `isPending`, `isFailure`, `progress`, `summarizePlan` и типы `Capability<T>`, `Planner`, `PlanRequest`, `RuntimeOptions`, `RuntimeStatus`, `RuntimeEvent`, `PlanSummary`, `Step`, `CompletedStep`, `FailedStep`. Внутренние подпути **не экспортируются**.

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
  confirmation: 'none', // Осознанный отказ от подтверждения.
  available: ({ amount }) => Number.isSafeInteger(count + amount),
  execute: ({ amount }) => { count += amount },
}

const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}
const runtime = new CapabilityRuntime({
  planner, capabilities: [add],
  getContext: () => ({ count }),
})
const result = await runtime.request('Добавь два')
console.log(result.status, count) // completed 2
```

### Необязательная краткая запись

Объектный контракт выше остаётся доступен. Для простых аргументов укажите
поля `args` прямо в объекте `defineCapability`; типы функций выводятся сами:

```ts
import { createCapabilityBuilder, defineCapability } from '@aireachable/core'

const conciseAdd = defineCapability({
  name: 'counter.add',
  description: 'Add a positive integer to the counter',
  args: { amount: { type: 'integer', minimum: 1 } },
  effect: 'local',
  execute: ({ amount }) => { count += amount },
  confirmation: 'none',
  available: ({ amount }) => Number.isSafeInteger(count + amount),
})

const runtime = createCapabilityBuilder(planner)
  .add(conciseAdd)
  .build(() => ({ count }))

await runtime.request('Добавь два')
```

Встроенные `args` создают строгий парсер и соответствующую подсказку модели
из одного описания: обязательные строки, булевы значения, безопасные целые
числа, вложенные объекты и однородные массивы. Поддерживаются `minLength`,
`minimum`/`maximum`, `minItems`/`maxItems`. Лишние поля и приведение типов
запрещены на любой глубине. Подсказка фиксируется при объявлении: изменение
исходной формы не влияет на проверку, а возвращённые `parameters` нельзя
изменить так, чтобы они разошлись с проверкой:

```ts
const updateNote = defineCapability({
  name: 'note.update',
  description: 'Update the note',
  args: {
    note: { type: 'object', properties: {
      id: { type: 'string', minLength: 1 },
      tags: { type: 'array', items: { type: 'string' }, maxItems: 5 },
    } },
  },
  effect: 'backend', // По умолчанию нужно подтверждение.
  execute: saveNote,  // saveNote({ note }: { note: { id: string; tags: string[] } })
})
```

Для повторного использования формы есть `defineArguments(shape)` и позиционный
вызов. Для иных ограничений или типов используйте свой `schema` и явные
`parameters`. Прежняя объектная форма
`defineCapability({ name, description, schema, effect, execute, ... })` тоже
работает, как и позиционная. `defineCapability` выводит тип аргументов из
`args` или `schema.parse` в TypeScript;
`createCapabilityBuilder` собирает функции и вызывает обычный конструктор
`CapabilityRuntime` при `build`. Помощники **не** вычисляют права,
не отключают подтверждение и не вызывают модель; проверка аргументов
генерируется при явном использовании `args` или `defineArguments`.
Для backend-эффектов не указывайте `confirmation: 'none'`, чтобы сохранить защиту по умолчанию.

`isPending(result)` и `isFailure(result)` уточняют тип статуса в TypeScript,
`progress(result)` возвращает `{ completed, unattempted }` для интерфейса
частично выполненного плана. `summarizePlan(result)` группирует имена
выполненных действий, текущий ожидающий/ошибочный/отклонённый шаг (включая
`outcomeUnknown`) и ещё не начатые действия. Аргументы модели в сводку не
попадают; названия для пользователя и неопределённые исходы внешних вызовов
обрабатывает приложение. Необязательный `onEvent(event)` передаётся
конструктору `CapabilityRuntime` или вторым аргументом `.build(getContext, { onEvent })`.
События содержат только этап, имя действия, индекс шага и счётчик результатов —
**без** инструкции, аргументов, контекста, ошибок и ключей. Ошибки обработчика
событий не прерывают выполнение.

Ошибки настройки указывают проблемное поле, например
`args.note.properties.tags.maxItems`, `schema.parse` или повторное имя
действия. Необязательные поля, объединения типов, преобразования и массивы
разных типов в краткой форме `args` не поддерживаются: для них используйте
свой `schema.parse` и явные `parameters`. Ответ недоверенной модели по-прежнему даёт обезличенные статусы
`invalid_plan`/`invalid_args`, без вывода исходных данных.

Здесь планировщик детерминированный; для модели подойдёт любой объект с интерфейсом `Planner`. `getContext()` должен возвращать свежие простые JSON-данные без реактивных proxy и секретов. Каталог функций общий для экземпляра runtime: недоступное на данном экране действие всё равно может быть видно модели.

## Контракты

| API | Поведение |
| --- | --- |
| `new CapabilityRuntime({ planner, capabilities, getContext })` | Проверяет имена, повторы, эффекты и описания. Один экземпляр может ожидать один план. |
| `request(instruction, signal?)` или `request(instruction, { includeDescription: true }, signal?)` | Снимает контекст, ждёт план, отклоняет устаревший контекст и выполняет шаги до конца, подтверждения или ошибки. Необязательный флаг запрашивает у планировщика описание этого плана; без флага или при `false` описание не запрашивается. Возвращает `Promise<RuntimeStatus>`. При параллельном вызове или ожидающем плане **выбрасывает исключение**. |
| `confirm(signal?)` | Продолжает ожидающий шаг, повторно проверяя контекст, аргументы, `available` и `authorize`. Может снова вернуть `pending`. Если подтверждать нечего или runtime занят — **выбрасывает исключение**. |
| `reject()` | Завершает ожидающий план со статусом `rejected`, сообщает о выполненных и оставшихся шагах. Без ожидающего плана или во время выполнения **выбрасывает исключение**. |
| `Planner.propose({ instruction, capabilities, context, includeDescription?, signal? })` | Возвращает `Promise<unknown>`: недоверенный `{ steps: [{ capability: 'имя', args: { /* ... */ } }], description?: '...' }` либо `{ steps: [] }`. Необязательный флаг `includeDescription` запрашивает объяснение для этого вызова; планировщик получает только имена/описания/необязательные параметры и контекст — не исполняемые функции. |

Поля `Capability<T>`:

| Поле | Контракт |
| --- | --- |
| `name` | Уникальное имя длиной 1–128 символов: сначала латинская буква, потом буквы/цифры/`.`/`_`/`-`. Части `__proto__`, `prototype`, `constructor` запрещены. |
| `description` | Непустая подсказка модели о назначении и последствиях. Без секретов. |
| `parameters?` | JSON-безопасная подсказка о форме аргументов (часто похожа на JSON Schema). Ядро **не** проверяет по ней args; согласуйте её с `schema.parse`. |
| `schema.parse(input)` | Проверка приложением. Должна отвергать неверные аргументы и вернуть JSON-безопасные данные с **тем же JSON-представлением**, что у предложенных args; приведение типов, значения по умолчанию и изменение полей не проходят. Вызывается заново после подтверждения. |
| `available?(args)` | Актуальные условия: только `true` разрешает шаг. Получает отдельную копию аргументов. |
| `authorize?(args)` | Проверка прав приложением: только `true` разрешает шаг. Получает копию аргументов; повторяется после подтверждения. Backend обязан независимо проверить права. |
| `execute(args)` | Функция приложения, может быть асинхронной. Возвращаемое значение не включается в статус. При ошибке выполнение останавливается; исход внешнего эффекта может быть неизвестен. |
| `effect` | Обязательное `'local'`, `'backend'` либо `'unknown'`; отображается при `pending`. Приложение должно верно классифицировать эффект. |
| `confirmation?` | `'required'` или `'none'`; **при отсутствии поля подтверждение обязательно для любого действия**, даже локального. Не отключайте его для записи/автосохранения без осознанного решения. |

`getContext()` вызывается повторно при планировании, между шагами и после подтверждения. Нужны простые JSON-данные: без функций, дат, классов, геттеров, циклов, реактивных proxy и секретов. Контекст не даёт прав. Изменение проверяется сравнением сериализованных снимков; изменение и возврат к исходному значению не обнаруживается. Предложения модели проверяются **пошагово**, но ядро не запрашивает у модели новый план после каждого вызова.

Необязательное поле `description` верхнего уровня — текстовое объяснение плана (непустая строка, не более 2048 байт UTF-8). Ядро отклоняет неверное описание и посторонние поля. Корректное описание доступно в результатах `pending`, `completed`, `failed`, `rejected` и `no_changes`; без него форма результата не меняется. Это недоверенный текст модели для показа пользователю, а не разрешение на выполнение: перед подтверждением показывайте реальный шаг и аргументы. Диагностические события и `summarizePlan()` не включают описание.

Чтобы запросить пояснение у OpenAI-совместимого провайдера, вызовите `runtime.request('Сохрани проект', { includeDescription: true })`. Флаг передаётся планировщику только для данного запроса и не включается в пользовательский JSON модели. Если другой планировщик вернёт корректное описание без запроса, ядро также его примет. Запрос не гарантирует, что модель вернёт описание.

## Результаты

Разбирайте `result.status`:

| Статус | Значение |
| --- | --- |
| `completed` | Все шаги выполнены, `completed` содержит их, `unattempted` пуст. |
| `no_changes` | Планировщик вернул `{ steps: [] }`. |
| `pending` | Покажите `pending.step`, `effect`, `plan`, `completed` и `unattempted`; после согласия вызовите `confirm()`, при отказе — `reject()`. |
| `rejected` | `declined` не выполнялся; завершённые шаги остаются, отклонённый входит в `unattempted`. |
| `failed` | Остановка на `failed.step`/`failed.index`; в `unattempted` более поздние шаги. Смотрите `failed.reason` и `outcomeUnknown`. |
| `invalid_plan` | Неверная инструкция, неизвестное имя, невалидный/слишком большой план; ничего не выполнялось. Неверные аргументы, обнаруженные **при выполнении**, дают `failed` / `invalid_args`, возможно после других шагов. |
| `planner_error`, `context_error`, `stale_planning`, `cancelled` | Ошибка модели, невалидный/изменившийся при планировании контекст или отмена планирования. Ничего не выполнялось. При отмене после части шагов будет `failed` / `cancelled` с прогрессом. |

Возможные `failed.reason`: `invalid_args`, `unavailable`, `denied`, `stale`, `cancelled`, `execution_error`, `check_error`. Ошибка функций проверки превращается в `check_error` без сообщения исключения. Только `execution_error` устанавливает `outcomeUnknown: true`: внешний вызов мог успеть завершиться перед ошибкой. **Отката**, атомарной транзакции и гарантированных повторов/идемпотентности нет. `AbortSignal` работает кооперативно и не прерывает исполняющийся `execute`.

Текущие лимиты: 64 функции, 32 КиБ общих подсказок, 16 шагов плана, инструкция до 4 КиБ, необязательное описание до 2048 байт, JSON-данные до 64 КиБ и глубина вложенности до 32. Лимиты встроены, не настраиваются. Качество модели и безопасность backend — за пределами гарантий ядра.
