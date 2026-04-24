Это мобильное приложение `/Industry` на Expo React Native.

Нужно не начинать Communities с нуля, а сначала аккуратно проанализировать, что уже реализовано в mobile, сравнить это с текущей web-версией и backend contract, а потом доделать только реальные gaps до максимально качественного состояния.

Главный контекст:

- Это отдельный mobile client.
- Backend уже существует отдельно и задеплоен на Vercel.
- Нельзя создавать новый backend в этом repo.
- Нельзя переносить Next.js, App Router, route handlers, server actions, DOM-only код и web-only зависимости.
- Нельзя дублировать серверную бизнес-логику.
- Нельзя вызывать `/api/internal/*`.
- Все сетевые вызовы должны идти через shared/api и React Query hooks, не через `fetch` внутри экранов.
- API base URL:
  - `EXPO_PUBLIC_API_BASE_URL=https://industry-rho.vercel.app`
- Web source of truth repo:
  - `/Users/vitaliy/Documents/Industry code`
- ТЗ по Communities:
  - открой и используй файл с актуальным заданием, а не старую память о задаче

Что нужно сделать:

1. Сначала быстро изучи текущий Expo-клиент:
   - navigation
   - auth/session
   - shared/api
   - React Query hooks/cache
   - search flow
   - compose flow
   - post/feed components
   - modal/sheet primitives
   - upload/crop flow
   - theme tokens

2. Затем проведи audit текущей реализации Communities в mobile:
   - что уже реализовано и совпадает с web/backend
   - что реализовано частично
   - что реализовано неверно
   - чего ещё нет

3. Сравни mobile строго с:
   - текущим web UI/behavior
   - текущими communities endpoints
   - текущими labels из `lib/i18n.ts`

4. До начала крупных правок создай компактный рабочий файл состояния в mobile repo, например:
   - `docs/communities-mobile-status.md`

5. В этот файл кратко фиксируй:
   - completed
   - in progress
   - remaining gaps
   - backend/web mismatches if any

Это нужно, чтобы не раздувать контекст чата повторениями и не терять состояние работы.

Формат работы:

- Не пересказывай каждый раз весь проект.
- Опирайся на свой status file и обновляй его по мере продвижения.
- В ответах пользователю держи summaries короткими и high-signal.
- Большие списки дублируй в файл, а не в чат.

Порядок выполнения:

1. Audit текущего состояния Communities в mobile.
2. Короткий gap report:
   - `Correct`
   - `Partial`
   - `Missing`
   - `Wrong vs web/backend`
3. Затем реализация только оставшихся gaps.
4. После изменений обязательная проверка:
   - typecheck
   - lint/test если есть
   - search -> communities tab
   - create community modal
   - banner upload/crop
   - join/request/leave flows
   - detail screen
   - moderation
   - owner settings edit
   - owner delete community
   - write to community -> create post -> return to detail

Требования к качеству:

- Сохраняй product behavior максимально близко к текущему web source of truth.
- Не откатывай уже хорошие mobile-части только потому, что ты бы сделал иначе.
- Если что-то уже реализовано корректно, не переписывай без причины.
- Если mobile архитектура требует адаптации, адаптируй аккуратно, но не меняй продуктовый смысл.
- Не ломай существующий UI/UX и unrelated flows.

Отчёт в конце:

- что уже было в проекте до тебя
- что ты исправил/доделал
- что проверил
- какие gaps остались
- какие решения были сознательной RN-адаптацией относительно web
