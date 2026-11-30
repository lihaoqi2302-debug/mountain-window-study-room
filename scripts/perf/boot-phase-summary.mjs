const phases = [
  'setup-start', 'setup-ready', 'cover-ready', 'artwork-ready', 'room-built',
  'props-ready', 'book-ready', 'scenery-ready', 'warm-start', 'warm-ready',
  'fonts-ready', 'first-draw', 'entry', 'explore',
]

const roomPhases = [
  'textures-start', 'walls-ready', 'spines-ready', 'textures-ready',
  'materials-ready', 'shell-ready', 'shelves-ready', 'hearth-ready',
  'sofa-start', 'sofa-ready', 'seating-ready', 'decor-ready', 'furnishings-ready', 'merge-ready',
]
const warmPhases = ['start', 'compiled', 'view-1', 'view-2', 'view-3', 'view-4', 'restored']

function summarizeMarks(marks, expected, prefix) {
  if (!Array.isArray(marks) || marks.length !== expected.length) {
    throw new Error('Expected one mark per phase for ' + prefix)
  }
  const stagesMs = {}
  for (const [index, phase] of expected.entries()) {
    const mark = marks[index]
    const previous = marks[index - 1]
    if (mark.name !== prefix + phase || !Number.isFinite(mark.startTime) ||
        mark.startTime < (previous?.startTime ?? 0)) {
      throw new Error('Invalid or out-of-order boot mark: ' + phase)
    }
    if (previous) stagesMs[phase] = mark.startTime - previous.startTime
  }
  const largestPhase = Object.keys(stagesMs).reduce((a, b) => stagesMs[b] > stagesMs[a] ? b : a)
  return {stagesMs, totalMs:marks.at(-1).startTime - marks[0].startTime, largestPhase}
}

export const summarizeBoot = marks => summarizeMarks(marks, phases, 'study-boot:')
export const summarizeRoom = marks => summarizeMarks(marks, roomPhases, 'study-room-build:')
export const summarizeWarm = marks => summarizeMarks(marks, warmPhases, 'study-room-warm:')
