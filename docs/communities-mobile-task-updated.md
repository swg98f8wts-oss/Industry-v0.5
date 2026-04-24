# Communities for Expo React Native

Нужно довести feature `Communities` в мобильном приложении `/Industry` на Expo React Native до состояния, максимально близкого к текущей web-версии, и подключить mobile только к уже существующему backend на Vercel.

## Главный контекст

- Это отдельный mobile client.
- Backend communities уже существует отдельно и менять его не нужно.
- Все вызовы communities из mobile должны идти только в существующий backend:
  - `EXPO_PUBLIC_API_BASE_URL=https://industry-rho.vercel.app`
- Нельзя делать прямые запросы в Supabase из mobile для communities.
- Нельзя создавать новый backend, новый communities API или дублировать серверную бизнес-логику в mobile.
- Нельзя переносить Next.js/App Router/server-only код в Expo.
- Нельзя вызывать `/api/internal/*`.
- Все сетевые вызовы должны идти через shared `api` layer и React Query hooks, а не через `fetch` внутри экранов.
- Не трогать unrelated части приложения и не делать лишних рефакторингов.
- Communities должны быть лёгкими по нагрузке: грузить только реально нужные данные, moderation-данные тянуть лениво, без polling.

## Как работать

1. Сначала быстро проанализируй текущее состояние Expo-клиента:
   - navigation
   - shared/api client
   - auth/session слой
   - React Query hooks и cache layer
   - reusable post/feed/profile UI
   - modal/sheet primitives
   - upload/crop flow
   - theme tokens
2. Не начинай с переписывания всего с нуля.
3. Сначала сравни уже сделанное в mobile с web source of truth и backend contract.
4. Зафиксируй:
   - что уже реализовано корректно
   - что реализовано частично
   - что не реализовано
   - что реализовано, но расходится с текущей web-версией
5. Потом доделывай только реальные gaps.
6. Все изменения делай изолированно под Communities.

## Источник правды по web

Используй именно текущую реализацию в этом репозитории как source of truth:

- `components/app/screens/communities-search-panel.tsx`
- `components/app/screens/community-detail-screen.tsx`
- `components/app/screens/community-ui-primitives.tsx`
- `components/app/screens/search-screen.tsx`
- `components/app/screens/compose-screen.tsx`
- `components/app/industry-shell.tsx`
- `components/app/screens/profile-screen.tsx`
- `components/image-crop-modal.tsx`
- `lib/i18n.ts`
- `lib/types.ts`
- `app/api/communities/route.ts`
- `app/api/communities/[id]/route.ts`
- `app/api/communities/[id]/join/route.ts`
- `app/api/communities/[id]/leave/route.ts`
- `app/api/communities/[id]/posts/route.ts`
- `app/api/communities/[id]/requests/route.ts`
- `app/api/communities/[id]/members/route.ts`

Web repo path:

- `/Users/vitaliy/Documents/Industry code`

## Что должно быть в mobile

- Отдельный фильтр/tab `Communities` внутри Search.
- Отдельный community detail screen.
- Communities не должны жить в generic search results layout.
- Community feed должен использовать существующие mobile post/feed components, а не новый формат карточек постов.
- Compose для community post должен использовать существующий compose flow в community context.

## Текущий UI truth из web

### Search -> Communities

На communities tab в web сейчас:

- есть тихая верхняя строка:
  - слева `/ Industry`
  - справа `High-signal spaces` / `Пространства по интересам`
- есть заголовок `Communities / Сообщества`
- есть короткий value proposition:
  - EN: `Communities are where it is easier to get attention.`
  - RU: `Сообщества — место, где проще получить внимание.`
- есть полноширинная primary CTA `Create community / Создать сообщество`
- **нет** animated ambient background
- **нет** 3 explainer pills `public / restricted / private`
- create community открывается не inline, а как centered modal/card overlay

### Create community

Create modal должен включать:

- optional banner preview
- upload banner action
- crop flow
- name input
- description input
- visibility selector
- cancel / create actions

### Community detail

На detail screen должны быть:

- отдельный screen с back button
- banner/header
- community name
- visibility badge
- role badge при наличии
- description
- members/posts counters
- CTA row в зависимости от состояния:
  - `Write to community`
  - `Join`
  - `Request access`
  - `Leave`
  - `Cancel request`
- locked/private state, если `private` и viewer не accepted
- owner banner update
- moderation overlay / moderation UI

### Owner / moderator behavior

- owner может:
  - update banner
  - edit community settings
  - delete community
  - менять роли участников
- moderator может:
  - открывать moderation UI
  - видеть requests
  - approve / decline requests
  - видеть members list
- members list в backend/web доступен не только owner, а всем с `can_manage_requests`
- owner получает дополнительные role-change controls

## Labels/copy

Source of truth для labels и pluralization:

- `lib/i18n.ts`

Важно не потерять текущие plural forms:

- `1 member / 2 members`
- `1 участник / 2 участника / 5 участников`
- `1 post / 2 posts`
- `1 пост / 2 поста / 5 постов`

## Backend contract

Используй существующий backend как есть.

### 1. List communities

- `GET /api/communities?scope=discover`
- `GET /api/communities?scope=mine`
- `GET /api/communities?scope=discover&search=<query>`

Query params:

- `scope`: `discover | mine`
- `search`: string, max 120
- `cursor`: optional
- `limit`: optional, default 20, max 40

Response:

