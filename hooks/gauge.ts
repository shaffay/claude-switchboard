import type { Engine } from '../types'

export const BLUE = '#4C8DFF'
const AMBER = '#F5A524'
const RED = '#F0506E'
export const GREEN = '#30A46C'
const TRACK = '#8a8f9840'

export const toneColor = (percent: number) => (percent >= 92 ? RED : percent >= 75 ? AMBER : BLUE)

// Small line icons for the bar's buttons, in a grey that reads on any button.
const LINES = {
  up: '<path d="M4 10l4-4 4 4"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M13 2.5v2.8h-2.8"/>',
}
export const lineIcon = (name: keyof typeof LINES, size = 14): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="#8f949e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LINES[name]}</svg>`

// A thin bar in characters, for places that draw no pictures.
export const meterLine = (percent: number, columns: number) => {
  const part = Math.min(100, Math.max(0, percent)) / 100
  const filled = part ? Math.max(1, Math.round(part * columns)) : 0
  return { filled: '━'.repeat(filled), rest: '━'.repeat(columns - filled) }
}

// A hollow ring that fills clockwise from the top.
export const ring = (percent: number | null, size = 30): string => {
  const radius = 15
  const whole = 2 * Math.PI * radius
  const filled = Math.min(100, Math.max(0, percent ?? 0))
  const arc = filled
    ? `<circle cx="20" cy="20" r="${radius}" fill="none" stroke="${toneColor(filled)}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((whole * filled) / 100).toFixed(1)} ${whole.toFixed(1)}" transform="rotate(-90 20 20)"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40"><circle cx="20" cy="20" r="${radius}" fill="none" stroke="${TRACK}" stroke-width="5"/>${arc}</svg>`
}

export type Mark = Engine | 'claude' | 'auto'

// Plain stand-ins for a tool whose app is not installed here, and for Auto.
const GLYPH: Record<Mark, { fill: string; body: string }> = {
  claude: { fill: '#D97757', body: '<path d="M13 5v16M5 13h16M7.3 7.3l11.4 11.4M18.7 7.3 7.3 18.7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>' },
  codex: { fill: '#1f2328', body: '<path d="M9 9.5 5.5 13 9 16.5M17 9.5l3.5 3.5-3.5 3.5M14.5 8l-3 10" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' },
  grok: { fill: '#26282c', body: '<path d="M13 5.5 20 9.5v7L13 20.5 6 16.5v-7z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M6 9.5l7 4 7-4M13 13.5v7" stroke="#fff" stroke-width="1.6" fill="none"/>' },
  antigravity: { fill: '#3b6df0', body: '<path d="M6 19 13 6l7 13" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' },
  auto: { fill: '#7a5af8', body: '<path d="M13 5c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z" fill="#fff"/>' },
}

// The tool's own app icon when it could be read, else a stand-in. The selection is drawn
// into the picture, so the button around it can be plain and take no space of its own.
export const logo = (mark: Mark, png: string | undefined, isMissing: boolean, isActive: boolean, size = 34): string => {
  const inner = png
    ? `<image href="data:image/png;base64,${png}" x="5" y="5" width="24" height="24"/>`
    : `<g transform="translate(5 5) scale(0.923)"><rect width="26" height="26" rx="6" fill="${GLYPH[mark].fill}"/>${GLYPH[mark].body}</g>`
  const mark2 = isActive
    ? `<rect x="1" y="1" width="32" height="32" rx="9" fill="${BLUE}" fill-opacity="0.16" stroke="${BLUE}" stroke-width="1.5"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 34 34">${mark2}<g opacity="${isMissing ? 0.35 : 1}">${inner}</g></svg>`
}
