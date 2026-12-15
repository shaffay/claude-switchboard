import type { Engine } from '../types'

export const BLUE = '#4C8DFF'
const AMBER = '#F5A524'
const RED = '#F0506E'
export const GREEN = '#30A46C'
const TRACK = '#8a8f9840'

export const toneColor = (percent: number) => (percent >= 92 ? RED : percent >= 75 ? AMBER : BLUE)

// Small line icons for the bar's buttons, in a grey that reads on any button unless given a colour.
const LINES = {
  up: '<path d="M4 10l4-4 4 4"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M13 2.5v2.8h-2.8"/>',
  compact: '<path d="M8 2 14 5 8 8 2 5z"/><path d="M2.5 8 8 10.8 13.5 8"/><path d="M2.5 11 8 13.8 13.5 11"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  bolt: '<path d="M9 1.8 3.8 9H8l-1 5.2L12.2 7H8z" fill="currentColor"/>',
  pen: '<path d="M3 13l.7-2.8 7-7 2.1 2.1-7 7z"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  limits: '<path d="M4 13V9M8 13V6M12 13V3"/>',
  chat: '<path d="M2.5 4.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 11H6.5L3.5 13.5V11a1.2 1.2 0 0 1-1-1.2z"/>',
  tools: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
  options: '<circle cx="8" cy="8" r="1.7"/><circle cx="8" cy="8" r="4.2"/><circle cx="8" cy="8" r="5.9" stroke-width="2" stroke-linecap="butt" stroke-dasharray="2.3 2.334"/>',
  pin: '<path d="M9.8 2.2 13.8 6.2 12.2 6.9 9.9 9.2 9.5 12 4 6.5 6.8 6.1 9.1 3.8z"/><path d="M6.6 9.4 2.6 13.4"/>',
  clock: '<circle cx="8" cy="8" r="5.8"/><path d="M8 4.6V8l2.3 1.5"/>',
  crown: '<path d="M2.5 5 5 7.6 8 3.5 11 7.6 13.5 5 12.5 12h-9z"/>',
  chip: '<rect x="4" y="4" width="8" height="8" rx="1.4"/><rect x="6.5" y="6.5" width="3" height="3" rx=".5"/><path d="M6 4V2M10 4V2M6 14v-2M10 14v-2M4 6H2M4 10H2M14 6h-2M14 10h-2"/>',
  gauge: '<path d="M2.8 12.2a6.2 6.2 0 1 1 10.4 0"/><path d="M8 9.5 11 6"/>',
  folder: '<path d="M2 12.5V4a1 1 0 0 1 1-1h3.2l1.6 1.8H13a1 1 0 0 1 1 1v6.7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/>',
  laptop: '<rect x="3.5" y="3.5" width="9" height="6.5" rx="1"/><path d="M1.8 12.8h12.4l-1.7-2.8h-9z"/>',
  branch: '<circle cx="4.5" cy="3.6" r="1.6"/><circle cx="4.5" cy="12.4" r="1.6"/><circle cx="11.5" cy="4.8" r="1.6"/><path d="M4.5 5.2v5.6M11.5 6.4c0 2.6-3.5 2.6-6.2 4.4"/>',
  expand: '<path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/>',
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
}
export type IconName = keyof typeof LINES
export const lineIcon = (name: IconName, size = 14, color = '#8f949e', stroke = 1.6): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" color="${color}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${LINES[name]}</svg>`

// A thin bar in characters, for places that draw no pictures.
export const meterLine = (percent: number, columns: number) => {
  const part = Math.min(100, Math.max(0, percent)) / 100
  const filled = part ? Math.max(1, Math.round(part * columns)) : 0
  return { filled: '━'.repeat(filled), rest: '━'.repeat(columns - filled) }
}

// The colour pairs of the Cockpit look's rings: one for each place in the strip.
export const HUES = [['#0f9bd8', '#1fe0ff'], ['#6a3dff', '#a877ff'], ['#ff2f92', '#ff6fb5']] as const
export type Hue = (typeof HUES)[number]

// A hollow ring that fills clockwise from the top. With a hue it is drawn as a glowing gradient,
// without one in the plain colour of how full it is.
export const ring = (percent: number | null, size = 30, hue?: Hue): string => {
  const radius = 15
  const whole = 2 * Math.PI * radius
  const filled = Math.min(100, Math.max(0, percent ?? 0))
  const paint = hue ? `<defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${hue[0]}"/><stop offset="1" stop-color="${hue[1]}"/></linearGradient></defs>` : ''
  const stroke = hue ? 'url(#g)' : toneColor(filled)
  const track = hue ? '#5b7fc43d' : TRACK
  const arc = filled
    ? `<circle cx="20" cy="20" r="${radius}" fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((whole * filled) / 100).toFixed(1)} ${whole.toFixed(1)}" transform="rotate(-90 20 20)"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40">${paint}<circle cx="20" cy="20" r="${radius}" fill="none" stroke="${track}" stroke-width="5"/>${arc}</svg>`
}

// What a lit frame is drawn from: its edge from left to right, and its fill from left to right.
export type Lit = { edge: readonly [string, string, string]; fill: readonly [string, string, string]; isBright?: boolean }
export const LIT_HEIGHT = 900

