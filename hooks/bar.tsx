import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Access, ChatSettings, Engine, Limit, Limits, Meter, Pick, Spend, Target, Team, Tools } from '../types'
import { logo, ring } from './gauge'
import type { Mark } from './gauge'
import { longest, shortest } from './limits'
import { ENGINES, LABEL } from './tools'

const DEFAULT = 'default'
const kilo = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`)

const TABS: { value: Target; mark: Mark; name: string }[] = [
  { value: 'off', mark: 'claude', name: 'Claude' },
  { value: 'auto', mark: 'auto', name: 'Auto' },
  { value: 'codex', mark: 'codex', name: 'Codex' },
  { value: 'grok', mark: 'grok', name: 'Grok Build' },
  { value: 'antigravity', mark: 'antigravity', name: 'Antigravity' },
]
// Short, so the closed picker stays narrow; the Options panel explains each level.
const ACCESS = [
  { value: 'read', label: '🔒 Read only' },
  { value: 'edit', label: '✎ Edit only' },
  { value: 'full', label: '⚡ Full access' },
]
const SHORT: Record<Access, { text: string; color?: string }> = {
  read: { text: '🔒 Read only' },
  edit: { text: '✎ Edit only', color: 'warning' },
  full: { text: '⚡ Full access', color: 'error' },
}
const TEAM = [
  { value: 'solo', label: 'Ultra: off' },
  { value: 'review', label: 'Build + review' },
  { value: 'team', label: 'Plan + build + review' },
  { value: 'council', label: 'Ask all three' },
]
const COMPACT_AT = [0, 50_000, 100_000, 200_000, 400_000]
const PANELS = [
  { key: 'limits', label: 'Limits' },
  { key: 'chat', label: 'This chat' },
  { key: 'tools', label: 'Tools' },
  { key: 'options', label: 'Options' },
]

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
  tools: Tools
  icons: Record<string, string>
  spend: Record<Engine, Spend>
  claude: { context: Meter; limits: Limit[] }
  now: number
  open: string[]
  busy: string | null
  hidden: boolean
  confirmFull: 'chat' | 'all' | null
  blocked: boolean
  bypassAll: boolean
  efforts: string[]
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
  restart: (engine: Engine) => void
  refresh: () => void
  toggle: (panel: string) => void
  hide: (isHidden: boolean) => void
}

type Gauge = { key: string; label: string; percent: number | null; text: string }

const ofPercent = (key: string, label: string, percent: number | null): Gauge => ({
  key,
  label,
  percent,
  text: percent === null ? '–' : `${percent}%`,
})

const contextGauge = (meter: Meter, fallbackWindow: number | null): Gauge => {
  const window = meter.window ?? fallbackWindow
  if (!meter.tokens) return ofPercent('context', 'context', window ? 0 : null)
  if (!window) return { key: 'context', label: 'context', percent: null, text: kilo(meter.tokens) }

  return ofPercent('context', `context · ${kilo(meter.tokens)}`, Math.round((100 * meter.tokens) / window))
}

const gaugesOf = (view: BarView): Gauge[] => {
  const { target, current, limits, claude, meter, settings } = view
  if (target === 'off') {
    return [
      contextGauge(claude.context, null),
      ofPercent('session', 'session', claude.limits.find(one => one.label === '5h')?.percent ?? null),
      ofPercent('week', 'week', claude.limits.find(one => one.label === 'week')?.percent ?? null),
    ]
  }
  if (current) {
    const long = longest(limits, current)
    return [
      contextGauge(meter, settings.compactAt || null),
      ofPercent('session', 'session', shortest(limits, current)?.percent ?? null),
      ofPercent('week', long?.label === 'month' ? 'month' : 'week', long?.percent ?? null),
    ]
  }

  // Auto, before any tool has answered: each tool's own long limit.
  return ENGINES.map(engine => {
    const long = longest(limits, engine)
    return ofPercent(engine, `${LABEL[engine]} ${long?.label ?? 'week'}`, long?.percent ?? null)
  })
}

// "in 2d 4h", "in 3h 10m", "now".
const until = (when: number | undefined, now: number): string => {
  if (!when) return ''
  const minutes = Math.round((when - now) / 60_000)
  if (minutes <= 0) return ' · resets now'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  return ` · resets in ${days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`}`
}

const rowsText = (rows: Limit[], now: number) =>
  rows.length ? rows.map(row => `${row.label} ${row.percent}%${until(row.resets, now)}`).join('   ') : 'not read yet'

// What this chat has used of each tool, with how far that moved the tool's own limit.
const chatLines = (view: BarView): string[] => {
  const lines = [
    view.claude.context.tokens
      ? `Claude: ${kilo(view.claude.context.tokens)} tokens in context`
      : 'Claude: nothing yet',
  ]
  for (const engine of ENGINES) {
    const one = view.spend[engine]
    if (!one.turns) continue
    const now = longest(view.limits, engine)
    const base = one.base?.find(row => row.label === now?.label)
    const moved = now && base ? ` · ${now.label} +${Math.max(0, now.percent - base.percent)}%` : ''
    lines.push(`${LABEL[engine]}: ${one.turns} ${one.turns === 1 ? 'message' : 'messages'} · ${kilo(one.tokens)} tokens${moved}`)
  }

  return lines
}

