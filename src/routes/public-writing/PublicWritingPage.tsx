import { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loading } from '@awakr/awake-ui/loading'
import { Button } from '@awakr/awake-ui/button'
import { Avatar } from '@awakr/awake-ui/avatar'
import { fetchPublicWriting, fetchPublicProfile, fetchLikesInfo, toggleLike, followUser, unfollowUser, type PublicWriting } from '@/services/api.service'
import { loadToken } from '@/services/auth.service'
import { GlobalControls } from '@/components/ui/GlobalControls'
import {
  ArrowLeftIcon,
  CalendarIcon,
  EditIcon,
  HeartIcon,
  ShareIcon,
  BookmarkIcon,
} from '@/components/ui/icons'
import './PublicWritingPage.css'

function extractTextAndWords(content: string): { nodes: React.ReactNode[]; wordCount: number } {
  try {
    const doc = JSON.parse(content) as {
      content?: Array<{ type: string; content?: Array<{ text?: string }> }>
    }
    let totalWords = 0
    const nodes = (doc.content ?? []).map((node, i) => {
      const text = (node.content ?? []).map(n => n.text ?? '').join('')
      totalWords += text.trim() ? text.trim().split(/\s+/).length : 0
      if (node.type === 'heading') return <h2 key={i} className="pw-content__heading">{text}</h2>
      if (node.type === 'paragraph') return <p key={i} className="pw-content__paragraph">{text || ' '}</p>
      return null
    })
    return { nodes, wordCount: totalWords }
  } catch {
    return { nodes: [<p key={0} className="pw-content__paragraph">{content}</p>], wordCount: 0 }
  }
}

function readingMinutes(words: number) {
  return Math.max(1, Math.round(words / 200))
}

function getInitials(name: string | null | undefined): string {
  if (!name) return '?'
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
}

