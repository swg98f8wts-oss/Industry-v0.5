/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const shellPath = path.join(__dirname, "..", "components", "app", "industry-shell.tsx")
const searchScreenPath = path.join(__dirname, "..", "components", "app", "screens", "search-screen.tsx")
const shellSource = fs.readFileSync(shellPath, "utf8")
const searchScreenSource = fs.readFileSync(searchScreenPath, "utf8")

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

test("industry shell wires community members moderation data into CommunityDetailScreen", () => {
  assert.match(
    shellSource,
    /const activeCommunityMembersKey[\s\S]*\/members`/,
    "Community detail should fetch members data for moderation flows",
  )

  assert.match(
    shellSource,
    /<CommunityDetailScreen[\s\S]*members=\{activeCommunityMembers\}[\s\S]*onChangeMemberRole=\{\(userId, role\) => \{/,
    "CommunityDetailScreen should receive members data and a role-management handler",
  )
})

test("industry shell wires community banner updates into CommunityDetailScreen", () => {
  assert.match(
    shellSource,
    /<CommunityDetailScreen[\s\S]*onUpdateBanner=\{\(bannerUrl\) => \{/,
    "CommunityDetailScreen should receive a banner update handler so owners can manage the community header",
  )
})

test("communities detail route exists so direct navigation does not 404", () => {
  const communityRoutePath = path.join(
    __dirname,
    "..",
    "app",
    "(app)",
    "communities",
    "[id]",
    "page.tsx",
  )

  assert.equal(
    fs.existsSync(communityRoutePath),
    true,
    "Communities detail route should exist so /communities/:id resolves into IndustryShell",
  )
})

test("search filters stay in one horizontal scroll row", () => {
  assert.match(
    searchScreenSource,
    /overflowX:\s*"auto"/,
    "Search filters should scroll horizontally when there are too many to fit",
  )

  assert.match(
    searchScreenSource,
    /flexWrap:\s*"nowrap"/,
    "Search filters should remain in one line instead of wrapping onto a second row",
  )
})
