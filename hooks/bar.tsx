import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Access, ChatSettings, Engine, Limit, Limits, Meter, Model, Pick, Spend, Target, Team, Tools } from '../types'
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
const ACCESS = [
  { value: 'read', label: 'Read only' },
  { value: 'edit', label: 'Edit files' },
  { value: 'full', label: 'Full access' },
]
const TEAM = [
  { value: 'solo', label: 'Off' },
  { value: 'review', label: 'Build + review' },
  { value: 'team', label: 'Plan + build + review' },
  { value: 'council', label: 'Ask all three' },
]
const COMPACT_AT = [0, 50_000, 100_000, 200_000, 400_000]

export type BarView = {
  target: Target
  // The tool whose model and context are shown; for Auto, the one that answered last.
  current: Engine | null
  pick: Pick
  meter: Meter
  models: Model[]
  settings: ChatSettings
  limits: Limits
  tools: Tools
  icons: Record<string, string>
  spend: Record<Engine, Spend>
  claude: { context: Meter; limits: Limit[] }
  busy: string | null
  confirmFull: boolean
  isSmall: boolean
}

export type BarActions = {
  choose: (target: Target) => void
  pick: (engine: Engine, change: { model?: string | null; effort?: string | null }) => void
  access: (access: Access) => void
  allowFull: (isAllowed: boolean) => void
  team: (team: Team) => void
  compactAt: (tokens: number) => void
  connectors: () => void
  compact: (engine: Engine) => void
  restart: (engine: Engine) => void
  refresh: () => void
  resize: () => void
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
  if (!meter.tokens) return ofPercent('context', 'Context', window ? 0 : null)
  if (!window) return { key: 'context', label: 'Context', percent: null, text: kilo(meter.tokens) }

  return { ...ofPercent('context', `Context · ${kilo(meter.tokens)}`, Math.round((100 * meter.tokens) / window)) }
}

const gaugesOf = (view: BarView): Gauge[] => {
  const { target, current, limits, claude, meter, settings } = view
  if (target === 'off') {
    const rows = claude.limits
    return [
      contextGauge(claude.context, null),
      ofPercent('session', 'Session', rows.find(one => one.label === '5h')?.percent ?? null),
      ofPercent('week', 'Week', rows.find(one => one.label === 'week')?.percent ?? null),
    ]
  }
  if (current) {
    const long = longest(limits, current)
    return [
      contextGauge(meter, settings.compactAt || null),
      ofPercent('session', 'Session', shortest(limits, current)?.percent ?? null),
      ofPercent('week', long?.label === 'month' ? 'Month' : 'Week', long?.percent ?? null),
    ]
  }

  // Auto, before any tool has answered: each tool's own long limit.
  return ENGINES.map(engine => {
    const long = longest(limits, engine)
    return ofPercent(engine, `${LABEL[engine]} ${long?.label ?? 'week'}`, long?.percent ?? null)
  })
}

