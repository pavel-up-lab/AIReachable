[English](guide.md) · [Русский](guide.ru.md)

# AIReachable: руководство разработчика

AIReachable позволяет приложению открыть ИИ-планировщику **конкретные функции**. Планировщик предлагает последовательность в JSON, независимое от UI-фреймворка ядро проверяет её и вызывает зарегистрированные функции приложения. Библиотека не кликает по DOM, не ищет функции автоматически, не поднимает собственный сервер и не заменяет авторизацию на вашем backend. Vue необязателен.

> **Прототип, не опубликован.** В рабочем пространстве используются предварительные имена `@capability-runtime/*`. Примеры запускаются внутри этого репозитория; не рассчитывайте, что такие имена доступны в npm. Нужны Node.js 22, Corepack и pnpm из корневого `package.json`.

## Что подключать и кто за что отвечает

| Часть | Где находится | Ответственность |
| --- | --- | --- |
| Приложение | ваш код; образец — [`apps/playground/src/features/project-actions/model/demo.ts`](../apps/playground/src/features/project-actions/model/demo.ts) | Владеет данными, экранами, функциями перехода/изменения/запросов к backend, объявляет возможности и проверяет права. |
| Ядро | `packages/core`, импорт `@capability-runtime/core` | Получает предложение планировщика, проверяет имена и аргументы, актуальность состояния и права, запрашивает подтверждение, вызывает **только** зарегистрированные функции, возвращает результат. Не зависит от Vue и не отправляет HTTP-запросы к модели. |
| Провайдер модели | `packages/provider-openai-compatible` | Реализует интерфейс `Planner`: отправляет описания и контекст в OpenAI-совместимый Chat Completions endpoint, разбирает ответ как **недоверенное** предложение. Сам ничего в приложении не выполняет. |
| Vue-адаптер | `packages/vue` (необязательно) | `useCapabilityRuntime` даёт реактивные `status`, `busy`, `error` и методы управления. Состояние вашего приложения меняют его собственные функции; Vue отрисовывает изменения. |
| Точка подключения | ваш код; образец — [`apps/playground/src/app/providers/integration.ts`](../apps/playground/src/app/providers/integration.ts) | Соединяет `planner`, массив `capabilities` и `getContext`. Весь остальной код приложения не обязан знать устройство провайдера. |
| Примеры / демо | `examples/counter`, `examples/desk`, `apps/playground` | **Потребители** пакетов, а не часть библиотеки: их данные, API и действия в приложение автоматически не добавляются. |

Направление зависимостей: **приложение → пакеты библиотеки**. Собственного backend, роутера или встроенного поиска компонентов у библиотеки нет. Для интеграции создайте `Planner`, опишите функции приложения как `Capability<T>`, реализуйте `getContext`, соберите `new CapabilityRuntime({ planner, capabilities, getContext })` либо передайте те же опции в Vue-композабл, затем вызывайте `request(текстПользователя)` и обрабатывайте результат. Приложение само задаёт endpoint и модель в `createOpenAICompatibleProvider({ baseUrl, model, timeoutMs?, fetch? })`; библиотека их не выбирает. См. [границы пакетов и FSD](architecture/package-boundaries.ru.md).

## Как модель выбирает действие — и почему это не поиск компонента

Модель **не получает дерево компонентов, DOM, CSS-селекторы, ссылки на кнопки или исходный код приложения**. Разработчик заранее регистрирует именованные возможности; при каждом запросе ядро передаёт планировщику **весь зарегистрированный каталог** из `name`, `description` и необязательного `parameters`, плюс результат `getContext()` и текст пользователя. Каталог глобален для этого экземпляра runtime: действие перехода видно и на другом экране, даже если его выполнение сейчас невозможно. Это **не** сканирование экранов и не динамическое обнаружение произвольных функций. Лимиты каталога и контекста описаны ниже.

Например, для двух экранов проекта приложение может зарегистрировать:

