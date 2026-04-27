/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const panelPath = path.join(__dirname, "..", "components", "app", "screens", "communities-search-panel.tsx")
const detailPath = path.join(__dirname, "..", "components", "app", "screens", "community-detail-screen.tsx")
const shellPath = path.join(__dirname, "..", "components", "app", "industry-shell.tsx")
const primitivesPath = path.join(__dirname, "..", "components", "app", "screens", "community-ui-primitives.tsx")
const i18nPath = path.join(__dirname, "..", "lib", "i18n.ts")
const panelSource = fs.readFileSync(panelPath, "utf8")
const detailSource = fs.readFileSync(detailPath, "utf8")
const shellSource = fs.readFileSync(shellPath, "utf8")
const primitivesSource = fs.readFileSync(primitivesPath, "utf8")
const i18nSource = fs.readFileSync(i18nPath, "utf8")

test("communities panel keeps only the short value proposition in the intro", () => {
  assert.match(
    panelSource,
    /communityValueProposition/,
    "Communities panel should explain why communities matter right at the top",
  )

  assert.doesNotMatch(
    panelSource,
    /communityValueReachHint/,
    "Communities panel should drop the longer audience-reach paragraph from the intro",
  )
})

test("communities typography stays neutral so the approved mock works in English and Russian", () => {
  assert.doesNotMatch(
    panelSource,
    /data-ru-font="display"/,
    "Communities title should avoid a display-only override so it stays closer to the approved mock",
  )

  assert.doesNotMatch(
    panelSource,
    /fontFamily:\s*"var\(--font-mono\)"/,
    "Community card metadata should use the regular product sans instead of a mono accent face",
  )

  assert.doesNotMatch(
    panelSource,
    /communityOwnerBy/,
    "Discover cards should stay minimal and avoid the owner-label metadata row from the rejected variant",
  )
})

