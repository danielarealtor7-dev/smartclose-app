/**
 * Client-side PDF text extractor that preserves line breaks based on Y-coordinate changes.
 */
export async function extractPdfLinesText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`

  const buffer = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buffer }).promise
  const pagesText: string[] = []

  const maxPages = Math.min(doc.numPages, 25)
  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()

    const lines: string[] = []
    let currentLine: string[] = []
    let lastY: number | null = null

    for (const rawItem of content.items) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const item = rawItem as any
      const str = typeof item.str === 'string' ? item.str : ''
      if (!str) continue

      const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.length > 0) {
          lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim())
          currentLine = []
        }
      }
      currentLine.push(str)
      if (y !== null) lastY = y
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim())
    }

    pagesText.push(lines.join('\n'))
  }

  return pagesText.join('\n\n')
}
