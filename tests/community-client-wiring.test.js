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

test("industry shell wires community settings updates into CommunityDetailScreen", () => {
  assert.match(
    shellSource,
    /<CommunityDetailScreen[\s\S]*onUpdateCommunity=\{\(input\) => \{/,
    "CommunityDetailScreen should receive a settings update handler so owners can edit the community beyond the banner",
  )
})

test("industry shell wires community deletion into CommunityDetailScreen", () => {
  assert.match(
    shellSource,
    /const handleDeleteCommunity = useCallback\(/,
    "Industry shell should define a dedicated community deletion handler",
  )

  assert.match(
    shellSource,
    /<CommunityDetailScreen[\s\S]*onDeleteCommunity=\{\(\) => \{/,
    "CommunityDetailScreen should receive a delete-community action for owner moderation tools",
  )
})

test("community post overlay returns to the community route instead of dropping back to For You", () => {
  assert.match(
    shellSource,
    /const \[commentsReturnPath, setCommentsReturnPath\] = useState<string \| null>\(null\)/,
    "Industry shell should keep a dedicated return path for the full-post overlay",
  )

  assert.match(
    shellSource,
    /const commentsTargetRef = useRef<Post \| null>\(null\)[\s\S]*const commentsReturnPathRef = useRef<string \| null>\(null\)/,
    "Industry shell should keep transient post-overlay values in refs so route sync can read them in the same tick",
  )

  assert.match(
    shellSource,
    /commentsTargetRef\.current = post[\s\S]*if \(historyMode !== "none"\) \{[\s\S]*commentsReturnPathRef\.current = pathname[\s\S]*setCommentsReturnPath\(pathname\)[\s\S]*\}/,
    "Opening a full post should capture the current pathname synchronously before switching to /post/:id",
  )

  assert.match(
    shellSource,
    /const targetPath = commentsReturnPathRef\.current \|\| commentsReturnPath \|\| getBasePath\(\)[\s\S]*commentsTargetRef\.current = null[\s\S]*commentsReturnPathRef\.current = null[\s\S]*replacePath\(targetPath\)/,
    "Closing the full post should restore the captured route so community detail stays open",
  )

  assert.match(
    shellSource,
    /const latestPathnameRef = useRef\(pathname\)[\s\S]*latestPathnameRef\.current = pathname/,
    "Industry shell should keep the latest pathname in a ref so async route sync cannot reopen stale post overlays",
  )

  assert.match(
    shellSource,
    /const postRouteRequestIdRef = useRef\(0\)/,
    "Industry shell should keep a dedicated request id ref so stale /post route sync work can be cancelled immediately",
  )

  assert.match(
    shellSource,
    /postRouteRequestIdRef\.current \+= 1[\s\S]*syncUiStateToPath\(targetPath\)[\s\S]*replacePath\(targetPath\)/,
    "Closing the full post should immediately cancel stale /post work and restore the community UI state before the route settles",
  )

  assert.match(
    shellSource,
    /if \(expectedPathname && latestPathnameRef\.current !== expectedPathname\) \{\s*return\s*\}[\s\S]*if \(expectedRequestId && postRouteRequestIdRef\.current !== expectedRequestId\) \{\s*return\s*\}/,
    "Opening a post by route should abort if either the pathname or the active /post request token is already stale",
  )

  assert.match(
    shellSource,
    /const routeRequestId = \+\+postRouteRequestIdRef\.current[\s\S]*const postId = decodeURIComponent\(segments\[1\]\)[\s\S]*await openPostById\(postId, "none", \{ trackEvent: false \}, pathname, routeRequestId\)/,
    "Post-route sync should tag async /post loading so closing the modal can invalidate the old request",
  )

  assert.match(
    shellSource,
    /if \(commentsReturnPathRef\.current && commentsReturnPathRef\.current !== pathname\) \{[\s\S]*if \(commentsTargetRef\.current\?\.id === postId\) \{[\s\S]*return[\s\S]*\}[\s\S]*await openPostById\(postId, "none", \{ trackEvent: false \}, pathname, routeRequestId\)[\s\S]*return[\s\S]*\}[\s\S]*setPage\("home"\)/,
    "Internal /post routes opened from communities should keep the underlying community state instead of resetting the shell to home first",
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
