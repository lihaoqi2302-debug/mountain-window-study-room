type PublishedFile = { file: string; pages: number | null }

export function originalPdfHref(work: PublishedFile | null | undefined, site: string) {
  if (!work?.pages || !/^[a-z0-9][a-z0-9-]*\.pdf$/i.test(work.file)) return null
  return new URL('works/' + work.file, site).href
}
