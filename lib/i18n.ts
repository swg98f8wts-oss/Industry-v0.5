import i18n from 'i18next'

export type Locale = 'en' | 'ru'
type TranslationMap = Record<string, string>

const translationsEn: TranslationMap = {
  welcomeBack: 'Welcome back',
  createAccount: 'Create your account',
  displayName: 'Display name',
  username: 'Username',
  email: 'Email',
  password: 'Password',
  signIn: 'Sign In',
  signUp: 'Sign up',
  signInAlt: 'Sign in',
  createAccountButton: 'Create Account',
  dontHaveAccount: "Don't have an account? ",
  alreadyHaveAccount: 'Already have an account? ',
  networkError: 'Network error',
  somethingWrong: 'Something went wrong',
  continueWithGoogle: 'Continue with Google',
  continueWithApple: 'Continue with Apple',
  continueWithVk: 'Continue with VK',
  orDivider: 'or',
  socialNotConfigured: 'Social login is not configured yet',
  post: 'Post',
  replies: 'replies',
  reposts: 'reposts',
  noRepliesYet: 'No replies yet',
  replyPlaceholder: 'Reply...',
  reply: 'Reply',
  quotePost: 'Quote Post',
  addComment: 'Add a comment...',
  profile: 'Profile',
  follow: 'Follow',
  following: 'Following',
  followers: 'Followers',
  posts: 'Posts',
  joined: 'Joined',
  noPostsYet: 'No posts yet',
  editProfile: 'Edit profile',
  save: 'Save',
  bio: 'Bio',
  location: 'Location',
  loading: 'Loading...',
  home: 'Home',
  forYou: 'For You',
  followingTab: 'Following',
  noPostsFeed: 'No posts yet. Create the first one!',
  search: 'Search',
  searchPlaceholder: 'Search posts, people...',
  trending: 'Trending',
  noResultsFor: 'No results for "{query}"',
  newPost: 'New Post',
  whatHappening: 'What is happening?!',
  likes: 'Likes',
  noLikesYet: "You haven't liked anything yet.",
  saved: 'Saved',
  noPostsProfile: 'No posts yet -- go post something!',
  nothingSaved: 'Nothing saved yet.',
  settings: 'Settings',
  appearance: 'Appearance',
  theme: 'Theme',
  dark: 'Dark',
  light: 'Light',
  language: 'Language',
  appLanguage: 'App language',
  privacy: 'Privacy',
  privateAccount: 'Private account',
  privateAccountDesc: 'Only approved followers can see your posts.',
  activityStatus: 'Activity status',
  activityStatusDesc: 'Show when you are active.',
  directMessages: 'Direct messages',
  directMessagesDesc: 'Allow messages from people you follow.',
  account: 'Account',
  logout: 'Logout',
  youReposted: 'You reposted',
  undoRepost: 'Undo Repost',
  repost: 'Repost',
  now: 'now',
  minutesShort: 'm',
  hoursShort: 'h',
  daysShort: 'd',
  postsWord: 'posts',
  preview: 'Preview',
}

const translationsRu: TranslationMap = {
  welcomeBack: 'С возвращением',
  createAccount: 'Создайте аккаунт',
  displayName: 'Имя',
  username: 'Имя пользователя',
  email: 'Email',
  password: 'Пароль',
  signIn: 'Войти',
  signUp: 'Зарегистрироваться',
  signInAlt: 'Войти',
  createAccountButton: 'Создать аккаунт',
  dontHaveAccount: 'Нет аккаунта? ',
  alreadyHaveAccount: 'Уже есть аккаунт? ',
  networkError: 'Ошибка сети',
  somethingWrong: 'Что-то пошло не так',
  continueWithGoogle: 'Войти через Google',
  continueWithApple: 'Войти через Apple',
  continueWithVk: 'Войти через VK',
  orDivider: 'или',
  socialNotConfigured: 'Социальный вход еще не настроен',
  post: 'Пост',
  replies: 'ответов',
  reposts: 'репостов',
  noRepliesYet: 'Ответов пока нет',
  replyPlaceholder: 'Ответить...',
  reply: 'Ответить',
  quotePost: 'Цитировать',
  addComment: 'Добавить комментарий...',
  profile: 'Профиль',
  follow: 'Подписаться',
  following: 'Подписки',
  followers: 'Подписчики',
  posts: 'Посты',
  joined: 'С',
  noPostsYet: 'Постов пока нет',
  editProfile: 'Редактировать профиль',
  save: 'Сохранить',
  bio: 'О себе',
  location: 'Локация',
  loading: 'Загрузка...',
  home: 'Главная',
  forYou: 'Для вас',
  followingTab: 'Подписки',
  noPostsFeed: 'Постов пока нет. Создайте первый!',
  search: 'Поиск',
  searchPlaceholder: 'Искать посты и людей...',
  trending: 'В тренде',
  noResultsFor: 'Нет результатов для "{query}"',
  newPost: 'Новый пост',
  whatHappening: 'Что происходит?!',
  likes: 'Лайки',
  noLikesYet: 'Вы еще ничего не лайкнули.',
  saved: 'Сохраненное',
  noPostsProfile: 'Постов пока нет — напишите первый!',
  nothingSaved: 'Пока ничего не сохранено.',
  settings: 'Настройки',
  appearance: 'Оформление',
  theme: 'Тема',
  dark: 'Темная',
  light: 'Светлая',
  language: 'Язык',
  appLanguage: 'Язык приложения',
  privacy: 'Конфиденциальность',
  privateAccount: 'Закрытый аккаунт',
  privateAccountDesc: 'Только одобренные подписчики видят ваши посты.',
  activityStatus: 'Статус активности',
  activityStatusDesc: 'Показывать, когда вы активны.',
  directMessages: 'Личные сообщения',
  directMessagesDesc: 'Разрешить сообщения от тех, на кого вы подписаны.',
  account: 'Аккаунт',
  logout: 'Выйти',
  youReposted: 'Вы сделали репост',
  undoRepost: 'Отменить репост',
  repost: 'Репост',
  now: 'сейчас',
  minutesShort: 'м',
  hoursShort: 'ч',
  daysShort: 'д',
  postsWord: 'постов',
  preview: 'Предпросмотр',
}

export type I18nKey = keyof typeof translationsEn
export type Translator = (key: I18nKey, params?: Record<string, string | number>) => string

const resources = {
  en: { translation: translationsEn },
  ru: { translation: translationsRu },
} as const

export function initI18n() {
  if (!i18n.isInitialized) {
    i18n.init({
      resources,
      lng: 'en',
      fallbackLng: 'en',
      interpolation: { escapeValue: false },
    })
  }
  return i18n
}

export function setI18nLanguage(locale: Locale) {
  const instance = initI18n()
  if (instance.language !== locale) {
    instance.changeLanguage(locale)
  }
}

export function getTranslator(locale: Locale): Translator {
  const instance = initI18n()
  if (instance.language !== locale) {
    instance.changeLanguage(locale)
  }
  return (key: I18nKey, params?: Record<string, string | number>) =>
    instance.t(key, { ...params, defaultValue: translationsEn[key] ?? String(key) }) as string
}