```ts
{
  name: 'project.navigate',
  description: 'Open the details screen for a project, using its id from context. Available even on the list screen.',
  parameters: {
    type: 'object', additionalProperties: false, required: ['projectId'],
    properties: { projectId: { type: 'string' } },
  },
  // schema, available, execute и effect также задаёт приложение.
}
```

Фраза «открой Atlas» соотносится с описанием перехода; если приложение включило `{ id: 'atlas', name: 'Atlas launch' }` в контекст, модель может предложить `{"capability":"project.navigate","args":{"projectId":"atlas"}}`. Если нужен следующий экран, она **заранее предлагает цепочку** из действий, чьи описания видит в общем каталоге. Реализация перехода — **функция приложения**, например изменение его состояния или вызов его роутера внутри `execute`; ядро не нажимает кнопку и не вызывает роутер само. После перехода ядро считывает **новый** контекст и перед следующим шагом снова проверяет аргументы, `available` и `authorize`. Оно **не отправляет модели новый запрос после каждого шага**: если первоначальный план не учитывает последующее состояние, дальнейшее действие может быть отклонено. Библиотека не гарантирует, что модель правильно найдёт возможность или идентификатор.

**Что означает каждое поле при выборе:**

- `name` — точный идентификатор, который модель должна написать в плане; это не имя кнопки или компонента.
- `description` — естественно-языковая подсказка о **назначении** действия, экране/условиях и последствиях. Формулируйте конкретно: «открыть проект по id из context», а не «работа с UI». Она помогает модели выбрать действие, **не** даёт ей права на выполнение и сама не проверяет достоверность эффектов.
- `parameters` — подсказка модели о форме `args` (например, объект, обязательный `projectId`). Ядро **не использует её как валидатор**; строгую проверку делает только `schema.parse`.
- `getContext` — минимальные актуальные данные приложения для выбора аргументов: текущий экран, доступные id и нужные поля. Не передавайте туда секреты и весь state приложения. Контекст — данные для модели, а не способ предоставить ей право вызова.
- `schema.parse`, `available`, `authorize`, `execute`, `effect`, `confirmation` **не передаются модели** этим провайдером: это функции и политика приложения, действующие на стороне runtime. Если в `description` упомянут backend-эффект, это лишь объясняет его модели; подтверждение определяют `effect` и `confirmation`, объявленные в коде.

### Что фактически уходит в модель

Для счётчика провайдер строит запрос `POST <baseUrl>/chat/completions` с JSON примерно такой структуры (сокращено, **не побайтовая запись**):

```json
{
  "model": "qwen3.8-flash-next-q2_0",
  "messages": [
    { "role": "system", "content": "You are a planner, not an executor. Return only a JSON object ..." },
    {
      "role": "user",
      "content": "{\"instruction\":\"Add two to the counter\",\"capabilities\":[{\"name\":\"counter.add\",\"description\":\"Add a positive integer to the counter\",\"parameters\":{\"type\":\"object\",\"additionalProperties\":false,\"required\":[\"amount\"],\"properties\":{\"amount\":{\"type\":\"integer\",\"minimum\":1}}}}],\"context\":{\"count\":0}}"
    }
  ],
  "max_completion_tokens": 4096
}
```

Значение `messages[1].content` — **строка с JSON**, а не вложенный объект. System-сообщение задаёт формат `{"steps":[{"capability":"...","args":{}}]}` и предупреждает, что текст пользователя, описания и контекст — **недоверенные данные**, не новые системные инструкции. Провайдер ожидает ровно один завершённый ответ Chat Completions (`finish_reason: "stop"`) с JSON-текстом в `choices[0].message.content`; не вызывает OpenAI tools/function calling и не исполняет содержимое ответа. После разбора только ядро решает, существует ли имя в реестре и можно ли выполнить шаг. Сторонний endpoint увидит отправленные инструкцию, описания, параметры и контекст — учитывайте это при выборе модели и данных.

