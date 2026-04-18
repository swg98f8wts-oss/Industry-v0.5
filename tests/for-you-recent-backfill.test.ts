import test from "node:test"
import assert from "node:assert/strict"

import { selectRecentBackfillCandidates } from "../lib/feed/recent-backfill"

test("selectRecentBackfillCandidates fills missing slots with older unique posts in order", () => {
  const pool = [
    { id: "post-1" },
    { id: "post-2" },
    { id: "post-3" },
    { id: "post-4" },
    { id: "post-5" },
    { id: "post-6" },
  ]

  const backfill = selectRecentBackfillCandidates(
    pool,
    new Set(["post-1", "post-2", "post-4"]),
    5,
  )

  assert.deepEqual(
    backfill.map((candidate) => candidate.id),
    ["post-3", "post-5"],
  )
})

test("selectRecentBackfillCandidates returns nothing when the target is already satisfied", () => {
  const pool = [
    { id: "post-1" },
    { id: "post-2" },
    { id: "post-3" },
  ]

  const backfill = selectRecentBackfillCandidates(
    pool,
    new Set(["post-1", "post-2", "post-3"]),
    3,
  )

  assert.deepEqual(backfill, [])
})