// One half of a lit frame: the top one with the fill, or the bottom one. Sized in percentages
// across, and taller than any panel, so the Box that holds the two cuts them to its own shape.
export const litFrame = (lit: Lit, half: 'top' | 'bottom', radius = 11): string => {
  const stops = (colors: readonly string[]) => colors.map((color, index) => `<stop offset="${index / (colors.length - 1)}" stop-color="${color}"/>`).join('')
  const y = half === 'top' ? 0 : -600
  const edge = half === 'top' ? 0 : LIT_HEIGHT - 2
  const ring = (width: number, opacity: number) =>
    `<rect x="0" y="${y}" width="100%" height="1500" rx="${radius}" fill="none" stroke="url(#e)" stroke-width="${width}" stroke-opacity="${opacity}"/>`
  // The glow inside the edge: each side fades in its own colour.
  const glow = lit.isBright ? 30 : 18
  const fade = (id: string, color: string, isBack: boolean, isDown: boolean) =>
    `<linearGradient id="${id}"${isDown ? ' x2="0" y2="1"' : ''}><stop offset="0" stop-color="${color}" stop-opacity="${isBack ? 0 : 0.34}"/><stop offset="1" stop-color="${color}" stop-opacity="${isBack ? 0.34 : 0}"/></linearGradient>`
  const flare = lit.isBright
    ? `<linearGradient id="s"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".58" stop-color="#9fe8ff"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/></linearGradient>`
    : ''
  const sides = `<rect width="${glow}" height="100%" fill="url(#l)"/><rect x="100%" width="${glow}" height="100%" transform="translate(-${glow})" fill="url(#r)"/><rect width="100%" height="${glow}" fill="url(#m)"/>`
  const foot = `<rect y="${LIT_HEIGHT - glow}" width="100%" height="${glow}" fill="url(#m)"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${LIT_HEIGHT}"><defs><linearGradient id="e" gradientUnits="userSpaceOnUse" x2="100%">${stops(lit.edge)}</linearGradient><linearGradient id="f">${stops(lit.fill)}</linearGradient>${fade('l', lit.edge[0], false, false)}${fade('r', lit.edge[2], true, false)}${fade('m', lit.edge[1], half === 'bottom', true)}${flare}</defs>${half === 'top' ? `<rect width="100%" height="100%" fill="url(#f)"/>${sides}` : foot}${ring(lit.isBright ? 3.4 : 2.4, 1)}${lit.isBright ? `<rect y="${edge}" width="100%" height="2" fill="url(#s)"/>` : ''}</svg>`
}

// The stack mark in its lit tile, as the title's picture.
export const tile = (size: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40"><defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b4fd0"/><stop offset="1" stop-color="#0a1c5c"/></linearGradient><linearGradient id="l" x2="0" y2="1"><stop offset="0" stop-color="#e8f4ff"/><stop offset="1" stop-color="#7fb0ff"/></linearGradient></defs><rect x=".75" y=".75" width="38.5" height="38.5" rx="9" fill="url(#t)" stroke="#3f8cff" stroke-width="1.5"/><path d="M20 8.5 31 14.2 20 20 9 14.2z" fill="url(#l)"/><path d="M10 19.5 20 24.7 30 19.5M10 24.7 20 30 30 24.7" fill="none" stroke="url(#l)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`

// The cube in its violet tile, beside the active model.
export const cube = (size: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40"><rect x=".5" y=".5" width="39" height="39" rx="9" fill="#2a1a66" stroke="#5a3fc0"/><path d="M20 9 30 14.5v11L20 31 10 25.5v-11z" fill="#5d3df0" fill-opacity=".35" stroke="#efeaff" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 14.5 20 20l10-5.5M20 20v11" fill="none" stroke="#efeaff" stroke-width="1.8" stroke-linejoin="round"/></svg>`

// A switch, for a button that turns one thing on and off.
export const toggle = (isOn: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="18" viewBox="0 0 34 18"><defs><linearGradient id="t"><stop offset="0" stop-color="#5b3df5"/><stop offset="1" stop-color="#9a5cff"/></linearGradient></defs><rect width="34" height="18" rx="9" fill="${isOn ? 'url(#t)' : '#39426b'}"/><circle cx="${isOn ? 25 : 9}" cy="9" r="6.5" fill="#fff"/></svg>`

// The star marks at the end of the main button.
export const SPARKLE = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="#fff"><path d="M6.5 3.5c.4 2.9 1.6 4.1 4.5 4.5-2.9.4-4.1 1.6-4.5 4.5C6.1 9.6 4.9 8.4 2 8c2.9-.4 4.1-1.6 4.5-4.5z"/><path d="M12.2 1.5c.2 1.3.7 1.8 2 2-1.3.2-1.8.7-2 2-.2-1.3-.7-1.8-2-2 1.3-.2 1.8-.7 2-2zM12.5 10.5c.2 1.2.6 1.6 1.8 1.8-1.2.2-1.6.6-1.8 1.8-.2-1.2-.6-1.6-1.8-1.8 1.2-.2 1.6-.6 1.8-1.8z"/></svg>'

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
export const logo = (mark: Mark, png: string | undefined, isMissing: boolean, isActive: boolean, size = 34, glow: string = BLUE): string => {
  const inner = png
    ? `<image href="data:image/png;base64,${png}" x="5" y="5" width="24" height="24"/>`
    : `<g transform="translate(5 5) scale(0.923)"><rect width="26" height="26" rx="6" fill="${GLYPH[mark].fill}"/>${GLYPH[mark].body}</g>`
  const mark2 = isActive
    ? `<rect x="1" y="1" width="32" height="32" rx="9" fill="${glow}" fill-opacity="0.16" stroke="${glow}" stroke-width="1.5"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 34 34">${mark2}<g opacity="${isMissing ? 0.35 : 1}">${inner}</g></svg>`
}
