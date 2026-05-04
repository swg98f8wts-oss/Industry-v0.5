/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const readSource = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8")

test("profile posts feed includes posts reposted by that profile", () => {
  const source = readSource("app/api/posts/route.ts")

  assert.match(source, /profile_items/)
  assert.match(source, /FROM reposts r/)
  assert.match(source, /r\.user_id = \$\{profileUserId\}/)
})

test("search filters keep their original sizing while Events stays in English", () => {
  const searchScreen = readSource("components/app/screens/search-screen.tsx")
  const eventsTab = readSource("components/events/events-tab.tsx")

  assert.match(searchScreen, /\["events", "Events"\]/)
  assert.match(searchScreen, /padding: isRussian \? "10px 11px" : "10px 12px"/)
  assert.match(searchScreen, /fontSize: "13px"/)
  assert.match(eventsTab, /ru: \{[\s\S]*liveNow: "Live now"/)
  assert.match(eventsTab, /ru: \{[\s\S]*events: "Events"/)
  assert.match(eventsTab, /ru: \{[\s\S]*createEvent: "Создать Event"/)
  assert.match(eventsTab, /ru: \{[\s\S]*createEventModal: "Создать Event"/)
  assert.match(eventsTab, /ru: \{[\s\S]*all: "Все"/)
})

test("event room controls and participant labels are localized in Russian", () => {
  const roomModal = readSource("components/events/event-room-modal.tsx")
  const controls = readSource("components/events/event-controls.tsx")
  const participantList = readSource("components/events/participant-list.tsx")

  assert.match(roomModal, /ru: \{[\s\S]*connected: "Подключено"/)
  assert.match(roomModal, /ru: \{[\s\S]*microphoneMuted: "Микрофон выключен"/)
  assert.match(roomModal, /ru: \{[\s\S]*speakersTitle: "спикеры"/)
  assert.match(roomModal, /ru: \{[\s\S]*listenersTitle: "слушатели"/)
  assert.match(roomModal, /ru: \{[\s\S]*empty: "Пусто"/)
  assert.match(roomModal, /ru: \{[\s\S]*unmute: "Включить микрофон"/)
  assert.match(roomModal, /ru: \{[\s\S]*report: "Пожаловаться"/)
  assert.match(roomModal, /ru: \{[\s\S]*leaveQuietly: "Выйти тихо"/)
  assert.match(roomModal, /ru: \{[\s\S]*endEvent: "Завершить Event"/)
  assert.match(controls, /labels\.unmute/)
  assert.match(participantList, /labels\.title/)
  assert.match(participantList, /labels\.empty/)
})
