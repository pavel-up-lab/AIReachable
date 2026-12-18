[English](README.md) · [Русский](README.ru.md)

# @aireachable/mcp

Все вызовы проходят общие проверки Core. MCP может только предложить действие:
`pending` возвращается как `INTERACTION_REQUIRED`, а подтверждение остается у
доверенной части приложения. Публичные ошибки содержат только стабильные
редактированные metadata.

**Register once. Connect any compatible AI.** Node.js-адаптер MCP для
зарегистрированных capabilities AIReachable Core. Браузерные сессии не
подключаются: мост WebMCP → Node — отдельная будущая задача.

Каждая capability становится MCP Tool с исходным именем, описанием и JSON
Schema из `parameters`. `defineCapability({ args })` создаёт схему
автоматически. Без `parameters` публикуется общая объектная схема, но Core
всё равно выполняет `schema.parse`. Необъектные схемы отклоняются при старте.
Tool вызывает `CapabilityRuntime.submit()` с одним шагом; проверки аргументов,
доступности, прав, актуальности состояния, подтверждения и ошибок остаются в
Core. Клиенту возвращаются только статус и счётчики — не аргументы, контекст
или результат функции. `outcomeUnknown: true` означает, что повтор возможен
только после проверки состояния приложения.

## Установка и пример

Node.js 22+:

```sh
npm install @aireachable/core @aireachable/mcp
```

В репозитории: `corepack pnpm build`; рабочие stdio- и HTTP-примеры находятся
в [examples/mcp-node](../../examples/mcp-node/README.md).

```ts
import { connectStdio } from '@aireachable/mcp'
import { defineCapability } from '@aireachable/core'

const note = defineCapability({
  name: 'note.open',
  description: 'Open note by id',
  args: { id: { type: 'string' } },
  effect: 'local',
  confirmation: 'none', // Без явного согласия Core запросит подтверждение.
  available: ({ id }) => id === 'n1',
  execute: ({ id }) => openNote(id),
})

await connectStdio({
  capabilities: [note],
  getContext: () => ({ activeNoteId: 'n1' }),
  planner: { propose: async () => ({ steps: [] }) },
})
```

Настройте MCP-клиент для запуска этого файла через `node` как stdio-сервер.
Логи пишите в stderr: stdout принадлежит протоколу. Один процесс содержит
один runtime. Хост сохраняет объект от `connectStdio()`, проверяет `pending()`
и через свой интерфейс вызывает `confirm()` либо `reject()`. У MCP-клиента
нет инструмента подтверждения.

## Удалённые подключения

`createHttpMcpHandler({ allowedHosts, authenticate, createOptions, onSession })`
возвращает `handle(request, response)` для Node HTTP-сервера. `authenticate`
проверяет учётные данные при **каждом** запросе и возвращает
`{ subject: string }` либо `null`. `createOptions(identity)` создаёт
capabilities и контекст для конкретного пользователя. `onSession` передаёт
хосту ID сессии и runtime для доверенного интерфейса подтверждения, не для
MCP Tool. Полный пример с подключением клиента через официальный SDK:
[examples/mcp-node](../../examples/mcp-node/README.md).

Каждая HTTP-сессия имеет отдельный Core runtime и закреплённый `subject`;
одного ID сессии недостаточно для доступа. Указывайте точные значения Host
(с портом). Origin без разрешения отклоняется, а нативные клиенты могут не
передавать Origin. Для удалённой сети обеспечьте TLS и защиту токенов.
Бэкенд обязан проверять права самостоятельно.

По умолчанию разрешены до 100 сессий; `sweep()` удаляет неактивные (30 минут),
`close()` закрывает все при остановке. Сессии с ожидающим подтверждением не
удаляются и не могут быть закрыты клиентом до решения хоста. Продумайте
политику отзыва учётных данных и незавершённых запросов. Вызовы MCP не
используют `planner.propose`; параметр `planner` пока обязателен для
совместимости с `RuntimeOptions` Core.
