[English](README.md) · [Русский](README.ru.md)

# Пример счётчика

Минимальная запускаемая интеграция `@aireachable/core`: обычный счётчик на TypeScript. Два режима запуска — с настоящей локальной моделью и без модели. Vue и сервер приложения не нужны.

В [`src/index.ts`](src/index.ts) аргумент задан прямо в
`defineCapability({ args: { ... } })` (строгая проверка и подсказка модели);
использован `createCapabilityBuilder`. Они сохраняют обычные проверки
`CapabilityRuntime`: `schema.parse` по-прежнему проверяет аргументы модели,
а локальное действие явно отключает подтверждение.

**С настоящей моделью:** запустите OpenAI-совместимый сервер с `qwen3.8-flash-next-q2_0` по адресу `http://127.0.0.1:8080/v1`, затем из корня репозитория:

```sh
corepack pnpm install
corepack pnpm counter:model
```

Текст для модели находится в константе `COUNTER_REQUEST` файла [`src/index.ts`](src/index.ts). Измените её, чтобы отправить другую фразу; `MODEL_ENDPOINT` и `MODEL_NAME` задают сервер и модель. Результат зависит от ответа модели; см. [пошаговый разбор запроса](../../docs/guide.ru.md).

**Проверка без модели:**

```sh
corepack pnpm --filter @aireachable/example-counter start
```

Ожидаемый вывод без модели: `{"status":"completed","count":2}`. Тесты запускаются через `corepack pnpm --filter @aireachable/example-counter test`. Разбор работы, справочник API, подтверждение и Vue находятся в [руководстве разработчика](../../docs/guide.ru.md).