const toneOf = (rows: Limit[]) => {
  const most = Math.max(0, ...rows.filter(one => !one.label.startsWith('Claude')).map(one => one.percent))
  return most >= 92 ? 'error' : most >= 75 ? 'warning' : undefined
}

export async function bar($: EngineInterface, e: RenderInput, view: BarView, act: BarActions): Promise<RenderElement> {
  const table = $.ui.resolve(e)
  const { Box, Text, Button, Select } = table
  // The terminal draws no pictures, so it gets the same bar as plain text.
  const Svg = 'Svg' in table ? table.Svg : null
  const { target, current, pick, models, settings, limits, tools, icons, busy, open, now } = view
  const engine = target === 'off' || target === 'auto' ? null : target
  const options = (values: string[]) => [DEFAULT, ...values].map(value => ({ value, label: value }))
  const orNull = (value: string) => (value === DEFAULT ? null : value)
  const access: Access = view.bypassAll ? 'full' : engine ? settings.access[engine] : settings.access.codex
  const gauges = gaugesOf(view)
  const isOpen = (panel: string) => open.includes(panel)

  const title = target === 'off' ? 'Claude' : target === 'auto' ? 'Auto' : LABEL[target]
  const subtitle =
    target === 'off'
      ? 'model and effort: pickers under the text box'
      : target === 'auto'
        ? 'best tool for each message'
        : `${pick.model ?? 'default model'}${pick.effort ? ` · ${pick.effort}` : ''}`
  // Folded down: one thin row with an arrow in the middle, and the work in progress.
  if (view.hidden) {
    return (
      <Box flexDirection="row" alignItems="center" justifyContent="center" gap="sm" width="100%">
        <Box width="40%" alignItems="flex-end"><Text size="caption" dimColor>Switchboard · {title}</Text></Box>
        <Button key="show" plain label="⌃ Show" onPress={() => act.hide(false)} />
        <Box width="40%">{busy ? <Text color="warning" size="caption">● {busy}</Text> : null}</Box>
      </Box>
    )
  }

  const everyone: { name: string; rows: Limit[] }[] = [
    { name: 'Claude', rows: view.claude.limits },
    ...ENGINES.map(one => ({ name: LABEL[one], rows: limits[one] })),
  ]

  return (
    <Box flexDirection="column" gap="xs" paddingX="md" paddingY="xs" width="100%" borderStyle="round" borderDimColor>
      <Box key="top" flexDirection="row" alignItems="center" justifyContent="space-between" gap="lg" flexWrap="wrap" width="100%">
        <Box key="who" flexDirection="row" alignItems="center" gap="xs">
          {TABS.map(tab => (
            <Button key={`to-${tab.value}`} label={tab.name} plain onPress={() => act.choose(tab.value)}>
              {Svg ? (
                <Svg
                  source={logo(tab.mark, icons[tab.mark], tab.mark !== 'claude' && tab.mark !== 'auto' && !tools[tab.mark], tab.value === target)}
                  alt={tab.name}
                  width={34}
                  height={34}
                />
              ) : tab.name}
            </Button>
          ))}
          <Box key="name" flexDirection="column" marginLeft="sm">
            <Text weight="semibold">{title}</Text>
            <Text size="caption" dimColor>{subtitle}</Text>
          </Box>
          {target !== 'off' ? (
            <Box key="permission" marginLeft="sm">
              <Button
                key="cycle"
                variant="secondary"
                label={`${SHORT[access].text}${view.bypassAll ? ' · every chat' : ''}`}
                onPress={() => act.cycle()}
              />
            </Box>
          ) : null}
        </Box>

        <Box key="gauges" flexDirection="row" alignItems="center" justifyContent="space-evenly" gap="xl" flexGrow={1}>
          {gauges.map(gauge => (
            <Box key={gauge.key} flexDirection="row" alignItems="center" gap="sm">
              {Svg ? <Svg source={ring(gauge.percent)} alt={`${gauge.label} ${gauge.text}`} width={30} height={30} /> : null}
              <Box flexDirection="column">
                <Text weight="semibold" tabular>{gauge.text}</Text>
                <Text size="caption" dimColor>{gauge.label}</Text>
              </Box>
            </Box>
          ))}
        </Box>

        <Box key="chips" flexDirection="row" alignItems="center" gap="xs">
          {busy ? <Text color="warning">● {busy}</Text> : null}
          {PANELS.map(panel => (
            <Button key={`panel-${panel.key}`} plain label={`${isOpen(panel.key) ? '▾' : '▸'} ${panel.label}`} dimColor={!isOpen(panel.key)} onPress={() => act.toggle(panel.key)} />
          ))}
          <Button key="refresh" plain label="↻" onPress={() => act.refresh()} />
          <Button key="hide" plain label="⌄" onPress={() => act.hide(true)} />
        </Box>
      </Box>

      {view.confirmFull ? (
        <Box key="confirm" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap" width="100%">
          <Text color="error" weight="semibold">
            ⚡ Full access{view.confirmFull === 'all' ? ' in every chat' : ''}: {engine ? LABEL[engine] : 'every tool'} can run any command, delete files and push code, with no undo.
          </Text>
          <Button key="full-yes" variant="primary" label="Turn on" onPress={() => act.allowFull(true)} />
          <Button key="full-no" label="Cancel" onPress={() => act.allowFull(false)} />
        </Box>
      ) : view.blocked && access !== 'full' && target !== 'off' ? (
        <Box key="blocked" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap" width="100%">
          <Text color="warning">⚠ Stopped by {SHORT[access].text}. Commands such as git push need Full access.</Text>
          <Button key="blocked-fix" variant="primary" label="⚡ Allow full access" onPress={() => act.access('full')} />
        </Box>
      ) : null}

      {target !== 'off' && !view.confirmFull ? (
        <Box key="cockpit" flexDirection="row" alignItems="center" justifyContent="space-between" gap="lg" flexWrap="wrap" width="100%">
          <Box key="pickers" flexDirection="row" alignItems="center" gap="md" flexWrap="wrap">
            {engine ? (
              <Select
                key="model"
                label="Model"
                value={pick.model ?? DEFAULT}
                options={options(models)}
                onSelect={value => act.pick(engine, { model: orNull(value), effort: null })}
              />
            ) : null}
            {engine ? (
              <Select
                key="effort"
                label="Effort"
                value={pick.effort ?? DEFAULT}
                options={options(view.efforts)}
                onSelect={value => act.pick(engine, { effort: orNull(value) })}
              />
            ) : null}
            <Select key="access" label="Access" value={access} options={ACCESS} onSelect={value => act.access(value as Access)} />
            <Select key="team" value={settings.team} options={TEAM} onSelect={value => act.team(value as Team)} />
          </Box>
          <Box key="compacting" flexDirection="row" alignItems="center" gap="md" flexWrap="wrap">
            <Select
              key="compactAt"
              label="Auto-compact"
              value={String(settings.compactAt)}
              options={COMPACT_AT.map(n => ({ value: String(n), label: n ? `at ${kilo(n)}` : 'off' }))}
              onSelect={value => act.compactAt(Number(value))}
            />
            {current ? <Button key="compact" variant="primary" label="Compact now" onPress={() => act.compact(current)} /> : null}
            {current ? <Button key="new" label="New chat" onPress={() => act.restart(current)} /> : null}
          </Box>
        </Box>
      ) : null}

      {engine && !tools[engine] ? (
        <Text key="missing" color="warning">
          {LABEL[engine]} is not installed on this computer. Install it, sign in once, then press ↻.
        </Text>
      ) : null}

      {open.length ? (
        <Box key="details" flexDirection="row" justifyContent="space-between" alignItems="flex-start" gap="xl" flexWrap="wrap" width="100%">
          {isOpen('limits') ? (
            <Box key="d-limits" flexDirection="column" gap="xs">
              <Text size="caption" weight="semibold" dimColor>LIMITS</Text>
              {everyone.map(one => {
                const color = toneOf(one.rows)
                return (
                  <Text key={one.name} size="caption" tabular {...(color ? { color } : {})}>
                    {one.name}: {rowsText(one.rows, now)}
                  </Text>
                )
              })}
            </Box>
          ) : null}
          {isOpen('chat') ? (
            <Box key="d-chat" flexDirection="column" gap="xs">
              <Text size="caption" weight="semibold" dimColor>THIS CHAT</Text>
              {chatLines(view).map(line => <Text key={line} size="caption">{line}</Text>)}
            </Box>
          ) : null}
          {isOpen('tools') ? (
            <Box key="d-tools" flexDirection="column" gap="xs">
              <Text size="caption" weight="semibold" dimColor>TOOLS</Text>
              {ENGINES.map(one => (
                <Text key={one} size="caption" {...(tools[one] ? {} : { color: 'warning' })}>
                  {LABEL[one]}: {tools[one] ? `installed · ${view.modelCount[one]} models` : 'not installed'}
                </Text>
              ))}
              <Text size="caption" dimColor>Logos: {Object.keys(icons).join(', ') || 'none found'}</Text>
            </Box>
          ) : null}
          {isOpen('options') ? (
            <Box key="d-options" flexDirection="column" gap="xs" alignItems="flex-start">
              <Text size="caption" weight="semibold" dimColor>OPTIONS</Text>
              <Text size="caption" dimColor>🔒 Read only: answers, changes nothing. ✎ Edit only: edits files, runs no commands. ⚡ Full access: commands and git push.</Text>
              <Button key="bypass" plain label={`${view.bypassAll ? '☑' : '☐'} Full access in every chat (bypass all permissions)`} onPress={() => act.bypassAll()} />
              <Button key="connectors" plain label={`${settings.connectors ? '☑' : '☐'} Let the tool use my Claude connectors (asks every time)`} onPress={() => act.connectors()} />
            </Box>
          ) : null}
        </Box>
      ) : null}
    </Box>
  )
}
