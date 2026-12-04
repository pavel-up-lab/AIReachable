# Архитектура: модули библиотеки и FSD демоприложения

[English](package-boundaries.md) · [Русский](package-boundaries.ru.md)

Feature-Sliced Design [предназначена для архитектуры приложений](https://feature-sliced.github.io/documentation/docs/get-started/overview), а не для внутренностей переиспользуемой библиотеки. Поэтому FSD применяется к Vue playground, а библиотечные пакеты разделены на внутренние модули с **одним публичным входом каждый**. Первые версии `0.1.0` опубликованы; ядро и Vue `0.2.0` — кандидаты в релиз. Пакеты не импортируют код из `apps/` и `examples/`.

| Каталог | Ответственность | Публичный интерфейс |
| --- | --- | --- |
| `packages/core/src/types` | Контракты `Planner`, `Capability`, `RuntimeStatus` | Реэкспортируются из `@aireachable/core` |
| `packages/core/src/registry` | Реестр функций и ограниченные описания для модели | Внутренний модуль |
| `packages/core/src/validation` | Проверка JSON-данных и планов модели | Внутренний модуль |
| `packages/core/src/runtime` | Планирование, проверка актуальности, подтверждение, исполнение | `CapabilityRuntime` экспортируется через корень пакета |
| `packages/provider-openai-compatible/src/config` | Типы транспорта и проверка адреса | Типы экспортируются через корень пакета |
| `packages/provider-openai-compatible/src/transport` | Chat-запрос, ограничение HTTP-ответа и разбор | `createOpenAICompatibleProvider` экспортируется через корень пакета |
| `packages/vue/src/composable` | Необязательный Vue-композабл и управление жизненным циклом | Экспортируется через корень `@aireachable/vue` |

`Planner` — интерфейс внедрения зависимости: приложение вправе передать любой объект с `propose(request): Promise<unknown>`. OpenAI-совместимый провайдер — лишь **одна необязательная реализация**. Приложение задаёт `baseUrl`, `model`, необязательные `timeoutMs` и свой `fetch`. В ядре нет зашитого URL, имени модели или UI-фреймворка. Учётные данные и production-прокси обеспечивает интегрирующее приложение. Библиотека не запускает LLM-сервер и не создаёт собственный backend.

Зависимости FSD демоприложения: `app → pages → features → entities → shared`. `app/config/model.ts` получает публичные настройки маршрутизации модели; `app/providers/integration.ts` создаёт планировщик и принимает зарегистрированные возможности. `app/App.vue` подключает к этим настройкам `features/project-actions` и передаёт их в `pages/project-desk`. Страница отображает экран и использует `features/assistant` для Vue-управления. `entities/project` хранит локальные данные проектов; `shared/lib` содержит общие проверки. Срезы features/entities экспортируются через публичные `index.ts`. Features не импортируют соседние срезы или слой app: их соединяет app-композиция. Это код **приложения**, а не библиотечные функции.

Адрес `MODEL_PROXY_TARGET` используется лишь конфигурацией Vite-сервера при разработке; `VITE_MODEL_BASE_URL`, `VITE_MODEL_NAME`, `VITE_MODEL_TIMEOUT_MS` — публичные переменные клиентской сборки. Не храните API-ключи в `VITE_*`. Значения модели и endpoint по умолчанию принадлежат только примерам, не библиотеке. Поведение runtime описано в [руководстве разработчика](../guide.ru.md).
