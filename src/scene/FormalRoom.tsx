import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { BookOpen, Users, X } from 'lucide-react'
import { ChapterNotes } from '../RoomCollaboration'
import { shareReadingPosition } from '../online/roomCollaboration'
import { chapterLabel } from '../studyContent'
import { validPose } from '../online/roomSession'
import { focusPlantGrowth } from '../focus'
import { useStudyRoomStore } from '../store/useStudyRoomStore'
import publishedWorks from '../../bookstore-source/src/published-works.json'
import { originalPdfHref } from '../../bookstore-source/src/original-pdf'
import { publishedBookmarkKey, readPublishedPage } from '../../bookstore-source/src/published-bookmark'
import { findPublishedWork, guideChapters, validPublishedPosition } from '../publishedReading'
import type { PublishedPosition } from '../publishedReading'

const protocol = 'mountain-window/scene-2'
const store = useStudyRoomStore
const showPublishedShelf = import.meta.env.MODE === 'public'

export type SceneOverlay = { covered: boolean; reading: boolean }

type ReturnFocus = { element: HTMLElement | null; document?: Document }

function isAvailable(element: HTMLElement | null): element is HTMLElement {
  return !!element?.isConnected && !element.closest('[hidden], [inert]')
    && !element.matches(':disabled') && element.getClientRects().length > 0
    && element.ownerDocument.defaultView?.getComputedStyle(element).visibility === 'visible'
}

function focusWithoutScroll(element: HTMLElement | null) {
  if (!isAvailable(element)) return false
  element.focus({ preventScroll: true })
  return element.ownerDocument.activeElement === element
}

function handleDialogKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
  // Keep focus in the parent document until Escape is released. A held key must
  // not close the dialog and then repeat in the scene (where Escape exits reading).
  if (event.key === 'Escape') {
    event.preventDefault()
    return
  }
  if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
  const panel = event.currentTarget
  const stops = Array.from(panel.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], iframe, [tabindex]'))
    .filter((element) => {
      const collapsed = element.closest('details:not([open])')
      return element.tabIndex >= 0 && isAvailable(element)
        && (!collapsed || collapsed.querySelector(':scope > summary')?.contains(element))
    })
  const first = stops[0]
  const last = stops.at(-1)
  const active = panel.ownerDocument.activeElement
  const boundary = event.shiftKey ? first : last
  const wrapTo = event.shiftKey ? last : first
  if (!wrapTo || (active && stops.some((stop) => stop === active) && active !== boundary)) return
  event.preventDefault()
  wrapTo.focus()
}

function handleDialogKeyUp(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.currentTarget.close()
  }
}

