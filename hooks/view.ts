import type { Access, ChatSettings, Engine, Limit, Limits, Meter, Pick, Size, Spend, Target, Team, Tools } from '../types'
import type { IconName, Mark } from './gauge'
import type { ToneName } from './glass'
import { longest, shortest } from './limits'
import { left } from './popup'
import { ENGINES, LABEL } from './tools'

export const DEFAULT = 'default'
export const kilo = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`)

export const TABS: { value: Target; mark: Mark; name: string }[] = [
  { value: 'codex', mark: 'codex', name: 'Codex' },
  { value: 'off', mark: 'claude', name: 'Claude' },
  { value: 'auto', mark: 'auto', name: 'Auto' },
  { value: 'grok', mark: 'grok', name: 'Grok Build' },
  { value: 'antigravity', mark: 'antigravity', name: 'Antigravity' },
]
// Short, so the closed picker stays narrow; the Options panel explains each level.
export const ACCESS = [
  { value: 'read', label: '🔒 Read only' },
  { value: 'edit', label: '✎ Edit only' },
  { value: 'full', label: '⚡ Full access' },
]
export const SHORT: Record<Access, { text: string; icon: IconName; tone: ToneName }> = {
  read: { text: 'Read only', icon: 'lock', tone: 'read' },
  edit: { text: 'Edit only', icon: 'pen', tone: 'edit' },
  full: { text: 'Full access', icon: 'bolt', tone: 'full' },
}
export const FULL = 92
export const TEAM = [
  { value: 'solo', label: 'Off' },
  { value: 'review', label: 'Build + review' },
  { value: 'team', label: 'Plan + build + review' },
  { value: 'council', label: 'Ask all three' },
]
export const COMPACT_AT = [0, 50_000, 100_000, 200_000, 400_000]

export type BarView = {
  target: Target
  // The tool whose model and context are shown; for Auto, the one that answered last.
  current: Engine | null
  pick: Pick
  meter: Meter
  models: string[]
  modelCount: Record<Engine, number>
  settings: ChatSettings
  limits: Limits
  // Tokens through Switchboard since Monday, in every chat.
  weekly: Record<Engine, number>
  tools: Tools
  icons: Record<string, string>
  spend: Record<Engine, Spend>
  claude: { context: Meter; limits: Limit[] }
  now: number
  open: string[]
  busy: string | null
  size: Size
  // New chats open with the whole panel.
  isPinned: boolean
  isShared: boolean
  // Claude's own model and effort, as the pickers under the text box have them.
  claudeModel: string
  claudeEffort: string | null
  confirmFull: 'chat' | 'all' | null
  blocked: boolean
  bypassAll: boolean
  efforts: string[]
  // The Cockpit look is on and this app draws it.
  isLook: boolean
}

export type BarActions = {
  choose: (target: Target) => void
  pick: (engine: Engine, change: { model?: string | null; effort?: string | null }) => void
  access: (access: Access) => void
  cycle: () => void
  bypassAll: () => void
  allowFull: (isAllowed: boolean) => void
  team: (team: Team) => void
  compactAt: (tokens: number) => void
  connectors: () => void
  compact: (engine: Engine) => void
  compactClaude: () => void
  look: () => void
  restart: (engine: Engine) => void
  refresh: () => void
  toggle: (panel: string) => void
  size: (size: Size) => void
  pin: () => void
}

// `more` is the second half of a ring's card: tokens for the context, the time left for a limit.
export type Gauge = { key: string; label: string; short: string; percent: number | null; text: string; more: string | null; isTime: boolean }

const ofLimit = (key: string, label: string, short: string, limit: Limit | null | undefined, now: number): Gauge => ({
  key,
  label,
  short,
  percent: limit?.percent ?? null,
  text: limit ? `${limit.percent}%` : '–',
  more: limit?.resets ? left(limit.resets, now) : null,
  isTime: true,
})

const contextGauge = (meter: Meter, fallbackWindow: number | null): Gauge => {
  const window = meter.window ?? fallbackWindow
  const tokens = meter.tokens ?? 0
  const percent = window ? Math.round((100 * tokens) / window) : null
  return {
    key: 'context',
    label: 'Context',
    short: 'Context',
    percent,
    text: percent !== null ? `${percent}%` : tokens ? kilo(tokens) : '–',
    more: window ? `${kilo(tokens)} / ${kilo(window)}` : null,
    isTime: false,
  }
}

const SPAN: Record<string, { label: string; short: string }> = {
  week: { label: 'Weekly', short: 'Week' },
  month: { label: 'Monthly', short: 'Month' },
}

// Three rings: what this chat holds, then the limits that matter for who answers it.
export const gaugesOf = (view: BarView): Gauge[] => {
  const { target, current, limits, claude, meter, settings, now } = view
  const of = (label: string) => claude.limits.find(one => one.label === label)
  if (target === 'off') {
    return [
      contextGauge(claude.context, null),
      ofLimit('session', '5h Usage', '5h', of('5h'), now),
      ofLimit('week', 'Weekly', 'Week', of('week'), now),
    ]
  }
  if (current) {
    const long = longest(limits, current)
    const short = shortest(limits, current)
    const span = SPAN[long?.label ?? 'week'] ?? SPAN.week!
    return [
      contextGauge(meter, settings.compactAt || null),
      short
        ? ofLimit('session', '5h Usage', '5h', short, now)
        : ofLimit('claude', 'Claude 7d', 'Claude', of('week'), now),
      ofLimit('week', span.label, span.short, long, now),
    ]
  }

  // Auto, before any tool has answered: each tool's own long limit.
  return ENGINES.map(engine => ofLimit(engine, LABEL[engine], LABEL[engine].split(' ')[0] ?? '', longest(limits, engine), now))
}

// "claude-opus-5-5[1m]" as a person says it: "Opus 5.5".
export const claudeName = (id: string): string => {
  const [, family, major, minor] = /(?:claude-)?([a-z]+)-(\d+)(?:-(\d{1,2}))?(?![\d])/.exec(id) ?? []
  if (!family) return id
  return `${family[0]!.toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ''}`
}

// The tool's models, its own default first.
export const modelsOf = (view: BarView) => [{ value: DEFAULT, label: 'Default' }, ...view.models.map(id => ({ value: id, label: id }))]

export const capital = (word: string) => (word ? word[0]!.toUpperCase() + word.slice(1) : word)
export const titleOf = (view: BarView) => (view.target === 'off' ? 'Claude' : view.target === 'auto' ? 'Auto' : LABEL[view.target])
export const subtitleOf = (view: BarView) => {
  const { target, pick } = view
  if (target === 'off') return `${claudeName(view.claudeModel)}${view.claudeEffort ? ` • ${capital(view.claudeEffort)}` : ''}`
  if (target === 'auto') return 'Best tool for each message'
  return `${pick.model ?? 'Default model'}${pick.effort ? ` • ${capital(pick.effort)}` : ''}`
}
export const accessOf = (view: BarView): Access => {
  const { target, settings } = view
  return view.bypassAll ? 'full' : settings.access[target === 'off' || target === 'auto' ? 'codex' : target]
}
