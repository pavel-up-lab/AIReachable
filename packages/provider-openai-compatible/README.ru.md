[English](README.md) · [Русский](README.ru.md)

# @aireachable/provider-openai-compatible

Необязательная HTTP-реализация интерфейса `Planner` для AIReachable. Приложение выбирает OpenAI-совместимый endpoint **Chat Completions** и имя модели; провайдер запрашивает JSON-план, но не вызывает функции. Передайте его как `planner` в `@aireachable/core`: ядро считает ответ недоверенным.

> Версия `0.1.0` опубликована и не меняется в этом релизе. Это самостоятельный справочник установленного пакета; интеграция по шагам — в `docs/guide.ru.md` исходного репозитория.

## Настройка в приложении

```ts
import { CapabilityRuntime } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Прокси вашего приложения на том же источнике.
  model: 'your-model-name',
  timeoutMs: 30_000, // Необязательно; значение по умолчанию такое же.
})

const runtime = new CapabilityRuntime({
  planner,
  capabilities, // Функции приложения: провайдер их не добавляет.
  getContext: () => ({ screen: currentScreen }), // Простой снимок без секретов.
})
```

Здесь показан **фрагмент интеграции**: `capabilities` и `currentScreen` определяет приложение. `baseUrl` — API-префикс, провайдер дописывает `/chat/completions`. Допустим HTTP(S)-URL или путь того же источника вроде `/api/llm/v1`; учётные данные, query и fragment в URL запрещены. `model` — непустая строка, `timeoutMs` — положительное безопасное целое. `fetch?: typeof globalThis.fetch` позволяет предоставить транспорт приложения; провайдер сам не добавляет авторизацию или произвольные заголовки.

## Формат обмена

Провайдер отправляет `POST <baseUrl>/chat/completions` с `Content-Type: application/json`, полем `model`, `max_completion_tokens: 4096` и двумя `messages`. System-сообщение запрашивает JSON только в виде:

```json
{"steps":[{"capability":"registered name","args":{}}]}
```

Если подходящего действия нет, запрашивается `{"steps":[]}`. Содержимое user-сообщения — **строка с JSON** `{ "instruction": "...", "capabilities": [{ "name": "...", "description": "...", "parameters": {} }], "context": {} }` (необязательное `parameters` может отсутствовать). DOM, функции `execute`, `schema.parse`, проверки доступности/прав и политика эффектов не отправляются. **Инструкция, описания, параметры и контекст отправляются endpoint**: не включайте секреты и чувствительные данные.

Провайдер требует HTTP `200`, JSON content type и **один** вариант с `finish_reason: "stop"` и `message.role: "assistant"`, содержащий непустую JSON-строку. Он разбирает её и возвращает `unknown`. Он **не** использует OpenAI tool/function calling, не проверяет имена возможностей и не разрешает выполнение: это делает ядро. Ошибки транспорта/формата приводят к отклонению `propose()`; при использовании через ядро это статус `planner_error`, без раскрытия тела ответа или деталей сервера в UI.

Размер запроса и ответа ограничен 1 МиБ каждый. Тайм-аут по умолчанию — 30 секунд; необязательный `PlanRequest.signal` прерывает HTTP-запрос. Отмена и тайм-аут работают даже с `fetch`, который игнорирует сигнал. Они **не** отменяют уже выполняющуюся функцию приложения и ранее завершённые шаги.

## Граница ответственности

Пакет не запускает сервер модели, не предоставляет ключи API, лимиты запросов, production-прокси или серверную авторизацию. Храните токены на backend приложения, не в `VITE_*` и не в браузерной сборке. Playground использует Vite-прокси для локальных моделей на loopback; к остальным endpoint обращается напрямую и требует CORS. Серверные проверки прав и аргументов остаются задачей приложения.
