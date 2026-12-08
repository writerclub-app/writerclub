import { getToken } from './api.service'

const GQL_URL = `${import.meta.env.VITE_API_URL as string}/graphql`

// ─── Helper ──────────────────────────────────────────────────────────────────

async function gql<T>(
  query: string,
  variables?: Record<string, unknown>,
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(GQL_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  })

  const json = await res.json() as { data?: T; errors?: { message: string }[] }

  if (json.errors?.length) throw new Error(json.errors[0].message)
  if (!json.data) throw new Error('No data returned from GraphQL')

  return json.data
}

// ─── Tipos ───────────────────────────────────────────────────────────────────

export interface GQLWriting {
  id: string
  title: string
  slug: string
  excerpt: string | null
  categoryName: string | null
  publishedAt: string
  likesCount: number
  likedByMe: boolean
}

export interface GQLProfile {
  username: string
  displayName: string | null
  bio: string | null
  avatarUrl: string | null
  followerCount: number
  followingCount: number
  isFollowing: boolean
  isOwnProfile: boolean
  writings: {
    items: GQLWriting[]
    page: number
    hasMore: boolean
  }
}

// ─── Queries ─────────────────────────────────────────────────────────────────

const PROFILE_QUERY = /* GraphQL */ `
  query PublicProfile($username: String!, $page: Int) {
    profile(username: $username) {
      username
      displayName
      bio
      avatarUrl
      followerCount
      followingCount
      isFollowing
      isOwnProfile
      writings(page: $page) {
        items {
          id
          title
          slug
          excerpt
          categoryName
          publishedAt
          likesCount
          likedByMe
        }
        page
        hasMore
      }
    }
  }
`

export async function fetchProfileGQL(
  username: string,
  page = 1,
  authId?: string | null,
): Promise<GQLProfile> {
  let token: string | null = null
  if (authId) {
    try {
      token = await getToken(authId)
    } catch { /* sem token — continua sem auth */ }
  }

  const data = await gql<{ profile: GQLProfile | null }>(
    PROFILE_QUERY,
    { username, page },
    token,
  )
  if (!data.profile) throw new Error('Profile not found')
  return data.profile
}

// ─── Mutations ───────────────────────────────────────────────────────────────

const FOLLOW_MUTATION = /* GraphQL */ `
  mutation Follow($username: String!) {
    follow(username: $username) { following }
  }
`

const UNFOLLOW_MUTATION = /* GraphQL */ `
  mutation Unfollow($username: String!) {
    unfollow(username: $username) { following }
  }
`

export async function followUserGQL(username: string, authId: string): Promise<void> {
  const token = await getToken(authId)
  await gql<{ follow: { following: boolean } }>(FOLLOW_MUTATION, { username }, token)
}

export async function unfollowUserGQL(username: string, authId: string): Promise<void> {
  const token = await getToken(authId)
  await gql<{ unfollow: { following: boolean } }>(UNFOLLOW_MUTATION, { username }, token)
}

// ─── AI Review ───────────────────────────────────────────────────────────────

export interface GQLWritingReview {
  feedback: string
  suggestions: string[]
}

const REVIEW_WRITING_QUERY = /* GraphQL */ `
  query ReviewWriting($writingId: ID!) {
    reviewWriting(writingId: $writingId) {
      feedback
      suggestions
    }
  }
`

export async function reviewWritingGQL(
  writingId: string,
  authId: string,
): Promise<GQLWritingReview> {
  const token = await getToken(authId)
  const data = await gql<{ reviewWriting: GQLWritingReview }>(
    REVIEW_WRITING_QUERY,
    { writingId },
    token,
  )
  return data.reviewWriting
}