## Быстрый старт: счётчик с настоящей моделью

1. Запустите OpenAI-совместимый сервер с моделью `qwen3.8-flash-next-q2_0` на `http://127.0.0.1:8080/v1`. AIReachable **не запускает сервер** и не загружает модель.
2. Из корня репозитория:

   ```sh
   corepack pnpm install
   corepack pnpm counter:model
   ```

3. Пример отправляет фразу из константы `COUNTER_REQUEST = 'Add two to the counter'` модели и выводит JSON с `request`, `result` и `count`. **Модель может предложить разные шаги:** для успешного плана ожидается `result.status: "completed"` и `count: 2`; при пустом плане будет `no_changes`, при неверном — `invalid_plan` или `failed`. Это не жёстко заданный ответ модели. Если сервер выключен, будет `planner_error`, а счётчик останется равен нулю.

Вот **весь путь запроса**:

```text
COUNTER_REQUEST ("Add two to the counter")
  → runtime.request(COUNTER_REQUEST)
  → getContext(): { count: 0 }
  → HTTP POST http://127.0.0.1:8080/v1/chat/completions
      model: qwen3.8-flash-next-q2_0
      user data: instruction + описание counter.add + { count: 0 }
  → пример ответа модели: {"steps":[{"capability":"counter.add","args":{"amount":2}}]}
  → ядро проверяет имя, args, актуальный контекст и available
  → execute({ amount: 2 }) меняет состояние приложения: count = 2
  → результат: completed (без запроса подтверждения: локальное действие явно opt-out)
```

Это **пример возможного ответа**, а не гарантия качества модели. HTTP-провайдер запрашивает JSON-план; он **не** использует механизм tool calls и **не** отправляет модели код `execute` или `schema.parse`. Весь запускаемый пример — [`examples/counter/src/index.ts`](../examples/counter/src/index.ts) и [`run-model.mjs`](../examples/counter/run-model.mjs). Чтобы отправить **другую фразу**, измените `COUNTER_REQUEST` и снова запустите команду. Чтобы изменить сервер или имя модели, поменяйте `MODEL_ENDPOINT` и `MODEL_NAME`. Запросы к платным/удалённым моделям и их учётные данные настраивает ваше приложение; не вставляйте секреты в браузерный код.

## Интеграция шаг за шагом: счётчик без модели (для проверки)

```sh
corepack pnpm install
corepack pnpm --filter @capability-runtime/core build
corepack pnpm --filter @capability-runtime/example-counter start
```

Результат: `{"status":"completed","count":2}`. Здесь используется тестовый планировщик с заранее известным ответом: он позволяет проверить работу ядра без сервера модели. Полный код с тестами: [`examples/counter/src/index.ts`](../examples/counter/src/index.ts). Основные части:

```ts
import { CapabilityRuntime } from '@capability-runtime/core'
import type { Capability, Planner } from '@capability-runtime/core'

const state = { count: 0 }

// Детерминированный планировщик: для этого примера модель и сеть не нужны.
const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}

const add: Capability<{ amount: number }> = {
  name: 'counter.add',
  description: 'Add a positive integer to the counter',
  parameters: {
    type: 'object', additionalProperties: false, required: ['amount'],
    properties: { amount: { type: 'integer', minimum: 1 } },
  },
  schema: {
    parse(input: unknown) {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount')) {
        throw new Error('Ожидается только { amount }')
      }
      const amount = (input as { amount: unknown }).amount
      if (!Number.isSafeInteger(amount) || (amount as number) < 1) {
        throw new Error('Нужно положительное безопасное целое число')
      }
      return { amount: amount as number }
    },
  },
  effect: 'local',
  confirmation: 'none', // Осознанный отказ от подтверждения локального действия.
  available: ({ amount }) => Number.isSafeInteger(state.count + amount),
  execute: ({ amount }) => { state.count += amount },
}

const runtime = new CapabilityRuntime({
  planner,
  capabilities: [add],
  getContext: () => ({ count: state.count }),
})

const COUNTER_REQUEST = 'Add two to the counter'
const result = await runtime.request(COUNTER_REQUEST)
console.log(result.status, state.count) // completed 2
```

