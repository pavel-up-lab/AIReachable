[English](README.md) · [Русский](README.ru.md)

# AIReachable

AIReachable вызывает **зарегистрированные приложением функции, предложенные планировщиком**. Модель видит имена, описания, подсказки для аргументов и небольшой контекст приложения; она не исследует компоненты и не нажимает кнопки в DOM. Независимое от UI ядро проверяет каждый предложенный шаг и по умолчанию требует подтверждение.

> Все три пакета `@aireachable` опубликованы в версии `0.1.0`. В репозитории готовятся `@aireachable/core` и `@aireachable/vue` версии `0.2.0`; эти версии **ещё не опубликованы**. Юридическая проверка бренда/товарного знака AIReachable не завершена. В составе библиотеки нет backend приложения или production-прокси модели.

## Документация

| Задача | Документ |
| --- | --- |
| Подключить библиотеку к приложению | [Пошаговая интеграция](docs/guide.ru.md) |
| Зарегистрировать функции и обработать план, подтверждение и ошибки | [Справочник `@aireachable/core`](packages/core/README.ru.md) |
| Настроить OpenAI-совместимый endpoint | [Справочник HTTP-провайдера](packages/provider-openai-compatible/README.ru.md) |
| Подключить Vue 3 | [Справочник Vue-адаптера](packages/vue/README.ru.md) |
| Разобраться в границах пакетов | [Архитектура](docs/architecture/package-boundaries.ru.md) |
| Проверить архивы и оставшиеся условия релиза | [Чек-лист релиза](docs/release-checklist.ru.md) |
| Посмотреть версии и авторство | [Политика релизов](docs/release-policy.ru.md) · [MIT-лицензия](LICENSE) |

`packages/` содержит библиотеку; `examples/counter` и `examples/desk` — небольшие примеры использования; `apps/playground` — тестовое Vue-приложение. Код приложения и его backend не входят в библиотеку.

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
