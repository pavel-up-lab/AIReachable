# MCP-сервер Project desk

Отдельный Node.js сервер с синтетическими проектами: у каждого подключения
собственная копия данных, **открытая вкладка браузера не изменяется**. Действия
проходят проверку Core; создание, редактирование и удаление требуют подтверждения
на стороне хоста, а не через MCP.

Из корня репозитория запустите в одном терминале:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
PLAYGROUND_MCP_TOKEN=choose-a-local-token corepack pnpm --filter @aireachable/playground mcp
```

В другом терминале запустите клиент с тем же токеном:

```sh
PLAYGROUND_MCP_TOKEN=choose-a-local-token corepack pnpm --filter @aireachable/playground mcp:client
```

Удаление возвращает `pending`. Проверьте шаг на сервере и введите в **терминале
сервера** `approve <session-id>` или `reject <session-id>`. Внешнему MCP-клиенту
нужны endpoint `http://127.0.0.1:3001/mcp` и заголовок
`Authorization: Bearer <PLAYGROUND_MCP_TOKEN>` на каждом запросе.

## Мост к вкладке браузера

Этот вариант управляет **только явно подключённой вкладкой**, а не отдельными
данными Node.js сервера выше. Запустите из корня репозитория в разных терминалах:

```sh
corepack pnpm playground
corepack pnpm --filter @aireachable/playground mcp:bridge
```

Откройте точный адрес из вывода Vite (обычно `http://127.0.0.1:5173`),
нажмите **«Включить MCP-мост»** в отдельном блоке над рабочей областью
Project desk и скопируйте одноразовый код. В третьем терминале выполните:

```sh
corepack pnpm --filter @aireachable/playground mcp:bridge:client
```

Введите код по запросу (или задайте `PLAYGROUND_PAIR_CODE` для встроенного
клиента). Клиент показывает инструменты, открывает Atlas и запрашивает его
удаление. Удаление остаётся `pending` до решения **на странице браузера**:
проверьте аргументы и подтвердите или отклоните действие. MCP-инструмента
подтверждения нет.

Для стороннего клиента адрес моста — `http://127.0.0.1:3002/mcp`.
Начальный запрос `initialize` должен содержать
`Authorization: Bearer <одноразовый-код>`. Из ответа возьмите
`X-Playground-Session-Token`; на всех последующих запросах отправляйте
`Authorization: Bearer <токен-сессии>` и полученный `Mcp-Session-Id`.
Код действует пять минут, используется один раз и после подключения больше
не годится. Порт задаётся переменной `PLAYGROUND_BRIDGE_PORT` в обоих процессах.
WebSocket принимает только точный Origin `http://127.0.0.1:5173` по умолчанию.
Если порт занят и Vite выбрал другой, перезапустите мост с точным адресом
из вывода Vite: например,
`PLAYGROUND_BRIDGE_ORIGIN=http://127.0.0.1:5177 corepack pnpm --filter @aireachable/playground mcp:bridge`.
Не открывайте страницу как `localhost`: нужен адрес `127.0.0.1`.
HTTP проверяет точный Host,
loopback и отсутствие Origin. Не публикуйте порт в сети и не раскрывайте код
или токен: это локальная демонстрация, а не production-сервис.

### Управление вкладкой из OpenCode V2

Локальный stdio-прокси `apps/playground/mcp/dist/opencode.js` передаёт схемы
и вызовы функций подключённой вкладки. Файл
[`opencode.jsonc`](../../../opencode.jsonc)
уже описывает MCP-сервер `playground`, но **по умолчанию отключает его**: это
не позволяет OpenCode случайно потратить одноразовый код при запуске.
Откройте OpenCode в этом рабочем дереве, чтобы использовать конфигурацию проекта.

1. Выполните `corepack pnpm build`, запустите страницу и мост по инструкции
   выше, включите вкладку и скопируйте новый одноразовый код.
2. Из корня репозитория запишите код во временный файл, доступный только
   владельцу. Замените `YOUR_ONE_TIME_CODE` без угловых скобок:

   ```sh
   PLAYGROUND_PAIR_CODE_FILE=/tmp/opencode/aireachable-playground-pair corepack pnpm --filter @aireachable/playground-mcp bridge:pair -- YOUR_ONE_TIME_CODE
   ```

3. В OpenCode удалите `"disabled": true` из `opencode.jsonc`
   (или поставьте `false`), затем через
   `/mcps` подключите `playground`. Дождитесь статуса connected и попросите
   агента вызвать `playground_project_navigate` или
   `playground_project_delete`. При включённом Code Mode инструменты
   доступны через `tools.playground`. Подтверждение действий остаётся
   **на странице браузера**.

Прокси читает и удаляет временный файл при запуске, затем хранит токен
сессии только в своём процессе; в MCP stdout секреты не выводятся. После
отключения или для новой сессии подключите вкладку заново и повторите шаги
с новым кодом. Статический Bearer-токен в настройках удалённого MCP здесь
не подходит: начальный код расходуется первым запросом.