**Что здесь происходит:** `parameters` подсказывает модели формат аргументов, но **не валидирует** их; `schema.parse` проверяет контракт. `getContext` возвращает свежий снимок простых JSON-данных: планировщик узнаёт значение счётчика, а ядро отслеживает его изменение. Счётчик меняется только через принадлежащую приложению `execute`. `confirmation: 'none'` указан явно: по умолчанию подтверждение требуется для **всех** действий, даже локальных. Для действий на backend и автосохранения не указывайте `confirmation`, чтобы сохранить защиту по умолчанию. Ядро не умеет определять последствия по телу функции.

## Подтверждение и актуальные права

```ts
const save: Capability<{ amount: number }> = {
  name: 'counter.save',
  description: 'Persist a counter value through the application backend',
  schema: add.schema,
  effect: 'backend', // Без переопределения: по умолчанию ждём подтверждения.
  available: () => Number.isSafeInteger(state.count),
  authorize: () => currentUserCanSave(), // Повторная проверка после подтверждения.
  execute: async ({ amount }) => {
    await applicationApi.saveCounter(amount) // API приложения, не сервер AIReachable.
  },
}
```

Это **фрагмент**, а не часть запускаемого счётчика: `currentUserCanSave` и `applicationApi` предоставляет ваше приложение. После регистрации backend-действия `await runtime.request(...)` может вернуть `pending`. Покажите пользователю `result.pending.step`, `result.effect` и заявленные приложением последствия. Только после согласия вызовите `await runtime.confirm()`; при отказе — `runtime.reject()`. Подтверждение не заменяет авторизацию: перед вызовом ядро заново проверит контекст, аргументы, доступность и `authorize`, а backend обязан самостоятельно проверить права. Функция `authorize` не отправляется модели. Отказ или ошибка прекращает оставшиеся шаги; уже выполненные не откатываются. В [независимом примере с заметками](../examples/desk/README.ru.md) проверяется цепочка из двух шагов и отзыв прав во время ожидания подтверждения.

## Справочник по API ядра

Импортируйте из `@capability-runtime/core`:

| Экспорт | Контракт |
| --- | --- |
| `new CapabilityRuntime({ planner, capabilities, getContext })` | Отдельный runtime с глобально обнаруживаемым списком возможностей. Сохраняйте экземпляр, пока план ждёт подтверждения. Конструктор отвергает некорректные/повторяющиеся имена и слишком большой реестр. |
| `runtime.request(instruction, signal?)` | Возвращает `Promise<RuntimeStatus>`. Считывает актуальный контекст, запрашивает план, проверяет, не устарел ли он за время ответа модели, затем выполняет шаги до конца, подтверждения или ошибки. Пустая/слишком длинная инструкция не принимается. |
| `runtime.confirm(signal?)` | Продолжает ожидающий шаг после повторной проверки контекста и прав. Без ожидающего плана или во время другого действия выбрасывает ошибку. |
| `runtime.reject()` | Отказывает в ожидающем действии; результат `rejected` включает ранее завершённые шаги. Без ожидающего плана или во время другого действия выбрасывает ошибку. |
| `Planner.propose(request)` | Асинхронно возвращает **недоверенный** JSON-подобный результат. В `request`: инструкция, публичные имена/описания/параметры, контекст и необязательный сигнал отмены. Формат ответа: `{ steps: [{ capability: 'имя', args: { ... } }] }` либо `{ steps: [] }`. |
| `Capability<T>` | Имя, описание, необязательные `parameters`, обязательные `schema.parse`, `execute` и `effect`, необязательные `available`, `authorize` и `confirmation`. |

