[English](README.md) · [Русский](README.ru.md)

# @capability-runtime/provider-openai-compatible

Необязательный провайдер AIReachable для OpenAI-совместимого Chat Completions
endpoint, адрес и имя модели задаёт приложение:

```ts
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Прокси вашего приложения.
  model: 'your-model-name',
  timeoutMs: 30_000, // Необязательно; можно также передать свой fetch.
})
```

Провайдер возвращает **недоверенный JSON-план**, не вызывает функции приложения.
Передавайте его как `planner` в `@capability-runtime/core`. Он не запускает
сервер и не добавляет Authorization: безопасный backend, аутентификация,
ограничение запросов и CORS принадлежат приложению. Не помещайте ключи в
браузерную сборку. Модель получает запрос, описания функций, параметры и
контекст; не включайте секреты. Формат и ограничения описаны в
`docs/guide.ru.md` исходного репозитория.

**Кандидат в релиз, пока не опубликован.** Имя и npm-scope предварительные.