// What this chat has used of each tool, with how far that moved the tool's own limit.
const chatLine = (view: BarView): string => {
  if (view.target === 'off') {
    const { tokens } = view.claude.context
    return tokens ? `This chat on Claude: ${kilo(tokens)} tokens in context.` : 'This chat has not used Claude yet.'
  }
  const parts = ENGINES.flatMap(engine => {
    const one = view.spend[engine]
    if (!one.turns) return []
    const now = longest(view.limits, engine)
    const base = one.base?.find(row => row.label === now?.label)
    const moved = now && base ? ` · ${now.label} +${Math.max(0, now.percent - base.percent)}%` : ''
    return [`${LABEL[engine]} ${one.turns} ${one.turns === 1 ? 'message' : 'messages'} · ${kilo(one.tokens)} tokens${moved}`]
  })

  return parts.length ? `This chat: ${parts.join('   |   ')}` : 'This chat has not used the other tools yet.'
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
  const { target, current, pick, models, settings, limits, tools, icons, busy, isSmall } = view
  const engine = target === 'off' || target === 'auto' ? null : target
  const chosen = models.find(one => one.id === pick.model)
  const efforts = chosen?.efforts ?? [...new Set(models.flatMap(one => one.efforts))]
  const options = (values: string[]) => [DEFAULT, ...values].map(value => ({ value, label: value }))
  const orNull = (value: string) => (value === DEFAULT ? null : value)
  const access = engine ? settings.access[engine] : settings.access.codex
  const gauges = gaugesOf(view)

  const title = target === 'off' ? 'Claude' : target === 'auto' ? 'Auto' : LABEL[target]
  const subtitle =
    target === 'off'
      ? 'Model and effort: use the pickers under the text box'
      : target === 'auto'
        ? 'Picks the best tool for each message'
        : `${pick.model ?? 'default model'}${pick.effort ? ` · ${pick.effort}` : ''}`

  const missing = engine && !tools[engine]
  const everyone: { name: string; rows: Limit[] }[] = [
    { name: 'Claude', rows: view.claude.limits },
    ...ENGINES.map(one => ({ name: LABEL[one], rows: limits[one] })),
  ]

  return (
    <Box flexDirection="column" gap="md" padding="md" borderStyle="round" borderDimColor>
      <Box key="tabs" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap">
        {TABS.map(tab => (
          <Button
            key={`to-${tab.value}`}
            label={tab.name}
            variant={tab.value === target ? 'primary' : 'secondary'}
            onPress={() => act.choose(tab.value)}
          >
            {Svg ? (
              <Svg
                source={logo(tab.mark, icons[tab.mark], tab.mark !== 'claude' && tab.mark !== 'auto' && !tools[tab.mark])}
                alt={tab.name}
                width={26}
                height={26}
              />
            ) : tab.name}
          </Button>
        ))}
        <Box key="who" flexDirection="column" marginLeft="sm">
          <Text weight="semibold">{title}</Text>
          <Text size="caption" dimColor>{subtitle}</Text>
        </Box>
        <Box key="space" flexGrow={1} />
        {busy ? <Text color="warning">● {busy}</Text> : null}
        <Button key="resize" plain dimColor label={isSmall ? 'Show more' : 'Show less'} onPress={() => act.resize()} />
      </Box>

      {missing ? (
        <Text key="missing" color="warning">
          {LABEL[engine]} is not installed on this computer. Install it, sign in once, then press Refresh.
        </Text>
      ) : null}

      {!isSmall ? (
        <Box key="gauges" flexDirection="row" alignItems="center" gap="xl" flexWrap="wrap">
          {gauges.map(gauge => (
            <Box key={gauge.key} flexDirection="row" alignItems="center" gap="sm">
              {Svg ? <Svg source={ring(gauge.percent)} alt={`${gauge.label} ${gauge.text}`} width={38} height={38} /> : null}
              <Box flexDirection="column">
                <Text weight="semibold" size="heading" tabular>{gauge.text}</Text>
                <Text size="caption" dimColor>{gauge.label}</Text>
              </Box>
            </Box>
          ))}
        </Box>
      ) : null}

      {!isSmall && target !== 'off' ? (
        <Box key="controls" flexDirection="row" alignItems="center" gap="lg" flexWrap="wrap">
          {engine ? (
            <Select
              key="model"
              label="Model"
              value={pick.model ?? DEFAULT}
              options={options(models.map(one => one.id))}
              onSelect={value => act.pick(engine, { model: orNull(value), effort: null })}
            />
          ) : null}
          {engine ? (
            <Select
              key="effort"
              label="Effort"
              value={pick.effort ?? DEFAULT}
              options={options(efforts)}
              onSelect={value => act.pick(engine, { effort: orNull(value) })}
            />
          ) : null}
          <Select key="access" label="Access" value={access} options={ACCESS} onSelect={value => act.access(value as Access)} />
          <Select key="team" label="Ultra" value={settings.team} options={TEAM} onSelect={value => act.team(value as Team)} />
          <Select
            key="compactAt"
            label="Auto-compact"
            value={String(settings.compactAt)}
            options={COMPACT_AT.map(n => ({ value: String(n), label: n ? `at ${kilo(n)}` : 'off' }))}
            onSelect={value => act.compactAt(Number(value))}
          />
        </Box>
      ) : null}

      {!isSmall && target !== 'off' ? (
        <Box key="actions" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap">
          {current ? <Button key="compact" variant="primary" label="Compact" onPress={() => act.compact(current)} /> : null}
          {current ? <Button key="new" label="New chat" onPress={() => act.restart(current)} /> : null}
          <Button key="connectors" label={settings.connectors ? 'Connectors: ask me' : 'Connectors: off'} onPress={() => act.connectors()} />
        </Box>
      ) : null}

      {view.confirmFull ? (
        <Box key="confirm" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap">
          <Text color="error">
            Full access lets {engine ? LABEL[engine] : 'every tool'} run any command on this computer without asking, including
            deleting files. There is no undo.
          </Text>
          <Button key="full-yes" label="Turn on" onPress={() => act.allowFull(true)} />
          <Button key="full-no" label="Cancel" variant="primary" onPress={() => act.allowFull(false)} />
        </Box>
      ) : null}

      {!isSmall ? (
        <Box key="foot" flexDirection="column" gap="xs">
          <Text key="chat" size="caption">{chatLine(view)}</Text>
          <Box key="all" flexDirection="row" alignItems="center" gap="lg" flexWrap="wrap">
            {everyone.map(one => {
              const color = toneOf(one.rows)
              return (
                <Text key={one.name} size="caption" tabular {...(color ? { color } : { dimColor: true })}>
                  {one.name} {one.rows.length ? one.rows.map(row => `${row.label} ${row.percent}%`).join(' · ') : '–'}
                </Text>
              )
            })}
            <Button key="refresh" plain dimColor label="Refresh" onPress={() => act.refresh()} />
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}