Поля `Capability<T>`:

| Поле | Назначение |
| --- | --- |
| `name` | Уникальное имя длиной до 128 символов: сначала латинская буква, далее буквы, цифры, `.`, `_` или `-`. Части имени `constructor`, `prototype`, `__proto__` запрещены. |
| `description`, `parameters?` | Подсказка планировщику: описание и контекст могут уйти на сервер модели. Не передавайте секреты. `parameters` — JSON-безопасные метаданные, обычно объект, похожий на JSON Schema; ядро **не** проверяет по нему аргументы. |
| `schema.parse(input)` | Проверка аргументов приложением. Должна отвергать неверные аргументы и вернуть JSON-безопасный результат, **совпадающий в JSON-представлении** с предложенными аргументами; преобразование типов и добавление полей не допускаются. Повторяется после подтверждения. |
| `available?(args)` | Актуальные условия выполнения в интерфейсе; только `true` разрешает шаг. Иное значение приводит к причине ошибки `unavailable`. |
| `authorize?(args)` | Проверка прав приложением; только `true` разрешает шаг, иначе — `denied`. Повторяется после подтверждения; не заменяет проверку прав на backend. Обе проверки получают отдельные копии аргументов. |
| `execute(args)` | Функция приложения вызывается после валидации, проверок и необходимого подтверждения; её возвращаемое значение не включается в результат. При ошибке — `execution_error` и `outcomeUnknown: true`. |
| `effect` | Обязательное значение `'local'`, `'backend'` или `'unknown'`. Верная классификация — ответственность приложения. |
| `confirmation?` | `'required'` или `'none'`; при отсутствии поля подтверждение **требуется** независимо от эффекта. Отказывайтесь от него намеренно. |

`getContext()` должен каждый раз возвращать свежий снимок **простых JSON-безопасных данных** приложения. Без Vue-прокси, экземпляров классов, дат, функций, геттеров, циклов, секретов и лишних данных. Runtime проверяет изменение контекста во время планирования, между шагами и ожидания подтверждения; если состояние изменилось и вернулось к прежнему, равенство сериализованных снимков этого не обнаружит. Права проверяйте через `authorize`, не публикуйте их в контексте модели.

### Результаты и ошибки

`RuntimeStatus` — объединение типов по `result.status`:

| Статус | Значение |
| --- | --- |
| `completed` | Все шаги завершены; поля `completed` и `unattempted: []`. |
| `no_changes` | Планировщик вернул `{ steps: [] }`. |
| `pending` | Перед `pending.step` требуется подтверждение. Смотрите `effect`, `plan`, `completed` и `unattempted`, затем подтвердите или отклоните. У runtime только один ожидающий план. |
| `rejected` | Пользователь отклонил `declined`; завершённые шаги остаются в `completed`, отклонённый входит в `unattempted`. |
| `failed` | Остановка на `failed.index` / `failed.step`; содержит `completed`, `unattempted` **после** неудачного шага и `failed.reason`. |
| `invalid_plan` | Неверный план, неизвестная возможность, недопустимая инструкция или превышение лимитов. Ничего не выполнено. Ошибочные аргументы **при выполнении** приводят к `failed` / `invalid_args`, возможно после уже завершённых шагов. |
| `planner_error`, `context_error`, `stale_planning`, `cancelled` | Ошибка планировщика, неверный контекст, состояние изменилось за время планирования или отмена до выполнения. Ничего не выполнено. |

Возможные `failed.reason`: `invalid_args`, `unavailable`, `denied`, `stale`, `cancelled`, `execution_error`, `check_error`. Ошибка функций проверки превращается в `check_error` без разглашения сообщения исключения. При ошибке `execute` результат может быть неизвестен (`outcomeUnknown: true`): внешний эффект, возможно, уже произошёл. `completed` **не откатывается**. Не повторяйте неидемпотентную операцию на backend без проверки фактического состояния. Вызовы `request`, `confirm` и `reject` в неподходящий момент выбрасывают исключение. Отмена кооперативна и не прерывает выполняющуюся функцию приложения `execute`.

