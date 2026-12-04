[English](README.md) · [Русский](README.ru.md)

# Пример счётчика

Минимальная запускаемая интеграция `@capability-runtime/core`: детерминированный планировщик и обычное состояние TypeScript, без модели, Vue, сети и сервера.

Из корня репозитория:

```sh
corepack pnpm install
corepack pnpm --filter @capability-runtime/core build
corepack pnpm --filter @capability-runtime/counter-example start
```

Ожидаемый вывод: `{"status":"completed","count":2}`. Три теста запускаются через `corepack pnpm --filter @capability-runtime/counter-example test`. Пошаговое описание, справочник API, подтверждение, подключение модели и Vue находятся в [руководстве разработчика](../../docs/guide.ru.md).
