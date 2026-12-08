import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loading } from '@awakr/awake-ui/loading'
import { Avatar } from '@awakr/awake-ui/avatar'
import { Button } from '@awakr/awake-ui/button'
import { GlobalControls } from '@/components/ui/GlobalControls'
import { useAuth } from '@/hooks/useAuth'
import { fetchProfileGQL, followUserGQL, unfollowUserGQL, type GQLProfile, type GQLWriting } from '@/services/graphql.service'
import './PublicProfilePage.css'

export function PublicProfilePage() {
  const { username } = useParams<{ username: string }>()
  const { t } = useTranslation()
  const { token } = useAuth()
  const [profile, setProfile] = useState<GQLProfile | null>(null)
  const [writings, setWritings] = useState<GQLWriting[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [page, setPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [followLoading, setFollowLoading] = useState(false)
  const [isFollowingLocal, setIsFollowingLocal] = useState(false)
  const [followError, setFollowError] = useState(false)

  // SEO dinâmico
  useEffect(() => {
    if (!profile) return
    const name = profile.displayName ?? profile.username ?? ''
    const pageTitle = `${name} (@${profile.username}) | WriterClub`
    document.title = pageTitle
    const setMeta = (prop: string, val: string, attr = 'property') => {
      let el = document.querySelector(`meta[${attr}="${prop}"]`) as HTMLMetaElement | null
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, prop); document.head.appendChild(el) }
      el.setAttribute('content', val)
    }
    const bio = profile.bio ? `${profile.bio} · ` : ''
    const desc = `${bio}Escritas de ${name} no WriterClub.`
    setMeta('og:title', pageTitle)
    setMeta('og:description', desc)
    setMeta('og:url', window.location.href)
    setMeta('og:type', 'profile')
    setMeta('twitter:title', pageTitle)
    setMeta('twitter:description', desc)
    return () => { document.title = 'WriterClub — Escreva sem pressa' }
  }, [profile])

  useEffect(() => {
    if (!username) return
    fetchProfileGQL(username, 1, token?.authId)
      .then(res => {
        setProfile(res)
        setWritings(res.writings.items)
        setHasMore(res.writings.hasMore)
        setIsFollowingLocal(res.isFollowing)
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
  }, [username, token?.authId])

  const loadMore = () => {
    if (!username) return
    const next = page + 1
    setPage(next)
    setLoadingMore(true)
    fetchProfileGQL(username, next)
      .then(res => {
        setWritings(prev => [...prev, ...res.writings.items])
        setHasMore(res.writings.hasMore)
      })
      .catch(() => { /* silent */ })
      .finally(() => setLoadingMore(false))
  }

  const handleFollow = async () => {
    if (!token?.authId || !username) return
    setFollowLoading(true)
    try {
      if (isFollowingLocal) {
        await unfollowUserGQL(username, token.authId)
        setIsFollowingLocal(false)
        setProfile(prev => prev ? { ...prev, followerCount: prev.followerCount - 1 } : prev)
      } else {
        await followUserGQL(username, token.authId)
        setIsFollowingLocal(true)
        setProfile(prev => prev ? { ...prev, followerCount: prev.followerCount + 1 } : prev)
      }
    } catch (err) {
      console.error('[follow] erro:', err)
      setFollowError(true)
      setTimeout(() => setFollowError(false), 3000)
    } finally {
      setFollowLoading(false)
    }
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

  if (loading) return (
    <div className="pp-root pp-root--center">
      <GlobalControls />
      <Loading size="md" label={t('public.loading')} />
    </div>
  )

  if (notFound || !profile) return (
    <div className="pp-root pp-root--center">
      <GlobalControls />
      <p className="pp-not-found">{t('public.profile_not_found')}</p>
    </div>
  )

  return (
    <div className="pp-root">
      <GlobalControls />

      <main className="pp-main">
        <nav className="pp-breadcrumb">
          <Link to="/explore" className="pp-breadcrumb__link">{t('nav.explore')}</Link>
        </nav>

        <header className="pp-header">
          {profile.avatarUrl && (
            <Avatar src={profile.avatarUrl} alt={profile.displayName ?? profile.username ?? ''} size="lg" />
          )}
          <div className="pp-header__info">
            <div className="pp-header__top">
              <div>
                <h1 className="pp-name">{profile.displayName ?? profile.username}</h1>
                <span className="pp-username">@{profile.username}</span>
              </div>
              {token && !profile.isOwnProfile && (
                <div className="pp-follow-wrap">
                  <Button
                    variant={isFollowingLocal ? 'outline' : 'primary'}
                    size="sm"
                    onClick={handleFollow}
                    disabled={followLoading}
                    aria-label={followLoading ? t('follows.loading') : isFollowingLocal ? t('follows.unfollow') : t('follows.follow')}
                  >
                    {followLoading
                      ? <Loading size="sm" />
                      : isFollowingLocal ? t('follows.unfollow') : t('follows.follow')}
                  </Button>
                  {followError && (
                    <span className="pp-follow-error">{t('follows.error')}</span>
                  )}
                </div>
              )}
            </div>
            <div className="pp-stats">
              <Link to={`/u/${username}/followers`} className="pp-stat">
                <span className="pp-stat__count">{profile.followerCount}</span>
                <span className="pp-stat__label">{t('follows.followers')}</span>
              </Link>
              <Link to={`/u/${username}/following`} className="pp-stat">
                <span className="pp-stat__count">{profile.followingCount}</span>
                <span className="pp-stat__label">{t('follows.following')}</span>
              </Link>
            </div>
            {profile.bio && <p className="pp-bio">{profile.bio}</p>}
          </div>
        </header>

        <section className="pp-writings">
          <h2 className="pp-writings__title">{t('public.writings', { count: writings.length })}</h2>

          {writings.length === 0 ? (
            <p className="pp-empty">{t('public.no_writings')}</p>
          ) : (
            <>
              <ul className="pp-list">
                {writings.map(w => (
                  <li key={w.id} className="pp-card">
                    <Link to={`/u/${username}/${w.slug}`} className="pp-card__link">
                      <div className="pp-card__meta">
                        {w.categoryName && (
                          <span className="pp-card__category">{w.categoryName}</span>
                        )}
                        <span className="pp-card__date">{formatDate(w.publishedAt)}</span>
                      </div>
                      <h3 className="pp-card__title">{w.title}</h3>
                      {w.excerpt && <p className="pp-card__excerpt">{w.excerpt}</p>}
                    </Link>
                  </li>
                ))}
              </ul>

              {hasMore && (
                <div className="pp-more">
                  <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore
                      ? <Loading size="sm" label={t('explore.loading_more')} />
                      : t('explore.load_more')}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
