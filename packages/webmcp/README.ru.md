# @aireachable/webmcp

WebMCP может читать безопасный контекст и предлагать план, но не подтверждать
его. Principal, permissions и approval принадлежат доверенной части host;
ответы используют стабильные редактированные ошибки Core.

Необязательный адаптер WebMCP для **внешнего планировщика**. Браузерный агент
вызывает `aireachable.describe` и получает текущее состояние, имена, описания
и схемы аргументов доступных действий. Затем он составляет собственный план и
передаёт его в `aireachable.submit`. Модель внутри страницы для этого не нужна.

```ts
import { CapabilityRuntime } from '@aireachable/core'
import { registerPlanTools } from '@aireachable/webmcp'

const runtime = new CapabilityRuntime(options)
const registration = await registerPlanTools({
  describe: () => runtime.describe(),
  submit: (proposal, signal, context) =>
    runtime.submit(proposal, signal, context),
})

// При закрытии приложения:
registration?.abort()
```

`submit` принимает точный `context` из `describe` и план, например
`{ "context": { ... }, "steps": [{ "capability": "project.navigate",
"args": { "projectId": "p1" } }] }`. Если состояние изменилось с момента
чтения, план не исполняется и возвращается `stale_planning`. Ядро проверяет
весь план и каждый шаг:
аргументы, доступность, права, актуальность состояния и необходимость
подтверждения. Подтверждение остаётся в UI приложения. В ответе на передачу
плана агент получает только статус и счётчики шагов; `describe` намеренно
передаёт агенту контекст приложения. Не включайте в него секретные данные.

Регистрация выполняется явно и возвращает `null`, если WebMCP недоступен либо
возникла ошибка. При закрытии отмените регистрацию. Отмена вызова передаётся
runtime через сигнал. Если приложение также использует локальную модель,
координируйте оба режима в приложении.
