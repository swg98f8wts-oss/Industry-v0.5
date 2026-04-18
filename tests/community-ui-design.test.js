/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const panelPath = path.join(__dirname, "..", "components", "app", "screens", "communities-search-panel.tsx")
const detailPath = path.join(__dirname, "..", "components", "app", "screens", "community-detail-screen.tsx")
const shellPath = path.join(__dirname, "..", "components", "app", "industry-shell.tsx")
const primitivesPath = path.join(__dirname, "..", "components", "app", "screens", "community-ui-primitives.tsx")
const panelSource = fs.readFileSync(panelPath, "utf8")
const detailSource = fs.readFileSync(detailPath, "utf8")
const shellSource = fs.readFileSync(shellPath, "utf8")
const primitivesSource = fs.readFileSync(primitivesPath, "utf8")

test("communities panel uses a dedicated value proposition and fixed-width primary CTAs", () => {
  assert.match(
    panelSource,
    /communityValueProposition/,
    "Communities panel should explain why communities matter right at the top",
  )

  assert.match(
    panelSource,
    /communityValueReachHint/,
    "Communities panel should clarify the audience-reach benefit of posting inside a community",
  )

  assert.match(
    panelSource,
    /COMMUNITY_PRIMARY_CTA_WIDTH/,
    "Primary membership CTA width should be centralized so Join and Request access stay visually equal",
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

test("community cards avoid nested buttons so primary and secondary actions stay aligned", () => {
  assert.doesNotMatch(
    panelSource,
    /function CommunityCard[\s\S]*return\s*\(\s*<button/,
    "CommunityCard should not use a button wrapper around other buttons",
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
})

test("community previews keep the visibility badge compact and pinned to the top-right", () => {
  assert.match(
    panelSource,
    /justifyItems:\s*"end"/,
    "Community preview badges should sit in a right-aligned badge column like the approved reference",
  )
})

test("community detail stays feed-first instead of reintroducing a hero card", () => {
  assert.doesNotMatch(
    detailSource,
    /radial-gradient\(circle at 100% 0%, var\(--ui-primary-tint\)/,
    "Community detail should keep a plain summary plus divider instead of a decorative hero card",
  )
})

test("communities intro uses an ambient section instead of a bordered hero card", () => {
  assert.match(
    panelSource,
    /communityAmbientGlow/,
    "Communities intro should use a subtle animated ambient glow behind the copy",
  )

  assert.match(
    panelSource,
    /communityAmbientSweep/,
    "Communities intro should layer in a second animated accent so the background feels alive instead of flat",
  )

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
    /communityValueReachHint[\s\S]*onClick=\{\(\) => setShowCreateForm\(true\)\}/,
    "Create community CTA should sit below the intro description in the normal content flow",
  )

  assert.match(
    panelSource,
    /communityIntroEyebrow/,
    "Communities intro should use a product eyebrow instead of reusing the discover CTA copy",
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
