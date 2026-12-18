[English](README.md) · [Русский](README.ru.md)

# AIReachable

Основной принцип: **ИИ предлагает. Runtime проверяет. Приложение выполняет.**
Модель, MCP и WebMCP не задают principal и не подтверждают действия. Описание
schema-first API, политик, протокола подтверждения, структурированных ошибок и
границ гарантий находится в [P0 runtime](docs/p0-runtime.md) (англ.).

AIReachable вызывает **зарегистрированные приложением функции, предложенные планировщиком**. Модель видит имена, описания, подсказки для аргументов и небольшой контекст приложения; она не исследует компоненты и не нажимает кнопки в DOM. Независимое от UI ядро проверяет каждый предложенный шаг и по умолчанию требует подтверждение.

## Установка из npm

| Пакет | Назначение |
| --- | --- |
| [`@aireachable/core`](https://www.npmjs.com/package/@aireachable/core) | Независимое от фреймворка ядро |
| [`@aireachable/vue`](https://www.npmjs.com/package/@aireachable/vue) | Адаптер для Vue 3 |
| [`@aireachable/provider-openai-compatible`](https://www.npmjs.com/package/@aireachable/provider-openai-compatible) | Провайдер для OpenAI-совместимых моделей |
| [`@aireachable/webmcp`](https://www.npmjs.com/package/@aireachable/webmcp) | Подключение внешнего браузерного агента через WebMCP |
| [`@aireachable/mcp`](https://www.npmjs.com/package/@aireachable/mcp) | Node.js MCP-сервер (stdio и Streamable HTTP) |

```sh
npm install @aireachable/core @aireachable/vue @aireachable/provider-openai-compatible
```

Устанавливайте только нужные приложению пакеты: Vue-адаптер, провайдер и WebMCP необязательны.

## Документация

| Задача | Документ |
| --- | --- |
| Подключить библиотеку к приложению | [Пошаговая интеграция](docs/guide.ru.md) |
| Зарегистрировать функции и обработать план, подтверждение и ошибки | [Справочник `@aireachable/core`](packages/core/README.ru.md) |
| Настроить OpenAI-совместимый endpoint | [Справочник HTTP-провайдера](packages/provider-openai-compatible/README.ru.md) |
| Подключить Vue 3 | [Справочник Vue-адаптера](packages/vue/README.ru.md) |
| Подключить внешнего браузерного агента | [Справочник WebMCP-адаптера](packages/webmcp/README.ru.md) |
| Подключить внешний MCP-клиент к Node.js | [Справочник MCP-адаптера](packages/mcp/README.ru.md) · [Рабочий пример](examples/mcp-node/README.md) |
| Разобраться в границах пакетов | [Архитектура](docs/architecture/package-boundaries.ru.md) |
| Проверить архивы и оставшиеся условия релиза | [Чек-лист релиза](docs/release-checklist.ru.md) |
| Посмотреть версии и авторство | [Политика релизов](docs/release-policy.ru.md) · [MIT-лицензия](LICENSE) |

`packages/` содержит библиотеку; `examples/counter`, `examples/desk` и `examples/mcp-node` — небольшие примеры использования; `apps/playground` — тестовое Vue-приложение. Код приложения и его backend не входят в библиотеку.

## Запуск из репозитория

Нужны Node.js 22, Corepack и версия pnpm из `package.json`:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm check:packages
```

Счётчик без модели: `corepack pnpm --filter @aireachable/example-counter start`. Для живой модели запустите OpenAI-совместимый сервер по адресу `http://127.0.0.1:8080/v1` с моделью `qwen3.8-flash-next-q2_0` и выполните `corepack pnpm counter:model`. UI-пример описан в [инструкции playground](apps/playground/README.ru.md); он использует только вымышленные данные и прокси модели только для разработки.

Приложение отвечает за исполняемые функции, права, серверную авторизацию, ключи и хранение данных. Многошаговый план может остановиться после частичного выполнения: автоматического отката и гарантированной идемпотентности операций с backend нет.