export function PublicWritingPage() {
  const { username, slug } = useParams<{ username: string; slug: string }>()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [writing, setWriting] = useState<PublicWriting | null>(null)
  const [moreWritings, setMoreWritings] = useState<PublicWriting[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [liked, setLiked] = useState(false)
  const [likesCount, setLikesCount] = useState(0)
  const [likeLoading, setLikeLoading] = useState(false)
  const [saved, setSaved] = useState(false)
  const [isFollowingLocal, setIsFollowingLocal] = useState(false)
  const [isOwnProfile, setIsOwnProfile] = useState(false)
  const [followLoading, setFollowLoading] = useState(false)
  const [followError, setFollowError] = useState(false)
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [contentRevealed, setContentRevealed] = useState(false)

  // SEO dinâmico
  useEffect(() => {
    if (!writing) return
    const author = writing.display_name ?? writing.username ?? ''
    const pageTitle = writing.title
      ? `${writing.title} — ${author} | WriterClub`
      : `Escrita de ${author} | WriterClub`
    document.title = pageTitle
    const setMeta = (prop: string, val: string, attr = 'property') => {
      let el = document.querySelector(`meta[${attr}="${prop}"]`) as HTMLMetaElement | null
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, prop); document.head.appendChild(el) }
      el.setAttribute('content', val)
    }
    setMeta('og:title', pageTitle)
    setMeta('og:description', `Leia \u201c${writing.title ?? 'Escrita'}\u201d por ${author} no WriterClub.`)
    setMeta('og:url', window.location.href)
    setMeta('og:type', 'article')
    setMeta('twitter:title', pageTitle)
    setMeta('twitter:description', `Leia \u201c${writing.title ?? 'Escrita'}\u201d por ${author} no WriterClub.`)
    return () => { document.title = 'WriterClub — Escreva sem pressa' }
  }, [writing])

  useEffect(() => {
    if (!slug) return
    fetchPublicWriting(slug)
      .then(w => {
        setWriting(w)
        const authId = loadToken()?.authId
        void fetchLikesInfo(w.id, authId).then(info => {
          setLiked(info.liked)
          setLikesCount(info.count)
        })
        if (w.username) {
          const authId = loadToken()?.authId
          fetchPublicProfile(w.username, 1, authId ?? undefined).then(res => {
            setMoreWritings(res.writings.filter(r => r.slug !== slug).slice(0, 3))
            setIsFollowingLocal(res.profile.isFollowing)
            setIsOwnProfile(res.profile.isOwnProfile)
            setProfileLoaded(true)
          }).catch(() => {})
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
  }, [slug])

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, {
      year: 'numeric', month: 'long', day: 'numeric',
    })

  const formatDateShort = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, {
      day: '2-digit', month: 'short', year: 'numeric',
    })

  if (loading) return (
    <div className="pw-root pw-root--center">
      <div className="pw-topbar"><GlobalControls /></div>
      <Loading size="md" label={t('public.loading')} />
    </div>
  )

  if (notFound || !writing) return (
    <div className="pw-root pw-root--center">
      <div className="pw-topbar"><GlobalControls /></div>
      <div className="pw-not-found">
        <p>{t('public.not_found')}</p>
        <Button variant="outline" onClick={() => void navigate('/explore')}>
          {t('public.back_explore')}
        </Button>
      </div>
    </div>
  )

  const _cw = (writing as { content_warnings?: string[] | string }).content_warnings
  const warnings: string[] = (() => {
    try { return Array.isArray(_cw) ? _cw : (JSON.parse(_cw ?? '[]') as string[]) }
    catch { return [] }
  })()
  const hasWarnings = warnings.length > 0

  if (hasWarnings && !contentRevealed) {
    return (
      <div className="pw-root pw-root--center">
        <div className="pw-topbar"><GlobalControls /></div>
        <div className="pw-gate">
          <p className="pw-gate__title">{t('content_warnings.gate_title')}</p>
          <div className="pw-gate__tags">
            {warnings.map(w => (
              <span key={w} className="pw-gate__tag">{t(`content_warnings.${w}`)}</span>
            ))}
          </div>
          <button className="pw-gate__cta" onClick={() => setContentRevealed(true)}>
            {t('content_warnings.gate_cta')}
          </button>
        </div>
      </div>
    )
  }

  const authorName = writing.display_name ?? writing.username ?? username ?? '?'
  const { nodes: contentNodes, wordCount } = extractTextAndWords(writing.content)
  const mins = readingMinutes(wordCount)


  async function handleFollow() {
    const authId = loadToken()?.authId
    if (!authId || !writing?.username) return
    setFollowLoading(true)
    try {
      if (isFollowingLocal) {
        await unfollowUser(authId, writing.username)
        setIsFollowingLocal(false)
      } else {
        await followUser(authId, writing.username)
        setIsFollowingLocal(true)
      }
    } catch {
      setFollowError(true)
      setTimeout(() => setFollowError(false), 3000)
    } finally {
      setFollowLoading(false)
    }
  }

  function handleLike() {
    if (likeLoading) return
    const authId = loadToken()?.authId
    if (!authId) return
    setLikeLoading(true)
    const wasLiked = liked
    setLiked(!wasLiked)
    setLikesCount(c => c + (wasLiked ? -1 : 1))
    toggleLike(authId, writing!.id, wasLiked)
      .catch(() => {
        setLiked(wasLiked)
        setLikesCount(c => c + (wasLiked ? 1 : -1))
      })
      .finally(() => setLikeLoading(false))
  }

  return (
    <div className="pw-root">
      <header className="pw-topbar">
        <Button
          variant="ghost"
          size="sm"
          className="pw-back-btn"
          onClick={() => void navigate(-1)}
          aria-label={t('common.back')}
        >
          <ArrowLeftIcon />
        </Button>
        <span className="pw-topbar__disclaimer">{t('public.disclaimer')}</span>
        <GlobalControls />
      </header>

      <main className="pw-main">
        <nav className="pw-breadcrumb">
          <Link to="/explore" className="pw-breadcrumb__link">{t('nav.explore')}</Link>
          <span className="pw-breadcrumb__sep" aria-hidden="true">›</span>
          <Link to={`/u/${writing.username ?? username}`} className="pw-breadcrumb__link">
            @{writing.username ?? username}
          </Link>
        </nav>

        <article className="pw-article">
          {writing.category_name && (
            <span className="pw-category">{writing.category_name}</span>
          )}

          <h1 className="pw-title">{writing.title}</h1>

          {/* Author row */}
          <div className="pw-author">
            <Avatar size="sm" fallback={getInitials(authorName)} alt={authorName} />
            <div className="pw-author__info">
              <Link to={`/u/${writing.username ?? username}`} className="pw-author__name">
                {authorName}
              </Link>
              <span className="pw-author__meta">
                @{writing.username ?? username} · {formatDateShort(writing.published_at)}
              </span>
            </div>
            {loadToken()?.authId && profileLoaded && !isOwnProfile && (
              <div className="pw-follow-wrap">
                <Button
                  variant={isFollowingLocal ? 'outline' : 'primary'}
                  size="sm"
                  className="pw-follow-btn"
                  disabled={followLoading}
                  onClick={() => void handleFollow()}
                  aria-label={followLoading ? t('follows.loading') : isFollowingLocal ? t('follows.unfollow') : t('follows.follow')}
                >
                  {followLoading ? '...' : isFollowingLocal ? t('follows.unfollow') : t('follows.follow')}
                </Button>
                {followError && <span className="pw-follow-error">{t('follows.error')}</span>}
              </div>
            )}
          </div>

          <div className="pw-content">
            {contentNodes}
          </div>

          {/* Footer stats */}
          <footer className="pw-footer">
            <span className="pw-footer__item">
              <CalendarIcon />
              {formatDate(writing.published_at)}
            </span>
            {wordCount > 0 && (
              <span className="pw-footer__item">
                <EditIcon />
                {wordCount} {t('public.words')} · ~{mins} {t('public.min')} {t('public.read')}
              </span>
            )}
          </footer>

          {/* Content tags */}
          {warnings.length > 0 && (
            <div className="pw-tags">
              <span className="pw-tags__label">{t('content_warnings.gate_title')}</span>
              {warnings.map(w => (
                <span key={w} className="pw-tags__tag">{t(`content_warnings.${w}`)}</span>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="pw-actions">
            <Button
              variant="ghost"
              size="sm"
              className={`pw-action-btn${liked ? ' pw-action-btn--active' : ''}`}
              onClick={handleLike}
              disabled={likeLoading}
              aria-pressed={liked}
            >
              <HeartIcon filled={liked} />
              {likesCount > 0 ? likesCount : ''} {t('public.like')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="pw-action-btn"
              onClick={() => { void navigator.share?.({ title: writing.title, url: location.href }) }}
            >
              <ShareIcon />
              {t('public.share')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={`pw-action-btn${saved ? ' pw-action-btn--active' : ''}`}
              onClick={() => setSaved(v => !v)}
              aria-pressed={saved}
            >
              <BookmarkIcon filled={saved} />
              {t('public.save')}
            </Button>
          </div>
        </article>

        {/* More from author */}
        {moreWritings.length > 0 && (
          <section className="pw-more">
            <h3 className="pw-more__title">
              {t('public.more_from')} {authorName}
            </h3>
            <ul className="pw-more__list">
              {moreWritings.map(w => (
                <li key={w.id}>
                  <Link to={`/u/${w.username ?? username}/${w.slug}`} className="pw-more__card">
                    {w.category_name && (
                      <span className="pw-more__category">{w.category_name}</span>
                    )}
                    <span className="pw-more__card-title">{w.title}</span>
                    {w.excerpt && <span className="pw-more__excerpt">{w.excerpt}</span>}
                  </Link>
                </li>
              ))}
            </ul>
            <Link to={`/u/${writing.username ?? username}`} className="pw-more__see-all">
              {t('public.see_all_writings')}
            </Link>
          </section>
        )}
      </main>
    </div>
  )
}
