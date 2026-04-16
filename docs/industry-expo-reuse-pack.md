# Industry Expo Reuse Pack, industry-expo starter

Этот файл нужен как быстрый мост между текущей web-версией `/Industry` и Expo React Native приложением.



## Что внутри reusable pack

- `INDUSTRY_LOGO_LOCKUPS`
  - логотип для `home`
  - логотип для `auth`
  - splash-анимационный lockup
- `INDUSTRY_BUTTON_VARIANTS`
  - primary/ghost/danger pill buttons
  - icon circle button
  - Google auth button
  - subtle and primary embed buttons
  - search filter chip
- `INDUSTRY_COMPONENT_SPECS`
  - `UserAvatar`
  - `ProfileBanner`
  - `ProfileMetaChip`
  - `NotificationBadge`
  - `SearchBar`
  - `TagPill`
  - `SettingsToggle`
  - `ModalSheet`
  - `InputField`
- `INDUSTRY_ICON_SET`
  - path/polyline/circle/line data для `react-native-svg`
  - иконки уже скопированы из текущего web-кода

## Что ставить в Expo

- `react-native-svg`
- `expo-linear-gradient`
- `react-native-safe-area-context`
- `react-native-reanimated`

Если blur нужен 1:1, можно еще использовать `expo-blur`, но это уже optional.



## чем это лучше, чем просто смотреть на web код

- здесь уже собраны только переиспользуемые pieces
- не нужно заново искать path-данные и размеры по разным файлам
- Codex проще собрать RN primitives, а не парсить всю web-логику экрана
- это ускоряет достижение визуального parity между web и Expo
