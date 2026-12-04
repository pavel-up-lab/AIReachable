[English](README.md) · [Русский](README.ru.md)

# @aireachable/core

Независимое от UI ядро AIReachable. Приложение регистрирует функции и передаёт `Planner`; ядро проверяет JSON-план и вызывает только эти функции. В пакете нет транспорта модели, управления DOM, роутера или backend.

> **Не опубликован.** Организация `@aireachable` принадлежит владельцу проекта. Этот README входит в архив кандидата в релиз; пошаговый пример также есть в `docs/guide.ru.md` исходного репозитория (в tarball его нет). Ниже — самостоятельный справочник для установленного пакета.

## Публичные экспорты

Из `@aireachable/core`: `CapabilityRuntime` и типы `Capability<T>`, `Planner`, `PlanRequest`, `RuntimeOptions`, `RuntimeStatus`, `Step`, `CompletedStep`, `FailedStep`. Внутренние подпути **не экспортируются**.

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

Здесь планировщик детерминированный; для модели подойдёт любой объект с интерфейсом `Planner`. `getContext()` должен возвращать свежие простые JSON-данные без реактивных proxy и секретов. Каталог функций общий для экземпляра runtime: недоступное на данном экране действие всё равно может быть видно модели.

## Контракты

| API | Поведение |
| --- | --- |
| `new CapabilityRuntime({ planner, capabilities, getContext })` | Проверяет имена, повторы, эффекты и описания. Один экземпляр может ожидать один план. |
| `request(instruction, signal?)` | Снимает контекст, ждёт план, отклоняет устаревший контекст и выполняет шаги до конца, подтверждения или ошибки. Возвращает `Promise<RuntimeStatus>`. При параллельном вызове или ожидающем плане **выбрасывает исключение**. |
| `confirm(signal?)` | Продолжает ожидающий шаг, повторно проверяя контекст, аргументы, `available` и `authorize`. Может снова вернуть `pending`. Если подтверждать нечего или runtime занят — **выбрасывает исключение**. |
| `reject()` | Завершает ожидающий план со статусом `rejected`, сообщает о выполненных и оставшихся шагах. Без ожидающего плана или во время выполнения **выбрасывает исключение**. |
| `Planner.propose({ instruction, capabilities, context, signal? })` | Возвращает `Promise<unknown>`: недоверенный `{ steps: [{ capability: 'имя', args: { /* ... */ } }] }` либо `{ steps: [] }`. Получает только имена/описания/необязательные параметры и контекст — не исполняемые функции. |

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

Текущие лимиты: 64 функции, 32 КиБ общих подсказок, 16 шагов плана, инструкция до 4 КиБ, JSON-данные до 64 КиБ и глубина вложенности до 32. Лимиты встроены, не настраиваются. Качество модели и безопасность backend — за пределами гарантий ядра.
