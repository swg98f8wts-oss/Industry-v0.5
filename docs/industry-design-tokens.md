# Industry Design Token Pack

Этот пакет нужен как визуальный source of truth для переноса текущего web-дизайна `/Industry` в Expo React Native или другой UI-слой без догадок по стилю.

## Файлы

- Машиночитаемые токены: [docs/industry-design-tokens.json](/Users/vitaliy/Documents/Industry%20code/docs/industry-design-tokens.json)
- Основные исходники, из которых они собраны:
  - [app/globals.css](/Users/vitaliy/Documents/Industry%20code/app/globals.css)
  - [components/app/industry-shell.tsx](/Users/vitaliy/Documents/Industry%20code/components/app/industry-shell.tsx)
  - [components/app/screens/profile-screen.tsx](/Users/vitaliy/Documents/Industry%20code/components/app/screens/profile-screen.tsx)
  - [components/post-card.tsx](/Users/vitaliy/Documents/Industry%20code/components/post-card.tsx)
  - [components/app/screens/search-screen.tsx](/Users/vitaliy/Documents/Industry%20code/components/app/screens/search-screen.tsx)
  - [components/app/screens/settings-screen.tsx](/Users/vitaliy/Documents/Industry%20code/components/app/screens/settings-screen.tsx)

## Как использовать в другом чате

Дай чату этот файл как контекст и попроси:

```text
Use /Users/vitaliy/Documents/Industry code/docs/industry-design-tokens.json as the visual source of truth.
Match the current web app 1:1 in color system, typography, spacing, radii, profile geometry, buttons, search, auth, and modal surfaces.
Do not redesign. Keep the current /Industry styling.
```

## Ключевая визуальная логика

- База интерфейса почти черная, но не pure black: основной фон `#0a0a0a`, панели `#111114`.
- Акцент почти всегда один: `#1d9bf0`.
- Интерфейс держится на мягких границах, glass-surfaces и pill-геометрии, а не на жестких карточках.
- Для латиницы основной характер дает `Syne`.
- Для русского UI используется `Unbounded`, а для микро-метаданных и username используется `DM Mono`.
- Профиль строится на трех фиксированных геометриях:
  - баннер `132px`
  - аватар `84px`
  - overlap аватара `-42px`

## Что особенно важно не потерять при переносе

- Не подменять семантические токены raw hex-цветами без причины.
- Не использовать дефолтные Material/Expo кнопки и inputs.
- Не упрощать pill-кнопки и segmented tabs до квадратных блоков.
- Не делать профили и модалки “плоскими белыми листами”.
- Не ломать разницу между `uiPanel`, `uiPanelStrong`, `uiSurface`, `uiBorder`.

## Что уже включено в JSON

- dark/light theme tokens
- typography families и scale
- radii и spacing
- motion/easing
- logo/splash/auth geometry
- avatar sizes
- profile layout tokens
- search and post-card tokens
- settings toggle tokens
- modal/edit-profile tokens
- fallback banner gradient palettes

## Практический совет для Expo

Сначала вынеси JSON в `theme.ts`, потом собери primitives:

- `AppHeader`
- `PrimaryButton`
- `GhostButton`
- `Avatar`
- `ProfileBanner`
- `SegmentedTabs`
- `SearchBar`
- `ProfileMetaChip`
- `BottomSheet`

И только потом выравнивай экраны. Так parity получится быстрее и чище, чем если править весь UI по месту.
