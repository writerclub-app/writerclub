import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import CharacterCount from '@tiptap/extension-character-count'
import { Button } from '@awakr/awake-ui/button'
import { Badge } from '@awakr/awake-ui/badge'
import { Dialog } from '@awakr/awake-ui/dialog'
import { Card } from '@awakr/awake-ui/card'
import { Loading } from '@awakr/awake-ui/loading'
import { EditorToolbar } from '@/components/editor/EditorToolbar'
import { FolderPicker } from '@/components/editor/FolderPicker'
import { AIActionBar } from '@/components/ai/AIActionBar'
import { useWritingEditor } from '@/hooks/useWritingEditor'
import { SaveConfirmModal } from '@/components/editor/SaveConfirmModal'
import { useAI } from '@/hooks/useAI'
import { getWriting } from '@/services/writing.service'
import { seedDefaultCategories } from '@/services/category.service'
import { loadToken } from '@/services/auth.service'
import { useUsername } from '@/contexts/UsernameContext'
import type { Writing } from '@/types/writing'
import { ArrowLeftIcon } from '@/components/ui/icons'
import type { Category } from '@/types/category'
import { reviewWritingGQL, type GQLWritingReview } from '@/services/graphql.service'
import './EditorPage.css'

function countWords(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length
}

export function EditorPage() {
  const { id } = useParams<{ id?: string }>()
  const { t } = useTranslation()
  const tokenRef = useRef(loadToken())
  const { hasUsername, openModal } = useUsername()

  const [writing, setWriting] = useState<Writing | undefined>()
  const [categories, setCategories] = useState<Category[]>([])
  const [loaded, setLoaded] = useState(!id)
  const [words, setWords] = useState(0)
  const [chars, setChars] = useState(0)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const [titleValue, setTitleValueLocal] = useState('')
  const [hasSelection, setHasSelection] = useState(false)

  // ── AI Review state ───────────────────────────────────────────────────
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewResult, setReviewResult] = useState<GQLWritingReview | null>(null)
  const [reviewError, setReviewError] = useState<string | null>(null)

  useEffect(() => {
    const token = tokenRef.current
    if (!token) return
    void seedDefaultCategories(token.authId).then(setCategories).catch(() => {
      console.warn('[editor] failed to load categories from Dexie')
    })
    if (id) {
      void getWriting(id).then((w) => { setWriting(w); setLoaded(true) })
    }
  }, [id])

  const {
    title, setTitle,
    categoryName, selectCategory,
    folderId, selectFolder,
    isPublic, saveStatus,
    showPublishModal, setShowPublishModal,
    showSaveModal, pendingTags, pendingPublic,
    confirmSave, cancelSave,
    editorRef,
    publish, unpublish, goBack, triggerSave,
  } = useWritingEditor({ writing })

  // Keep local titleValue in sync for AI suggest-title
  useEffect(() => { setTitleValueLocal(title) }, [title])

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: t('editor.placeholder') }),
      CharacterCount,
    ],
    content: writing?.content ? (JSON.parse(writing.content) as object) : undefined,
    onCreate({ editor: e }) {
      setWords(countWords(e.getText()))
      setChars(e.getText().replace(/\n/g, '').length)
    },
    onUpdate({ editor: e }) {
      setWords(countWords(e.getText()))
      setChars(e.getText().replace(/\n/g, '').length)
    },
    onSelectionUpdate({ editor: e }) {
      const { from, to } = e.state.selection
      setHasSelection(from !== to)
    },
    editorProps: {
      attributes: { class: 'editor-content' },
    },
  }, [loaded])

  useEffect(() => {
    if (editor) { editorRef.current = editor }
  }, [editor, editorRef])

  useEffect(() => {
    if (!editor || !writing?.content) return
    try {
      editor.commands.setContent(JSON.parse(writing.content) as object)
    } catch { /* invalid JSON — ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, writing?.id])

  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  // ── AI ────────────────────────────────────────────────────────────────
  const { state: aiState, run: runAI, accept: acceptAI, pickOption, dismiss: dismissAI, selectLang } = useAI(editor ?? null)

  // When suggest-title or suggest-slug resolves, apply to respective field
  useEffect(() => {
    if (aiState.status !== 'suggestion') return
    if (aiState.command === 'suggest-title') {
      setTitle(aiState.text.trim())
      dismissAI()
    }
    if (aiState.command === 'suggest-slug') {
      // slug lives in useWritingEditor — can't set directly; show in action bar
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiState])

  // ── Review handler ────────────────────────────────────────────────────
  async function handleReview() {
    const token = tokenRef.current
    if (!token || !writing?.id) return
    setReviewResult(null)
    setReviewError(null)
    setReviewLoading(true)
    setShowReviewModal(true)
    try {
      const result = await reviewWritingGQL(writing.id, token.authId)
      setReviewResult(result)
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Erro ao revisar texto')
    } finally {
      setReviewLoading(false)
    }
  }

  const today = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })
  const canSave = title.trim() !== '' && words > 0
  const canReview = !!writing?.id && words > 0

  return (
    <div className="editor-page">
      {/* Topbar */}
            <header className="editor-topbar">
        <div className="editor-topbar__left">
          <Button variant="ghost" size="sm" className="editor-btn-back" onClick={goBack} aria-label={t('editor.back')}>
            <ArrowLeftIcon />
          </Button>
        </div>

        <div className="editor-topbar__right">
          {(isPublic || saveStatus === 'saved') && (
            <Badge
              variant={isPublic ? 'info' : 'default'}
              className="editor-status-chip"
            >
              {isPublic ? t('editor.status_published') : t('editor.status_draft')}
            </Badge>
          )}

          {isPublic && (
            <Button variant="outline" size="sm" className="editor-btn-unpublish" onClick={() => void unpublish()}>
              {t('editor.unpublish')}
            </Button>
          )}

          {canReview && (
            <Button
              variant="ghost"
              size="sm"
              className="editor-btn-review"
              onClick={() => void handleReview()}
              disabled={reviewLoading}
            >
              {t('editor.review_ai', 'Revisar com IA')}
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            className={`editor-btn-save${saveStatus === 'saved' ? ' editor-btn-save--saved' : ''}`}
            onClick={() => void triggerSave(false)}
            disabled={saveStatus === 'saving' || !canSave}
          >
            {saveStatus === 'saving'
              ? <Loading size="sm" label={t('editor.saving')} />
              : saveStatus === 'saved'
                ? `✓ ${t('editor.saved')}`
                : t('editor.save_draft')}
          </Button>

          {!isPublic && (
            <Button variant="primary" size="sm" className="editor-btn-publish" disabled={!canSave} onClick={() => { if (!hasUsername) { openModal(); return } setShowPublishModal(true) }}>
              {t('editor.publish')}
            </Button>
          )}
        </div>
      </header>

      {/* Writing type row — scrollable, below topbar */}
      {categories.length > 0 && (
        <div className="editor-types-row" role="group">
          {categories.map((cat) => (
            <Button
              key={cat.id}
              variant={categoryName === cat.name ? 'primary' : 'ghost'}
              size="sm"
              className={`editor-type-btn${categoryName === cat.name ? ' editor-type-btn--active' : ''}`}
              onClick={() => selectCategory(cat.id, cat.name)}
            >
              {t(`categories.${cat.name}`, cat.name)}
            </Button>
          ))}
        </div>
      )}

      {editor && (
        <EditorToolbar
          editor={editor}
        />
      )}

      {/* AI action bar — sits between toolbar and content */}
      <AIActionBar
        state={aiState}
        hasSelection={hasSelection}
        onRun={runAI}
        onAccept={acceptAI}
        onDismiss={dismissAI}
        onPickOption={pickOption}
        onSelectLang={selectLang}
      />

      <div className="editor-wrap">
        <textarea
          ref={titleRef}
          className="editor-title"
          rows={1}
          placeholder={t('editor.title_placeholder')}
          value={titleValue}
          onChange={(e) => { setTitleValueLocal(e.target.value); setTitle(e.target.value) }}
          maxLength={120}
        />

        <div className="editor-meta">
          <span className="editor-meta__date">{today}</span>
          <span className="editor-meta__dot" />
          <span className="editor-meta__words">
            {words === 0
              ? t('editor.no_words')
              : `${t('editor.word_count', { count: words })} · ${t('editor.char_count', { count: chars })}`}
          </span>
        </div>

        <FolderPicker folderId={folderId} onSelect={selectFolder} />

        <EditorContent editor={editor} className="editor-body" />
      </div>

      {/* AI Review modal */}
      <Dialog.Root open={showReviewModal} onOpenChange={setShowReviewModal}>
        <Dialog.Portal>
          <Dialog.Backdrop className="editor-modal-backdrop" />
          <Dialog.Popup className="editor-modal editor-modal--review">
            <div className="editor-modal__drag" />
            <div className="editor-modal__emoji">✨</div>
            <Dialog.Title className="editor-modal__title">
              {t('editor.review_modal_title', 'Revisão com IA')}
            </Dialog.Title>

            {reviewLoading && (
              <div className="editor-review__loading">
                <Loading size="md" label={t('editor.review_loading', 'Analisando seu texto…')} />
              </div>
            )}

            {reviewError && (
              <p className="editor-review__error">{reviewError}</p>
            )}

            {reviewResult && (
              <div className="editor-review__result">
                <p className="editor-review__feedback">{reviewResult.feedback}</p>
                {reviewResult.suggestions.length > 0 && (
                  <ul className="editor-review__suggestions">
                    {reviewResult.suggestions.map((s, i) => (
                      <li key={i} className="editor-review__suggestion">{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="editor-modal__actions">
              <Dialog.Close
                render={
                  <Button variant="ghost" className="editor-modal__btn-cancel" />
                }
              >
                {t('common.close', 'Fechar')}
              </Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Publish modal */}
      <Dialog.Root open={showPublishModal} onOpenChange={setShowPublishModal}>
        <Dialog.Portal>
          <Dialog.Backdrop className="editor-modal-backdrop" />
          <Dialog.Popup className="editor-modal">
            <div className="editor-modal__drag" />
            <div className="editor-modal__emoji">🌍</div>
            <Dialog.Title className="editor-modal__title">
              {t('editor.modal_publish_title')}
            </Dialog.Title>
            <p className="editor-modal__sub">{t('editor.modal_publish_sub')}</p>

            <Card.Root className="editor-modal__preview">
              <Card.Content className="editor-modal__preview-content">
                <div className="editor-modal__preview-title">{title || t('editor.untitled')}</div>
                <div className="editor-modal__preview-meta">
                  {t(`categories.${categoryName}`, categoryName)} · {words} {t('editor.words')}
                </div>
              </Card.Content>
            </Card.Root>

            <div className="editor-modal__actions">
              <Dialog.Close
                render={
                  <Button variant="primary" className="editor-modal__btn-confirm" onClick={() => void publish()} />
                }
              >
                {t('editor.modal_publish_confirm')}
              </Dialog.Close>
              <Dialog.Close
                render={
                  <Button variant="ghost" className="editor-modal__btn-cancel" />
                }
              >
                {t('editor.modal_cancel')}
              </Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      {showSaveModal && (
        <SaveConfirmModal
          tags={pendingTags}
          isPublic={pendingPublic}
          onConfirm={(tags) => void confirmSave(tags)}
          onCancel={cancelSave}
        />
      )}
    </div>
  )
}