```json
{
  "communities": [
    {
      "id": "uuid",
      "name": "string",
      "description": "string",
      "banner_url": "string | null",
      "visibility": "public | restricted | private",
      "owner_user_id": "uuid",
      "owner_username": "string",
      "owner_display_name": "string",
      "members_count": 0,
      "posts_count": 0,
      "created_at": "iso",
      "updated_at": "iso | null",
      "membership_status": "none | pending | accepted",
      "membership_role": "none | owner | moderator | member",
      "can_read": true,
      "can_write": true,
      "can_manage_requests": false,
      "can_manage_roles": false
    }
  ],
  "nextCursor": "string | null"
}
```

Notes:

- `scope=mine` требует auth
- `discover` можно грузить без auth, но в mobile используй существующий auth/api client как в остальном приложении

### 2. Create community

- `POST /api/communities`

Body:

```json
{
  "name": "string (3..48)",
  "description": "string (<=280)",
  "visibility": "public | restricted | private",
  "bannerUrl": "https://... optional"
}
```

Response `201`:

```json
{
  "community": { "...CommunitySummary": true }
}
```

### 3. Community detail

- `GET /api/communities/:id`

Response:

```json
{
  "community": { "...CommunitySummary": true }
}
```

### 4. Update community

- `PUT /api/communities/:id`

Body может содержать один или несколько полей:

```json
{
  "name": "string optional",
  "description": "string optional",
  "visibility": "public | restricted | private optional",
  "bannerUrl": "https://... | null optional"
}
```

Notes:

- Это не только banner update.
- Owner может редактировать settings целиком через этот endpoint.

### 5. Delete community

- `DELETE /api/communities/:id`

Response:

```json
{
  "success": true
}
```

### 6. Join community

- `POST /api/communities/:id/join`

Response:

```json
{ "membership_status": "accepted | pending" }
```

Semantics:

- `public` -> `accepted` immediately
- `restricted` -> `pending`
- `private` -> `pending`

### 7. Leave / cancel request

- `POST /api/communities/:id/leave`

Response:

```json
{ "success": true, "membership_status": "none" }
```

Note:

- owner cannot leave

### 8. Community posts

- `GET /api/communities/:id/posts`

Query params:

- `cursor`
- `limit` default 20, max 40

Response:

```json
{
  "posts": ["...existing Post objects..."],
  "nextCursor": "string | null"
}
```

Notes:

- если `community.can_read === false`, backend вернёт `403`

### 9. Community requests

- `GET /api/communities/:id/requests`
- `POST /api/communities/:id/requests`

POST body:

```json
{
  "userId": "uuid",
  "action": "approve | decline"
}
```

### 10. Community members

- `GET /api/communities/:id/members`
- `POST /api/communities/:id/members`

POST body:

```json
{
  "userId": "uuid",
  "role": "member | moderator"
}
```

Important:

- `GET /members` в реальном backend доступен всем с `can_manage_requests`
- смена ролей доступна только owner через `can_manage_roles`

### 11. Banner upload

- `POST /api/upload`

Multipart form-data:

- `file`
- `scope=banners`

Allowed image types:

- `jpeg`
- `png`
- `gif`
- `webp`

Max image size:

- `5 MB`

Response:

```json
{
  "url": "https://...",
  "mediaType": "image"
}
```

### 12. Create community post

- `POST /api/posts`

Community case body:

```json
{
  "content": "string",
  "tags": ["..."],
  "media": [
    { "url": "https://...", "type": "image | video" }
  ],
  "communityId": "uuid",
  "pollOptions": ["...", "..."]
}
```

Important restrictions:

- community post нельзя делать как quote repost
- community post нельзя создавать без `content`/`media`/`poll`
- постить в community можно только если `can_write === true`

## Права доступа

- `public`
  - читать могут все
  - join -> `accepted`
  - писать могут accepted members и owner
- `restricted`
  - читать могут все
  - join -> `pending`
  - писать можно только после approve
- `private`
  - читать и писать могут только accepted members и owner
- `can_manage_requests`
  - owner и moderator
- `can_manage_roles`
  - только owner

## Как грузить данные

- communities tab:
  - если query пустой -> грузить `mine` и `discover`
  - если query непустой -> грузить только discover search
- detail:
  - сначала `GET /api/communities/:id`
  - posts грузить только если `can_read === true`
- requests/members:
  - грузить только когда открыт moderation UI и у viewer есть права
- не делать polling
- использовать существующий mobile caching/data layer
- communities/posts pagination делать cursor-based
- optimistic update делать аккуратно и только там, где это уже соответствует паттернам приложения

## Что переиспользовать

- текущий auth/api client приложения
- React Query hooks/data layer
- текущие post card / post stream primitives
- текущий compose flow
- текущий upload flow
- текущие modal/sheet primitives, если позволяют добиться visual parity
- текущие theme tokens и reusable UI patterns проекта

## Что не делать

- не менять backend контракты
- не добавлять новый communities backend
- не делать прямой Supabase client в mobile для communities
- не переносить communities обратно в generic SearchScreen logic
- не делать inline create form в списке
- не делать лишние refactor’ы unrelated mobile screens
- не вводить realtime/polling решения
- не делать `fetch` внутри экранов

## Как сдавать работу

После изменений обязательно проверь:

- typecheck
- lint/test, если есть
- navigation
- communities list
- create modal
- banner upload/crop
- join/request/leave
- detail screen
- moderation
- owner settings edit
- owner delete community
- write to community -> create post -> return to detail

В конце дай короткий отчёт:

- что уже было реализовано раньше
- что ты доделал
- что проверил
- какие gaps остались
