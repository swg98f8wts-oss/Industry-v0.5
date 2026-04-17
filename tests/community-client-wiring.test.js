const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const shellPath = path.join(__dirname, "..", "components", "app", "industry-shell.tsx")
const shellSource = fs.readFileSync(shellPath, "utf8")

test("industry shell wires communities search content into SearchScreen", () => {
  assert.match(
    shellSource,
    /<SearchScreen[\s\S]*communitiesContent=\{/,
    "SearchScreen should receive communitiesContent for the communities panel",
  )
})

test("industry shell passes community compose context into ComposeScreen", () => {
  assert.match(
    shellSource,
    /<ComposeScreen[\s\S]*community=\{communityComposeTarget\}/,
    "ComposeScreen should receive communityComposeTarget so community posting stays contextual",
  )
})

test("industry shell renders a dedicated community detail branch outside SearchScreen", () => {
  assert.match(
    shellSource,
    /page === "search" && isCommunityDetailActive/,
    "Community detail should render through a dedicated search branch instead of the generic SearchScreen",
  )
})