test("community cards use a simple tappable row without inline CTA buttons", () => {
  assert.match(
    panelSource,
    /function CommunityCard[\s\S]*return\s*\(\s*<button/,
    "CommunityCard should be a single tappable row now that inline CTA buttons are removed",
  )

  assert.doesNotMatch(
    panelSource,
    /ActionButton/,
    "CommunityCard should not keep the old per-card CTA button helper",
  )

  assert.doesNotMatch(
    panelSource,
    /radial-gradient\(circle at 100% 0%, var\(--ui-primary-tint\)/,
    "Community preview cards should stay neutral and avoid the old blue gradient accent",
  )
})

test("community detail uses the shared back control and calmer typography", () => {
  assert.match(
    detailSource,
    /BackIcon/,
    "Community detail should reuse the shared back icon instead of a raw text arrow",
  )

  assert.doesNotMatch(
    detailSource,
    /\{"<"\}/,
    "Community detail should not render a literal < symbol for the back button",
  )

  assert.doesNotMatch(
    detailSource,
    /data-ru-font="display"/,
    "Community detail title should avoid display-only overrides so Russian typography stays balanced",
  )

  assert.doesNotMatch(
    detailSource,
    /fontFamily:\s*"var\(--font-mono\)"/,
    "Community detail should not lean on mono text for the participant-facing hero and metadata",
  )

  assert.doesNotMatch(
    detailSource,
    /marginTop:\s*"3px"[\s\S]*visibilityLabel\(community\.visibility, t\)/,
    "Community detail sticky header should not repeat the visibility pill as a second text row",
  )
})

test("community previews keep the visibility badge compact and pinned to the top-right", () => {
  assert.match(
    panelSource,
    /display:\s*"inline-flex"[\s\S]*textTransform:\s*"uppercase"/,
    "Community preview badges should sit in a right-aligned badge column like the approved reference",
  )

  assert.match(
    panelSource,
    /function CommunityCard[\s\S]*ProfileBanner[\s\S]*community\.banner_url/,
    "Community cards should derive a compact visual avatar from the existing community banner without needing new schema fields",
  )

  assert.match(
    panelSource,
    /gridTemplateColumns:\s*"88px minmax\(0, 1fr\)"/,
    "Community previews should keep a clean media-left, text-right two-column structure",
  )

  assert.match(
    panelSource,
    /fontSize:\s*"18px"[\s\S]*community\.name[\s\S]*WebkitLineClamp:\s*2/,
    "Community previews should keep the title as the first text row next to the thumbnail",
  )

  assert.match(
    panelSource,
    /WebkitLineClamp:\s*2[\s\S]*community\.description \|\| t\("communityNoDescription"\)/,
    "Community previews should keep description in a constrained second row instead of letting it drift",
  )
})

test("communities list shows joined spaces before the discover подборка", () => {
  assert.match(
    panelSource,
    /return \[\s*\{ key: "mine", title: t\("myCommunities"\), communities: myCommunities \},[\s\S]*key: "discover"/,
    "Communities search panel should render My communities before the discover collection",
  )
})

test("community detail stays feed-first instead of reintroducing a hero card", () => {
  assert.doesNotMatch(
    detailSource,
    /radial-gradient\(circle at 100% 0%, var\(--ui-primary-tint\)/,
    "Community detail should keep a plain summary plus divider instead of a decorative hero card",
  )
})

test("communities intro keeps a clean section without animated ambient background or explainer pills", () => {
  assert.match(
    panelSource,
    /overflow:\s*"hidden"/,
    "Communities intro should clip its ambient background so the mobile page does not drift horizontally",
  )

  assert.doesNotMatch(
    panelSource,
    /!trimmedSearchQuery && \(\s*<div[\s\S]*borderRadius:\s*"24px"[\s\S]*communityValueProposition/,
    "Communities intro should read like a page section with a divider, not a standalone hero card",
  )

  assert.match(
    panelSource,
    /communityValueProposition[\s\S]*onClick=\{\(\) => setShowCreateForm\(true\)\}/,
    "Create community CTA should sit right below the short intro description in the normal content flow",
  )

  assert.match(
    panelSource,
    /communityIntroEyebrow/,
    "Communities intro should use a product eyebrow instead of reusing the discover CTA copy",
  )

  assert.doesNotMatch(
    panelSource,
    /communityAmbientGlow|communityAmbientSweep|communityAmbientMesh/,
    "Communities intro should not keep the animated ambient gradient layers after the cleanup",
  )

  assert.doesNotMatch(
    panelSource,
    /communityAccessPublicPill|communityAccessRestrictedPill|communityAccessPrivatePill|accessPills/,
    "Communities intro should remove the fake filter-like explainer pills",
  )

  assert.match(
    panelSource,
    /onClick=\{\(\) => setShowCreateForm\(true\)\}[\s\S]*width:\s*"100%"/,
    "Create community CTA should span the available width so it reads like the primary action for the feature",
  )
})

test("communities intro keeps the eyebrow quiet and opens a centered create modal with banner upload", () => {
  assert.match(
    panelSource,
    /justifyContent:\s*"space-between"[\s\S]*communityIntroEyebrow/,
    "Communities intro eyebrow should sit quietly in the top-right instead of reading like a pill CTA",
  )

  assert.match(
    panelSource,
    /showCreateForm && !trimmedSearchQuery[\s\S]*position:\s*"fixed"/,
    "Create community flow should open as a centered modal overlay instead of expanding inline in the feed",
  )

  assert.match(
    panelSource,
    /ProfileBanner/,
    "Create community modal should reuse the shared banner presentation for the optional banner preview",
  )

  assert.match(
    panelSource,
    /ImageCropModal/,
    "Create community modal should reuse the shared crop flow for banner uploads",
  )
})

test("community detail reuses the shared banner primitive and owner banner controls", () => {
  assert.match(
    detailSource,
    /ProfileBanner/,
    "Community detail should reuse the shared banner primitive for the header image",
  )

  assert.match(
    detailSource,
    /community\.banner_url/,
    "Community detail should render the stored community banner when present",
  )

  assert.match(
    detailSource,
    /onUpdateBanner/,
    "Community detail should expose an owner-only callback for banner updates",
  )
})

test("community counters define plural forms for English and Russian member labels", () => {
  assert.match(
    i18nSource,
    /communityMembersCount_one:\s*'{{count}} member'/,
    "English member counter should use the singular plural-form key",
  )

  assert.match(
    i18nSource,
    /communityMembersCount_other:\s*'{{count}} members'/,
    "English member counter should use the plural plural-form key",
  )

  assert.match(
    i18nSource,
    /communityMembersCount_one:\s*'{{count}} участник'/,
    "Russian member counter should use the singular form for 1",
  )

  assert.match(
    i18nSource,
    /communityMembersCount_few:\s*'{{count}} участника'/,
    "Russian member counter should use the few form for 2-4",
  )

  assert.match(
    i18nSource,
    /communityMembersCount_many:\s*'{{count}} участников'/,
    "Russian member counter should use the many form for 5+",
  )
})

test("community detail disables horizontal pan on the shared scroll container", () => {
  assert.match(
    shellSource,
    /overflowX:\s*page === "search" && isCommunityDetailActive \? "hidden" : undefined/,
    "Community detail should clamp horizontal overflow at the shared scroll container level",
  )

  assert.match(
    shellSource,
    /touchAction:\s*page === "search" && isCommunityDetailActive \? "pan-y" : undefined/,
    "Community detail should tell touch input to stay vertical on the shared scroll container",
  )
})

test("community APIs stay backward-compatible while remote banner migration is rolling out", () => {
  const routePath = path.join(__dirname, "..", "app", "api", "communities", "route.ts")
  const detailRoutePath = path.join(__dirname, "..", "app", "api", "communities", "[id]", "route.ts")
  const servicePath = path.join(__dirname, "..", "lib", "server", "communities", "service.ts")
  const routeSource = fs.readFileSync(routePath, "utf8")
  const detailRouteSource = fs.readFileSync(detailRoutePath, "utf8")
  const serviceSource = fs.readFileSync(servicePath, "utf8")

  assert.match(
    routeSource,
    /to_jsonb\(c\)->>'banner_url' as banner_url/,
    "Communities listing should tolerate remotes where banner_url has not been migrated yet",
  )

  assert.match(
    routeSource,
    /bannerUrl/,
    "Communities create route should accept an optional banner URL for the create modal flow",
  )

  assert.match(
    detailRouteSource,
    /to_jsonb\(c\)->>'banner_url' as banner_url/,
    "Community detail should tolerate remotes where banner_url has not been migrated yet",
  )

  assert.match(
    serviceSource,
    /to_jsonb\(c\)->>'banner_url' as banner_url/,
    "Community access helpers should tolerate remotes where banner_url has not been migrated yet",
  )
})

test("community labels shrink before overflowing instead of wrapping out of the control", () => {
  assert.match(
    primitivesSource,
    /whiteSpace:\s*allowWrap \? "normal" : "nowrap"/,
    "Adaptive community labels should stay on one line and shrink inside compact controls",
  )
})

test("industry shell fallback community header uses the shared back icon, not a raw symbol", () => {
  assert.doesNotMatch(
    shellSource,
    /\{"<"\}/,
    "Community-related shell headers should not fall back to a literal < symbol",
  )
})

test("community screens stay feed-first and adapt long button labels across locales", () => {
  assert.match(
    detailSource,
    /communityFeedTitle/,
    "Community detail should expose an explicit feed section instead of staying card-first",
  )

  assert.match(
    detailSource,
    /communityFeedComposerHint/,
    "Community detail should explain the posting flow near the community feed entry point",
  )

  assert.match(
    panelSource,
    /AdaptiveCommunityLabel/,
    "Community discovery buttons should use adaptive label rendering so long translations still fit",
  )

  assert.match(
    detailSource,
    /AdaptiveCommunityLabel/,
    "Community detail actions should use adaptive label rendering so long translations still fit",
  )
})

test("community detail keeps the role badges left-aligned and exposes real moderation tools", () => {
  assert.match(
    detailSource,
    /fontSize:\s*"20px"[\s\S]*community\.name[\s\S]*display:\s*"flex"[\s\S]*viewerRoleLabel/,
    "Community detail summary should keep the visibility and role badges in the left content column under the title",
  )

  assert.match(
    detailSource,
    /communityEditCommunity/,
    "Community moderation should expose an owner edit action instead of limiting settings to banner changes",
  )

  assert.match(
    detailSource,
    /communityModerationPosts[\s\S]*communityNoPostsToModerate[\s\S]*deletePostAction/,
    "Community moderation should include a post management section with delete controls for moderators and owners",
  )

  assert.match(
    detailSource,
    /communityModerationPosts[\s\S]*communityDeleteCommunity/,
    "Owner moderation controls should place the delete-community action after the moderation content instead of beside the primary tools",
  )
})

test("community detail keeps write CTA reachable while scrolling the feed", () => {
  assert.match(
    detailSource,
    /COMMUNITY_STICKY_ACTIONS_TOP/,
    "Community detail should define a sticky top offset for the shared action row",
  )

  assert.match(
    detailSource,
    /const showPrimaryActions = canWrite \|\| showMembershipAction[\s\S]*statusHint[\s\S]*\{\(community\.can_read \|\| statusHint\) && \([\s\S]*communityFeedComposerHint[\s\S]*\{showPrimaryActions && \([\s\S]*position:\s*canWrite && community\.can_read \? "sticky" : "static"[\s\S]*top:\s*canWrite && community\.can_read \? COMMUNITY_STICKY_ACTIONS_TOP : undefined[\s\S]*writeToCommunity[\s\S]*communityFeedTitle/,
    "Community detail should render the sticky write action in the long page flow before the feed so it can stay pinned while posts scroll",
  )

  assert.doesNotMatch(
    detailSource,
    /bottom:\s*COMMUNITY_STICKY_WRITE_OFFSET/,
    "Community detail should not render a second duplicate write CTA at the bottom of the feed",
  )

  assert.doesNotMatch(
    detailSource,
    /overflowX:\s*"hidden"[\s\S]*touchAction:\s*"pan-y"/,
    "Community detail should not rely on a local overflow clamp that can break sticky behavior on iPhone Safari",
  )
})

test("community moderation opens as a centered modal instead of expanding inline in the feed", () => {
  assert.match(
    detailSource,
    /showRequests && community\.can_manage_requests[\s\S]*position:\s*"fixed"[\s\S]*alignItems:\s*"center"[\s\S]*justifyContent:\s*"center"/,
    "Community moderation should open as a centered overlay card instead of appearing inline in the feed content",
  )
})

test("community moderation delete is supported by the posts API for privileged community members", () => {
  const postsRoutePath = path.join(__dirname, "..", "app", "api", "posts", "[id]", "route.ts")
  const servicePath = path.join(__dirname, "..", "lib", "server", "communities", "service.ts")
  const detailRoutePath = path.join(__dirname, "..", "app", "api", "communities", "[id]", "route.ts")
  const postsRouteSource = fs.readFileSync(postsRoutePath, "utf8")
  const serviceSource = fs.readFileSync(servicePath, "utf8")
  const detailRouteSource = fs.readFileSync(detailRoutePath, "utf8")

  assert.match(
    postsRouteSource,
    /canModerateCommunityPost/,
    "Post deletion route should explicitly allow community moderation delete decisions",
  )

  assert.match(
    serviceSource,
    /canManagePosts:\s*state\.canManageRequests/,
    "Community access helpers should expose post moderation capability for owners and moderators",
  )

  assert.match(
    detailRouteSource,
    /export async function DELETE/,
    "Community detail API should expose deletion for owner-managed community removal",
  )
})
