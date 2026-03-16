import NextAuth from "next-auth"
import Google from "next-auth/providers/google"
import Apple from "next-auth/providers/apple"
import VK from "next-auth/providers/vk"
import Credentials from "next-auth/providers/credentials"
import bcrypt from "bcryptjs"
import { withDbRetry } from "@/lib/db"
import { getAuthSecret } from "@/lib/auth-secret"

type OAuthProfile = Record<string, unknown>
type OAuthUser = {
  name?: string | null
  email?: string | null
}

const avatarColors = ['#64d8cb', '#e8a87c', '#7eb8f7', '#b5a7f5', '#f7c59f', '#ff7e7e', '#a8e6cf']

const getEnv = (key: string) => {
  const value = process.env[key]
  return value && value.trim().length > 0 ? value : undefined
}

const credentialsProvider = Credentials({
  name: "credentials",
  credentials: {
    email: { label: "Email", type: "text" },
    password: { label: "Password", type: "password" },
  },
  async authorize(credentials) {
    const email = pickString(credentials?.email)
    const password = pickString(credentials?.password)
    if (!email || !password) return null
    const rows = await withDbRetry((db) => db`
      SELECT id, email, display_name, password_hash FROM users WHERE email = ${email}
    `)
    if (rows.length === 0) return null
    const user = rows[0] as { id: string; email: string; display_name: string; password_hash: string }
    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) return null
    return { id: user.id, email: user.email, name: user.display_name }
  },
})

const providers = [
  credentialsProvider,
  getEnv("GOOGLE_CLIENT_ID") && getEnv("GOOGLE_CLIENT_SECRET")
    ? Google({
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      })
    : null,
  getEnv("APPLE_CLIENT_ID") && getEnv("APPLE_CLIENT_SECRET")
    ? Apple({
        clientId: process.env.APPLE_CLIENT_ID!,
        clientSecret: process.env.APPLE_CLIENT_SECRET!,
      })
    : null,
  getEnv("VK_CLIENT_ID") && getEnv("VK_CLIENT_SECRET")
    ? VK({
        clientId: process.env.VK_CLIENT_ID!,
        clientSecret: process.env.VK_CLIENT_SECRET!,
      })
    : null,
].filter(Boolean) as any[]

const pickString = (value: unknown) => (typeof value === "string" && value.trim().length > 0 ? value : undefined)

const humanizeHandle = (value: string) =>
  value
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")

const buildDisplayName = (profile: OAuthProfile, fallback: string, user?: OAuthUser) => {
  const name = pickString(profile.name)
  if (name) return name
  const userName = pickString(user?.name)
  if (userName) return userName
  const firstName = pickString(profile.given_name) || pickString(profile.first_name)
  const lastName = pickString(profile.family_name) || pickString(profile.last_name)
  const combined = [firstName, lastName].filter(Boolean).join(" ").trim()
  return combined || fallback
}

const buildEmail = (profile: OAuthProfile, user?: OAuthUser) => pickString(profile.email) || pickString(user?.email)

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20)

async function ensureUniqueUsername(base: string) {
  let candidate = base
  let suffix = 0
  while (true) {
    const rows = await withDbRetry((db) => db`SELECT id FROM users WHERE username = ${candidate}`)
    if (rows.length === 0) return candidate
    suffix += 1
    candidate = `${base}${suffix}`
  }
}

function buildInitials(name: string) {
  const parts = name.split(" ").filter(Boolean)
  if (parts.length === 0) return "U"
  return parts.map((w) => w[0]).join("").toUpperCase().slice(0, 2)
}

async function ensureOAuthUser(provider: string, providerAccountId: string, profile: OAuthProfile, user?: OAuthUser) {
  const linked = await withDbRetry((db) => db`
    SELECT user_id FROM oauth_accounts
    WHERE provider = ${provider} AND provider_account_id = ${providerAccountId}
  `)
  if (linked.length > 0) return linked[0].user_id as string

  const email = buildEmail(profile, user)
  let userId: string | null = null

  if (email) {
    const existing = await withDbRetry((db) => db`SELECT id FROM users WHERE email = ${email}`)
    if (existing.length > 0) userId = existing[0].id as string
  }

  if (!userId) {
    const emailHandle = email?.split("@")[0] || ""
    const fallbackName = humanizeHandle(emailHandle) || provider.charAt(0).toUpperCase() + provider.slice(1)
    const baseName = buildDisplayName(profile, fallbackName, user)
    const baseUsername = slugify(baseName) || slugify(emailHandle) || `user${providerAccountId.slice(0, 6)}`
    const username = await ensureUniqueUsername(baseUsername)
    const displayName = baseName || username
    const passwordHash = await bcrypt.hash(`${provider}:${providerAccountId}:${Date.now()}`, 12)
    const avatarInitials = buildInitials(displayName)
    const avatarColor = avatarColors[Math.floor(Math.random() * avatarColors.length)]
    const emailValue = email ?? `${provider}_${providerAccountId}@oauth.local`

    const rows = await withDbRetry((db) => db`
      INSERT INTO users (username, display_name, email, password_hash, avatar_initials, avatar_color)
      VALUES (${username}, ${displayName}, ${emailValue}, ${passwordHash}, ${avatarInitials}, ${avatarColor})
      RETURNING id
    `)
    userId = rows[0].id as string
  }

  await withDbRetry((db) => db`
    INSERT INTO oauth_accounts (user_id, provider, provider_account_id)
    VALUES (${userId}, ${provider}, ${providerAccountId})
    ON CONFLICT (provider, provider_account_id) DO NOTHING
  `)

  return userId
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt" },
  secret: getAuthSecret(),
  callbacks: {
    async jwt({ token, account, profile, user }) {
      if (user?.id) {
        token.uid = user.id as string
      }
      if (account?.provider && account.providerAccountId) {
        const userId = await ensureOAuthUser(
          account.provider,
          account.providerAccountId,
          (profile ?? {}) as OAuthProfile,
          user ? { name: user.name, email: user.email } : undefined,
        )
        token.uid = userId
      }
      return token
    },
    async session({ session, token }) {
      if (session.user && token?.uid) {
        session.user.id = token.uid as string
      }
      return session
    },
  },
  pages: {
    signIn: "/",
  },
})
