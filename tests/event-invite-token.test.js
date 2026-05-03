/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const readSource = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8")

test("private Event invite links use one-time server-issued tokens instead of bare Event ids", () => {
  const modalSource = readSource("components/events/event-room-modal.tsx")
  const eventsTabSource = readSource("components/events/events-tab.tsx")
  const inviteRouteSource = readSource("app/api/events/[id]/invite/route.ts")
  const joinRouteSource = readSource("app/api/events/[id]/join/route.ts")
  const inviteHelpersSource = readSource("lib/events/invites.ts")
  const migrationSource = readSource("supabase/migrations/20260503000026_event_invite_tokens.sql")

  assert.match(
    modalSource,
    /fetch\(`\/api\/events\/\$\{eventId\}\/invite`, \{ method: "POST" \}\)/,
    "Copying an Event invite should ask the server to mint a one-time tokenized link",
  )

  assert.doesNotMatch(
    modalSource,
    /const inviteUrl = `\$\{window\.location\.origin\}\/events\/\$\{eventId\}`/,
    "The client should not copy a bare private Event id as an invitation",
  )

  assert.match(
    eventsTabSource,
    /inviteToken\?: string \| null[\s\S]*\/api\/events\/\$\{inviteEventId\}\/invite\?token=\$\{encodeURIComponent\(inviteToken\)\}/,
    "Opening an invite link should pass the token to the lightweight preview endpoint",
  )

  assert.match(
    eventsTabSource,
    /joinEvent\(invite\.event\.id, \{ inviteToken \}\)/,
    "Accepting the invite should pass the token to the join endpoint",
  )

  assert.match(
    inviteRouteSource,
    /export async function POST[\s\S]*createEventInviteToken[\s\S]*inviteUrl/,
    "The invite endpoint should create tokenized invite URLs for hosts",
  )

  assert.match(
    inviteRouteSource,
    /export async function GET[\s\S]*loadEventInvitePreviewByToken/,
    "The invite preview endpoint should require a valid token",
  )

  assert.match(
    joinRouteSource,
    /consumeEventInviteToken\(db, eventId, session\.userId, inviteToken\)/,
    "Joining through an invite should pass the token to the one-time consume helper",
  )

  assert.match(
    inviteHelpersSource,
    /UPDATE event_invites[\s\S]*accepted_at = NOW\(\)[\s\S]*accepted_at IS NULL[\s\S]*expires_at > NOW\(\)/,
    "Joining through an invite should consume exactly one unused, unexpired token atomically",
  )

  assert.match(
    inviteHelpersSource,
    /EVENT_INVITE_TOKEN_BYTES = 32[\s\S]*crypto\.randomBytes\(EVENT_INVITE_TOKEN_BYTES\)/,
    "Invite helpers should generate high-entropy raw tokens",
  )

  assert.match(
    inviteHelpersSource,
    /crypto\.createHash\('sha256'\)[\s\S]*tokenHash = hashEventInviteToken\(token\)[\s\S]*token_hash/,
    "Invite helpers should persist token hashes instead of raw invite tokens",
  )

  assert.match(
    migrationSource,
    /create table if not exists event_invites[\s\S]*token_hash text not null unique[\s\S]*accepted_at timestamptz/,
    "The database should track one-time invite token hashes and acceptance state",
  )
})
