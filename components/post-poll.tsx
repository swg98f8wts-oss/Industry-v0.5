"use client"

import type { PostPoll } from "@/lib/types"

export default function PostPollCard({
  poll,
  onVote,
  isSubmitting = false,
  labels,
}: {
  poll: PostPoll
  onVote: (optionId: string) => void
  isSubmitting?: boolean
  labels: {
    vote: string
    votes: string
  }
}) {
  const hasVoted = Boolean(poll.user_vote_option_id)

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        marginTop: "10px",
      }}
      onClick={(event) => event.stopPropagation()}
    >
      {poll.options.map((option) => {
        const isSelected = poll.user_vote_option_id === option.id
        return (
          <button
            key={option.id}
            type="button"
            disabled={isSubmitting}
            onClick={() => onVote(option.id)}
            style={{
              position: "relative",
              overflow: "hidden",
              width: "100%",
              borderRadius: "14px",
              border: `1px solid ${isSelected ? "var(--ui-primary)" : "var(--ui-border-stronger)"}`,
              background: "var(--ui-surface-1)",
              color: "var(--ui-text)",
              cursor: isSubmitting ? "default" : "pointer",
              textAlign: "left",
              padding: "0",
              opacity: isSubmitting ? 0.7 : 1,
            }}
          >
            {hasVoted && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  width: `${option.percentage}%`,
                  background: isSelected ? "var(--ui-primary-tint)" : "var(--ui-surface-2)",
                  opacity: 0.9,
                }}
              />
            )}
            <div
              style={{
                position: "relative",
                zIndex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 14px",
              }}
            >
              <span style={{ fontSize: "14px", fontWeight: isSelected ? 700 : 600 }}>
                {option.label}
              </span>
              {hasVoted ? (
                <span style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
                  {option.percentage}%
                </span>
              ) : (
                <span style={{ fontSize: "12px", color: "var(--ui-muted)" }}>
                  {labels.vote}
                </span>
              )}
            </div>
          </button>
        )
      })}
      <span style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
        {poll.total_votes} {labels.votes}
      </span>
    </div>
  )
}
