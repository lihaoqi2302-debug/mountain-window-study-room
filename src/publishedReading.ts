import works from '../bookstore-source/src/published-works.json'

export const guideChapters: Readonly<Record<string, string>> = {
  c0: '一页纸速览',
  c1: '心法：决定你上限的四件事',
  c2: '学业主战场：把时间花在刀刃上',
  c3: 'AI 与实战能力：比别人早一代',
  c4: '关系：最被低估的资产',
  c5: '表达：答辩、面试、写作',
  c6: '四条路与时间表',
  c7: '生活与底线',
  c8: '大一第一学期 12 周行动清单',
  c9: '三套提问模板',
  c10: '信息渠道清单',
  c11: '每日 / 每周复盘表',
  c12: '结语',
}

export type PublishedPosition = { book: string; page: number } | { book: string; chapter: string }

export function findPublishedWork(id: unknown) {
  return works.find((work) => work.id === id)
}

export function validPublishedPosition(value: unknown): value is PublishedPosition {
  if (!value || typeof value !== 'object' || !('book' in value) || Object.keys(value).length !== 2) return false
  const work = findPublishedWork(value.book)
  if (!work) return false
  if (work.pages === null) {
    return 'chapter' in value && typeof value.chapter === 'string' && Object.hasOwn(guideChapters, value.chapter)
      && !('page' in value)
  }
  return 'page' in value && typeof value.page === 'number' && Number.isInteger(value.page)
    && value.page >= 1 && value.page <= work.pages && !('chapter' in value)
}

export function publishedPositionLabel(position: PublishedPosition) {
  const title = findPublishedWork(position.book)?.title
  return `《${title}》 · ${'page' in position ? `第 ${position.page} 页` : guideChapters[position.chapter]}`
}
