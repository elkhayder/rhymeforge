export interface ParsedLrcLine {
  timestamp: number // in seconds
  text: string
}

export function parseLrc(lrcContent: string): ParsedLrcLine[] {
  const lines: ParsedLrcLine[] = []
  // Matches brackets like [01:23.45] or [00:12]
  const timeRegex = /\[(\d{1,2}):(\d{1,2}(?:\.\d{1,3})?)]/g

  const rawLines = lrcContent.split(/\r?\n/)
  for (const rawLine of rawLines) {
    timeRegex.lastIndex = 0
    const matches = [...rawLine.matchAll(timeRegex)]
    if (matches.length === 0) continue

    // Strip timestamps to extract the lyric text
    const text = rawLine.replace(timeRegex, '').trim()

    for (const match of matches) {
      const minutes = parseInt(match[1], 10)
      const seconds = parseFloat(match[2])
      const timestamp = minutes * 60 + seconds
      lines.push({ timestamp, text })
    }
  }

  // Sort chronologically by timestamp
  return lines.sort((a, b) => a.timestamp - b.timestamp)
}