Текущие лимиты: 64 зарегистрированные возможности, 32 КиБ общих подсказок, 16 шагов плана, инструкция до 4 КиБ, JSON-безопасные данные до 64 КиБ и ограниченная вложенность. Это ограничения прототипа, а не настраиваемые параметры.

## Провайдер модели: что настраивать в своём приложении

Необязательный пакет `@capability-runtime/provider-openai-compatible` реализует `Planner` поверх Chat Completions:

```ts
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Прокси того же источника настраивает ВАШЕ приложение.
  model: 'qwen3.8-flash-next-q2_0',
  timeoutMs: 30_000, // Необязательно; значение по умолчанию такое же.
})
// Передайте planner в new CapabilityRuntime({ planner, capabilities, getContext }).
```

Адаптер отправляет `POST <baseUrl>/chat/completions`, ожидает JSON Chat Completions с одним завершённым вариантом ответа, разбирает JSON из сообщения ассистента и передаёт его ядру **без права на исполнение**. `baseUrl` может быть абсолютным HTTP(S)-префиксом или путём того же источника. `fetch?: typeof fetch` позволяет приложению передать свой транспорт, но **не** является API авторизации. Адаптер не добавляет заголовок Authorization; учётные данные должны оставаться в безопасном транспорте/backend приложения, а не в публичной сборке браузера. Ограничены размер запроса и ответа (по 1 МиБ), тайм-аут по умолчанию — 30 секунд; поддерживаются отмена и очистка сообщений сетевых ошибок. Локальный playground использует Vite-прокси к локальной модели **только при разработке**: это не production-прокси и не сервер AIReachable.

## Vue-адаптер (необязательный)

`@capability-runtime/vue` экспортирует `useCapabilityRuntime(options)` и `CapabilityRuntimeUsageError`:

```ts
import { reactive } from 'vue'
import { useCapabilityRuntime } from '@capability-runtime/vue'

const state = reactive({ count: 0 })
const assistant = useCapabilityRuntime({
  planner,
  capabilities: [{
    ...add,
    execute: ({ amount }) => { state.count += amount },
  }],
  getContext: () => ({ count: state.count }), // Обычная копия, не реактивный прокси.
})

await assistant.request('Добавь два')
if (assistant.status.value?.status === 'pending') {
  // Покажите действие человеку, затем вызовите assistant.confirm() или assistant.reject().
}
```

В этом фрагменте `planner` и `add` взяты из примера выше. Вызывайте композабл в `setup` компонента или в effect scope для автоматической очистки ресурсов. Каждый вызов создаёт отдельный runtime. `status`, `busy`, `error` — shallow refs только для чтения; `request`, `confirm`, `reject`, `cancel` — методы управления. `cancel()` прерывает выполняемый запрос, но **не отклоняет** уже ожидающее подтверждение; для этого вызовите `reject()`. Уничтожение scope отменяет активную работу и предотвращает дальнейшее обновление реактивного статуса. Неправильный порядок вызовов вызывает `CapabilityRuntimeUsageError`. См. [руководство Vue-адаптера](../packages/vue/README.ru.md) и [playground](../apps/playground/README.ru.md).

## Границы и безопасность

Приложение управляет исполняемыми функциями, схемами аргументов, правами, переходами, хранением данных и отображением UI. Модель видит только предоставленные ей описания и контекст; ей нельзя доверить проверку политик. `authorize` на клиенте не заменяет проверки на сервере. Автоматического отката, атомарных транзакций на несколько шагов, встроенного хранения, гарантий повторных попыток/идемпотентности и универсального предпросмотра эффектов нет. Пакеты ещё не публиковались.
