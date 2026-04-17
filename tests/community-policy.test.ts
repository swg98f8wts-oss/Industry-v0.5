import test from "node:test"
import assert from "node:assert/strict"

import {
  canReadCommunity,
  canWriteCommunityPost,
  canModerateCommunityRequests,
  canManageCommunityRoles,
  resolveJoinStatusForVisibility,
} from "../lib/server/communities/policy"

test("public communities are readable without membership", () => {
  assert.equal(
    canReadCommunity({
      visibility: "public",
      membershipStatus: "none",
      isOwner: false,
    }),
    true,
  )
})

test("restricted communities are readable without membership", () => {
  assert.equal(
    canReadCommunity({
      visibility: "restricted",
      membershipStatus: "none",
      isOwner: false,
    }),
    true,
  )
})

test("private communities require accepted membership to read", () => {
  assert.equal(
    canReadCommunity({
      visibility: "private",
      membershipStatus: "none",
      isOwner: false,
    }),
    false,
  )

  assert.equal(
    canReadCommunity({
      visibility: "private",
      membershipStatus: "pending",
      isOwner: false,
    }),
    false,
  )

  assert.equal(
    canReadCommunity({
      visibility: "private",
      membershipStatus: "accepted",
      isOwner: false,
    }),
    true,
  )
})

test("owners always keep read and moderation access", () => {
  assert.equal(
    canReadCommunity({
      visibility: "private",
      membershipStatus: "none",
      isOwner: true,
    }),
    true,
  )

  assert.equal(canModerateCommunityRequests({ role: "owner", isOwner: true }), true)
  assert.equal(canModerateCommunityRequests({ role: "member", isOwner: false }), false)
  assert.equal(canManageCommunityRoles({ role: "owner", isOwner: true }), true)
})

test("moderators can review requests without gaining owner-only role management", () => {
  assert.equal(canModerateCommunityRequests({ role: "moderator", isOwner: false }), true)
  assert.equal(canManageCommunityRoles({ role: "moderator", isOwner: false }), false)
  assert.equal(canManageCommunityRoles({ role: "member", isOwner: false }), false)
})

test("only accepted members can write community posts", () => {
  assert.equal(
    canWriteCommunityPost({
      membershipStatus: "none",
      isOwner: false,
    }),
    false,
  )

  assert.equal(
    canWriteCommunityPost({
      membershipStatus: "pending",
      isOwner: false,
    }),
    false,
  )

  assert.equal(
    canWriteCommunityPost({
      membershipStatus: "accepted",
      isOwner: false,
    }),
    true,
  )

  assert.equal(
    canWriteCommunityPost({
      membershipStatus: "none",
      isOwner: true,
    }),
    true,
  )
})

test("join behavior matches visibility", () => {
  assert.equal(resolveJoinStatusForVisibility("public"), "accepted")
  assert.equal(resolveJoinStatusForVisibility("restricted"), "pending")
  assert.equal(resolveJoinStatusForVisibility("private"), "pending")
})
