type PublishedWork = { id: string; sha256: string }

export function publishedBookmarkKey({ id, sha256 }: PublishedWork) {
  return `study-room-published-page:${id}:${sha256}`
}

export function readPublishedPage(key: string, pageCount: number) {
  try {
    const value = localStorage.getItem(key)
    if (value === null) return null
    const page = Number(value)
    return Number.isSafeInteger(page) && page >= 0 && page < pageCount ? page : null
  } catch {
    return null
  }
}
