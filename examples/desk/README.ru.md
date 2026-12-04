[English](README.md) · [Русский](README.ru.md)

# Пример без UI-фреймворка

Второе независимое приложение для `@capability-runtime/core`: без Vue, LLM, браузера, API-ключей и сети. Детерминированный планировщик можно заменить любым `Planner`. Приложение регистрирует `note.open` и `note.archive`, само хранит заметки и объявляет архивацию действием с backend-эффектом, для которого по умолчанию нужно подтверждение. `archivedIds` в примере — **локальные тестовые данные, не настоящий backend**.

Запуск из корня репозитория:

```sh
corepack pnpm install
corepack pnpm build
corepack pnpm --filter @capability-runtime/example-desk test
```

Интеграция публичного API находится в [`src/index.ts`](src/index.ts), а сценарии запроса, подтверждения и отказа — в [`test/desk.test.mjs`](test/desk.test.mjs). Если право отозвано во время ожидания подтверждения, результат будет `failed` с причиной `denied`; настоящий backend должен отдельно проверять права на запись. Пакеты не публикуются.