export default function FormalRoom({ controls, identity, reader, onSceneOverlay, inviteEntry }: {
  controls: (openPosition?: (position: PublishedPosition) => void) => ReactNode
  identity: ReactNode; reader: ReactNode; onSceneOverlay: (overlay: SceneOverlay) => void
  inviteEntry?: { label: string; detail: string }
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const notes = useRef<HTMLDialogElement>(null)
  const shelf = useRef<HTMLDialogElement>(null)
  const workReader = useRef<HTMLDialogElement>(null)
  const workReturn = useRef<ReturnFocus | null>(null)
  const shelfReturn = useRef<ReturnFocus | null>(null)
  const sceneReading = useRef<string | null>(null)
  const pendingShareRoom = useRef<string | null>(null)
  const [bookmarks, setBookmarks] = useState<Record<string, number>>({})
  const [htmlWork, setHtmlWork] = useState<typeof publishedWorks[number] | null>(null)
  const [htmlDocument, setHtmlDocument] = useState<{ url: string } | { error: true } | null>(null)
  const [guideChapter, setGuideChapter] = useState('')
  const [shareFeedback, setShareFeedback] = useState('')
  const panelReturn = useRef<ReturnFocus | null>(null)
  const [chapter, setChapter] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [sceneOverlay, setSceneOverlay] = useState<SceneOverlay>({ covered: false, reading: false })
  const canShare = store((state) => state.roomStatus === 'connected')
  const currentWork = store((state) => findPublishedWork(state.sceneBook))
  const url = new URL('bookstore/', document.baseURI).href

  function send(type: string, details: Record<string, unknown> = {}) {
    frame.current?.contentWindow?.postMessage({ protocol, type, ...details }, location.origin)
  }

  function sceneReturn(selector: string): ReturnFocus | null {
    const child = frame.current?.contentDocument
    if (!child) return null
    // On narrow screens the iframe collapses its tools menu on click before
    // postMessage reaches us, so the visible return point is the menu button.
    const active = child.activeElement?.closest<HTMLElement>(`${selector}, #roomMenu`) ?? null
    return { element: active ?? child.querySelector<HTMLElement>(selector), document: child }
  }

  function restoreFocus(target: ReturnFocus | null) {
    if (!target || document.querySelector('dialog:modal')) return
    if (target.document && target.document !== frame.current?.contentDocument) return
    if (focusWithoutScroll(target.element)) return
    const child = frame.current?.contentDocument
    const alternatives = child?.body.dataset.mode === 'reading'
      ? ['#btnCloseBook', '#btnToc'] : ['#teaRead', '#roomMenu', '#btnPublishedShelf', '#btnStudyCompanions', '#btnRead']
    for (const selector of alternatives) {
      if (focusWithoutScroll(child?.querySelector<HTMLElement>(selector) ?? null)) return
    }
    focusWithoutScroll(frame.current)
  }

  function refreshBookmarks() {
    const pages: Record<string, number> = {}
    for (const work of publishedWorks) {
      if (work.pages === null) continue
      const page = readPublishedPage(publishedBookmarkKey(work), work.pages)
      if (page !== null) pages[work.id] = page + 1
    }
    setBookmarks(pages)
  }

  function openPanel(target: ReturnFocus | null) {
    const panel = dialog.current
    if (!panel || panel.open || notes.current?.open || panel.ownerDocument.querySelector('dialog:modal')) return
    panelReturn.current = target
    setShareFeedback('')
    if (showPublishedShelf) refreshBookmarks()
    panel.showModal()
    panel.scrollTop = 0
    setPanelOpen(true)
  }

  useEffect(() => {
    function sendPeers() {
      const peers = Object.entries(store.getState().peers).map(([id, peer]) => ({ id, ...peer }))
      send('peers', { peers })
    }
    function sendEnvironment() {
      const { roomId, environment, roomStatus } = store.getState()
      const inRoom = roomId?.includes('~') && roomStatus !== 'connecting'
      send('environment', { value: inRoom ? environment : null })
    }
    function sendPlant(growth: number) {
      send('focus-plant', { growth })
    }
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin
        || event.data?.protocol !== protocol) return
      const { type, pose, id } = event.data
      if (type === 'ready') { sendPeers(); sendEnvironment(); sendPlant(focusPlantGrowth(store.getState().focus)) }
      if (type === 'scene-panel' && typeof event.data.covered === 'boolean') {
        const overlay = { covered: event.data.covered, reading: event.data.reading === true }
        setSceneOverlay(overlay)
        onSceneOverlay(overlay)
      }
      if (type === 'panel') openPanel(sceneReturn('#btnStudyCompanions, #teaCompanions'))
      if (type === 'published-shelf' && showPublishedShelf && shelf.current
        && !document.querySelector('dialog:modal')) {
        shelfReturn.current = sceneReturn('#btnPublishedShelf, #teaShelf')
        refreshBookmarks()
        shelf.current.showModal()
      }
      if (type === 'pose' && validPose(pose)) store.getState().setPose(pose)
      if (type === 'reading' && (id === 'earth-online' || id === null || (showPublishedShelf && findPublishedWork(id)?.pages))) {
        sceneReading.current = id
        if (!workReader.current?.open) store.getState().setSceneBook(id)
      }
      if (type === 'reading-position' && pendingShareRoom.current) {
        const roomId = pendingShareRoom.current
        pendingShareRoom.current = null
        if (roomId !== store.getState().roomId || !dialog.current?.open) return
        const shared = shareReadingPosition(event.data.position)
        setShareFeedback(shared ? '已分享到房间。' : '当前无法分享，请回到阅读页后重试。')
      }
      if (type === 'read-guide') store.getState().setOpenBook('undergrad-guide')
      if (type === 'notes' && typeof event.data.chapter === 'string' && chapterLabel('earth-online', event.data.chapter)) {
        setChapter(event.data.chapter)
        if (!notes.current?.open) notes.current?.showModal()
      }
    }
    window.addEventListener('message', receive)
    send('ready-check')
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.peers !== previous.peers) sendPeers()
      if (next.roomId !== previous.roomId || (next.roomStatus !== 'connected' && previous.roomStatus === 'connected')) {
        pendingShareRoom.current = null
        setShareFeedback('')
      }
      if (next.environment !== previous.environment || next.roomId !== previous.roomId
        || next.roomStatus !== previous.roomStatus) sendEnvironment()
      if (next.focus !== previous.focus && focusPlantGrowth(next.focus) !== focusPlantGrowth(previous.focus)) {
        sendPlant(focusPlantGrowth(next.focus))
      }
    })
    return () => {
      window.removeEventListener('message', receive)
      unsubscribe()
    }
  }, [onSceneOverlay])

  useEffect(() => {
    if (!htmlWork) return
    // Fetch in the controlled document so the saved pack also works when the
    // sandboxed iframe is given an opaque origin.
    const controller = new AbortController()
    let objectUrl: string | undefined
    async function load(file: string) {
      try {
        const response = await fetch(new URL(`works/${file}`, document.baseURI), { signal: controller.signal })
        if (!response.ok) throw new Error('Work unavailable')
        const bytes = await response.arrayBuffer()
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'text/html;charset=utf-8' }))
        setHtmlDocument({ url: objectUrl })
      } catch {
        if (!controller.signal.aborted) setHtmlDocument({ error: true })
      }
    }
    void load(htmlWork.file)
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [htmlWork])

  const openBook = (id: string) => {
    // A newly opened book owns its focus; do not compete with its entry handling.
    panelReturn.current = null
    dialog.current?.close()
    send('open-book', { id })
  }

  function openPublishedWork(work: typeof publishedWorks[number], position?: PublishedPosition) {
    const fromShelf = shelf.current?.open
    const returnTarget = fromShelf ? shelfReturn : panelReturn
    const current = fromShelf ? shelf : dialog
    workReturn.current = work.pages === null ? returnTarget.current : null
    returnTarget.current = null
    current.current?.close()
    if (work.pages !== null) {
      send('open-published-book', { id: work.id, page: position && 'page' in position ? position.page : null })
      return
    }
    setShareFeedback('')
    setGuideChapter(position && 'chapter' in position ? position.chapter : '')
    setHtmlWork(work)
    workReader.current?.showModal()
    store.getState().setSceneBook(work.id)
  }

  function openSharedPosition(position: PublishedPosition) {
    if (!validPublishedPosition(position)) return
    const work = findPublishedWork(position.book)
    if (work) openPublishedWork(work, position)
  }

  function shareCurrentPage() {
    const { roomId, roomStatus } = store.getState()
    if (roomStatus !== 'connected' || !roomId) return
    pendingShareRoom.current = roomId
    setShareFeedback('')
    send('request-reading-position')
  }

  function publishedBookButtons() {
    return publishedWorks.map((work) => {
      const original = originalPdfHref(work, document.baseURI)
      return <div className="published-work" key={work.id}>
        <button className="book-button" type="button" onClick={() => openPublishedWork(work)} aria-label={work.title}>
          <BookOpen size={16} aria-hidden />
          <span>{work.title}</span>
          <small>{work.pages === null ? '网页版'
            : bookmarks[work.id] ? '续读第 ' + bookmarks[work.id] + ' 页' : '在书屋阅读'}</small>
        </button>
        {original && <a className="button subtle published-original" href={original} type="application/pdf"
          target="_blank" rel="noopener noreferrer" aria-label={'阅读《' + work.title + '》原版 PDF（新标签页）'}>
          阅读原版 PDF
        </a>}
      </div>
    })
  }

  return (
    <main className="formal-shell">
      {inviteEntry && <section className="formal-invite-entry" aria-label="共学邀请">
        <div role="status">{!panelOpen && <><strong>{inviteEntry.label}</strong><p>{inviteEntry.detail}</p></>}</div>
        <button type="button" aria-haspopup="dialog" aria-controls="companion-panel"
          onClick={(event) => openPanel({ element: event.currentTarget })}>查看邀请</button>
      </section>}
      {sceneOverlay.reading && !sceneOverlay.covered && <button type="button" className="formal-reading-entry"
        aria-label="共学房间" aria-haspopup="dialog" aria-controls="companion-panel"
        onClick={(event) => openPanel({ element: event.currentTarget })}>
        <Users size={16} aria-hidden /> 共学
      </button>}
      <iframe ref={frame} src={url} title="山窗书屋正式场景" allow="fullscreen" allowFullScreen
        onLoad={() => send('ready-check')} />
      <dialog className="formal-controls" ref={dialog} id="companion-panel" aria-labelledby="companion-heading"
        onKeyDown={handleDialogKeyDown} onKeyUp={handleDialogKeyUp} onClose={() => {
          if (dialog.current?.open) return
          pendingShareRoom.current = null
          setPanelOpen(false)
          const target = panelReturn.current
          panelReturn.current = null
          restoreFocus(target)
        }}>
        <header>
          <h1 id="companion-heading">山窗共学</h1>
          <form method="dialog"><button type="submit" aria-label="关闭共学面板" autoFocus><X size={20} aria-hidden /></button></form>
        </header>
        {showPublishedShelf && <details className="panel published-works">
          <summary>新作书架</summary>
          {publishedBookButtons()}
        </details>}
        {canShare && currentWork?.pages && sceneOverlay.reading && <div className="reading-share">
          <button className="button subtle" type="button" onClick={shareCurrentPage}>分享当前页</button>
          {shareFeedback && <p className="field-message" role="status">{shareFeedback}</p>}
        </div>}
        {controls(showPublishedShelf ? openSharedPosition : undefined)}
        {identity}
        <section className="panel book-controls" aria-label="桌上的书">
          <h2>桌上的书</h2>
          <button className="book-button" onClick={() => openBook('earth-online')}><BookOpen size={16} aria-hidden /> 地球 Online</button>
          <button className="book-button" onClick={() => openBook('undergrad-guide')}><BookOpen size={16} aria-hidden /> 本科生速通指南</button>
        </section>
      </dialog>
      {showPublishedShelf && <dialog className="formal-shelf" ref={shelf} aria-labelledby="published-shelf-heading"
        onKeyDown={handleDialogKeyDown} onKeyUp={handleDialogKeyUp} onClose={() => {
          if (shelf.current?.open) return
          const target = shelfReturn.current
          shelfReturn.current = null
          restoreFocus(target)
        }}>
        <header>
          <h1 id="published-shelf-heading">新作书架</h1>
          <form method="dialog"><button type="submit" aria-label="关闭新作书架" autoFocus><X size={20} aria-hidden /></button></form>
        </header>
        <div className="panel published-works">{publishedBookButtons()}</div>
      </dialog>}
      <dialog className="reader formal-notes" ref={notes} aria-label="《地球 Online》章节便签"
        onClose={() => setChapter(null)}>
        <div className="reader-head">
          <p>地球 Online</p>
          <form method="dialog"><button type="submit" aria-label="关闭章节便签" autoFocus><X size={20} aria-hidden /></button></form>
        </div>
        {chapter && <ChapterNotes key={chapter} book="earth-online" chapter={chapter} />}
      </dialog>
      <dialog className="published-reader" ref={workReader} aria-label={htmlWork?.title ?? '作品阅读器'}
        onKeyDown={handleDialogKeyDown} onKeyUp={handleDialogKeyUp} onClose={() => {
          if (workReader.current?.open) return
          setHtmlWork(null)
          setHtmlDocument(null)
          setShareFeedback('')
          store.getState().setSceneBook(sceneReading.current)
          const target = workReturn.current
          workReturn.current = null
          restoreFocus(target)
        }}>
        <header>
          <strong>{htmlWork?.title}</strong>
          <form method="dialog"><button type="submit" aria-label="关闭作品阅读器" autoFocus><X size={20} aria-hidden /></button></form>
        </header>
        {htmlWork && (htmlDocument && 'url' in htmlDocument
          ? <div className="published-reader-content">
            <div className="published-reader-tools">
              <select aria-label="选择章节" value={guideChapter} onChange={(event) => {
                setGuideChapter(event.target.value)
                setShareFeedback('')
              }}>
                <option value="">选择章节</option>
                {Object.entries(guideChapters).map(([anchor, title]) => <option value={anchor} key={anchor}>{title}</option>)}
              </select>
              {canShare && <button type="button" disabled={!guideChapter} onClick={() => {
                const shared = shareReadingPosition({ book: htmlWork.id, chapter: guideChapter })
                setShareFeedback(shared ? '已分享到房间。' : '当前无法分享，请稍后重试。')
              }}>分享所选章节</button>}
              {shareFeedback && <span role="status">{shareFeedback}</span>}
            </div>
            <iframe src={guideChapter ? `${htmlDocument.url}#${guideChapter}` : htmlDocument.url}
              title={htmlWork.title} sandbox="" referrerPolicy="no-referrer" />
          </div>
          : <p className="published-reader-status" role="status">
            {htmlDocument ? '书稿暂时无法打开。请检查网络，或先勾选保存「新作书架」扩展。' : '正在打开书稿…'}
          </p>)}
      </dialog>
      {reader}
    </main>
  )
}
