import test from "node:test"
import assert from "node:assert/strict"

import { mapCommunitySummaryRow } from "../lib/server/communities/service"

test("community summaries expose moderator moderation access without owner-only permissions", () => {
  const summary = mapCommunitySummaryRow({
    id: "community-1",
    name: "Builders",
    description: "Community for builders",
    banner_url: null,
    visibility: "restricted",
    owner_user_id: "owner-1",
    owner_username: "owner",
    owner_display_name: "Owner",
    members_count: 12,
    posts_count: 4,
    created_at: "2026-04-16T12:00:00.000Z",
    updated_at: "2026-04-16T12:30:00.000Z",
    membership_status: "accepted",
    membership_role: "moderator",
  }, "viewer-1")

  assert.equal(summary.membership_role, "moderator")
  assert.equal(summary.can_manage_requests, true)
  assert.equal(summary.can_manage_roles, false)
  assert.equal(summary.can_write, true)
  assert.equal(summary.can_read, true)
})

test("community summaries keep owner role management enabled", () => {
  const summary = mapCommunitySummaryRow({
    id: "community-1",
    name: "Builders",
    description: "Community for builders",
    banner_url: "https://cdn.example.com/community-banner.png",
    visibility: "private",
    owner_user_id: "owner-1",
    owner_username: "owner",
    owner_display_name: "Owner",
    members_count: 12,
    posts_count: 4,
    created_at: "2026-04-16T12:00:00.000Z",
    updated_at: "2026-04-16T12:30:00.000Z",
    membership_status: null,
    membership_role: null,
  }, "owner-1")

  assert.equal(summary.membership_role, "owner")
  assert.equal(summary.can_manage_requests, true)
  assert.equal(summary.can_manage_roles, true)
  assert.equal(summary.can_read, true)
  assert.equal(summary.can_write, true)
  assert.equal(summary.banner_url, "https://cdn.example.com/community-banner.png")
})
