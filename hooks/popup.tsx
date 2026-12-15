import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Limit } from '../types'
import { TABS } from './view'
import type { BarActions, BarView } from './view'
import { BLUE, GREEN, meterLine, toneColor } from './gauge'
import { LIT } from './glass'
import { longest } from './limits'
import { ENGINES, LABEL } from './tools'

export const PANELS = [
  { key: 'limits', label: 'Limits' },
  { key: 'chat', label: 'This chat' },
  { key: 'tools', label: 'Tools' },
  { key: 'options', label: 'Options' },
] as const

const GREY = '#8a8f98'
const WIDEST = 76
const NAME = 13
const KIND = 12
const PERCENT = 6
const NOTE = 17
const kilo = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

// "2d 4h", "3h 10m", "now".
export const left = (when: number | undefined, now: number): string => {
  if (!when) return ''
  const minutes = Math.round((when - now) / 60_000)
  if (minutes <= 0) return 'now'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

type Row = { name: string; kind: string; percent: number | null; note: string; color?: string }

const limitRows = (view: BarView): Row[] => {
  const rows = (name: string, limits: Limit[], empty: string): Row[] =>
    limits.length
      ? limits.map((one, index) => ({
          name: index ? '' : name,
          kind: one.label,
          percent: one.percent,
          note: one.resets ? `resets ${left(one.resets, view.now)}` : '',
        }))
      : [{ name, kind: '', percent: null, note: empty }]
  return [
    ...rows('Claude', view.claude.limits, 'no reading yet'),
    ...ENGINES.flatMap(one =>
      rows(LABEL[one], view.limits[one], !view.tools[one] ? 'not installed' : view.limits.at ? `${kilo(view.weekly[one])} tokens this week · shares no limit yet` : 'reading…')),
  ]
}

const chatRows = (view: BarView): Row[] => {
  const { tokens, window } = view.claude.context
  const most = Math.max(1, ...ENGINES.map(one => view.spend[one].tokens))
  return [
    {
      name: 'Claude',
      kind: 'context',
      percent: tokens && window ? Math.round((100 * tokens) / window) : null,
      note: tokens ? `${kilo(tokens)}${window ? ` of ${kilo(window)}` : ' tokens'}` : 'nothing yet',
    },
    ...ENGINES.map(engine => {
      const one = view.spend[engine]
      if (!one.turns) return { name: LABEL[engine], kind: '', percent: null, note: 'not used in this chat' }
      const now = longest(view.limits, engine)
      const base = one.base?.find(row => row.label === now?.label)
      const moved = now && base ? `+${Math.max(0, now.percent - base.percent)}% ${now.label}` : ''
      return {
        name: LABEL[engine],
        kind: `${one.turns} ${one.turns === 1 ? 'message' : 'messages'}`,
        percent: Math.round((100 * one.tokens) / most),
        note: moved ? `${kilo(one.tokens)} · ${moved}` : `${kilo(one.tokens)} tokens`,
        color: BLUE,
      }
    }),
  ]
}

const toolRows = (view: BarView): Row[] =>
  ENGINES.map(one => {
    const long = longest(view.limits, one)
    if (!view.tools[one]) return { name: LABEL[one], kind: '', percent: null, note: 'not installed', color: GREY }
    return {
      name: LABEL[one],
      kind: `${view.modelCount[one]} ${view.modelCount[one] === 1 ? 'model' : 'models'}`,
      percent: long ? 100 - long.percent : null,
      note: long ? `left this ${long.label}` : 'ready',
      color: long && long.percent >= 92 ? '#F0506E' : long && long.percent >= 75 ? '#F5A524' : GREEN,
    }
  })

const TITLE: Record<string, { name: string; note: string }> = {
  limits: { name: 'Limits', note: 'used so far' },
  chat: { name: 'This chat', note: 'what each tool has used here' },
  tools: { name: 'Tools', note: 'ready on this computer' },
  options: { name: 'Options', note: 'click a row to change it' },
  models: { name: 'Active model', note: 'click who answers this chat' },
}

// The inside of one panel. `act` is given where it is drawn in the bar, which can hold Buttons;
// floating, the switches are Clients, because a floating cell can hold no Button.
export function panel($: EngineInterface, e: RenderInput, view: BarView, key: string, columns: number, act?: BarActions): RenderElement {
  const table = $.ui.resolve(e)
  const { Box, Text } = table
  const inner = Math.max(30, columns)
  const isNarrow = inner < 60
  const bar = Math.max(6, inner - NAME - PERCENT - (isNarrow ? 0 : KIND + NOTE) - 2)
  const rows = key === 'limits' ? limitRows(view) : key === 'chat' ? chatRows(view) : key === 'tools' ? toolRows(view) : []

  return (
    <Box key={`d-${key}`} flexDirection="column" width={inner}>
      <Box key="title" flexDirection="row" justifyContent="space-between" width={inner}>
        <Text bold>{TITLE[key]?.name ?? ''}</Text>
        <Text dimColor>{TITLE[key]?.note ?? ''}</Text>
      </Box>
      <Text key="rule" dimColor>{'─'.repeat(inner)}</Text>
      {rows.map((row, index) => {
        const color = row.color ?? toneColor(row.percent ?? 0)
        const line = meterLine(row.percent ?? 0, bar)
        return (
          <Box key={`row-${index}`} flexDirection="row" width={inner}>
            <Box width={NAME}><Text bold wrap="truncate-end">{row.name}</Text></Box>
            {row.percent === null ? (
              <Text dimColor>{row.kind ? `${row.kind} · ` : ''}{row.note}</Text>
            ) : (
              <Box flexDirection="row">
                {isNarrow ? null : <Box width={KIND}><Text dimColor>{row.kind}</Text></Box>}
                <Text color={color}>{line.filled}</Text>
                <Text color="#8a8f9860">{line.rest}</Text>
                <Box width={PERCENT} justifyContent="flex-end"><Text bold color={color}>{key === 'chat' && row.name !== 'Claude' ? '' : `${row.percent}%`}</Text></Box>
                {isNarrow ? null : <Box width={NOTE + 2} paddingLeft={2}><Text dimColor wrap="truncate-end">{row.note}</Text></Box>}
              </Box>
            )}
          </Box>
        )
      })}
      {key === 'options' ? options(table, view, act) : null}
      {key === 'models' ? models(table, view, act) : null}
    </Box>
  )
}

// Who can answer, with what is known of each: its model here, and how full its long limit is.
function models(table: any, view: BarView, act?: BarActions): RenderElement {
  const { Box, Button, Client } = table
  const noteOf = (target: (typeof TABS)[number]['value']) => {
    if (target === 'off') return 'your Claude plan'
    if (target === 'auto') return 'the best tool for each message'
    if (!view.tools[target]) return 'not installed'
    const long = longest(view.limits, target)
    const plan = view.limits.plans?.[target]
    return [plan, `${view.modelCount[target]} models`, long ? `${long.percent}% of the ${long.label} used` : ''].filter(Boolean).join(' · ')
  }

  return (
    <Box key="targets" flexDirection="column" width="100%">
      {TABS.map(tab => act ? (
        <Button key={`go-${tab.value}`} plain label={`${tab.value === view.target ? '●' : '○'} ${tab.name}: ${noteOf(tab.value)}`} onPress={() => act.choose(tab.value)} />
      ) : (
        <Client key={`go-${tab.value}`} module="./choice.tsx" width="100%" height={1} props={{ label: tab.name, note: noteOf(tab.value), isChosen: tab.value === view.target }} />
      ))}
    </Box>
  )
}

const BYPASS = { label: 'Full access in every chat', note: 'tools run any command without asking' }
const LOOK = { label: 'Cockpit look', note: 'dark neon glass for the bar, the chat and the message box' }
const CONNECTORS = { label: 'Share my Claude connectors, MCPs and skills', note: 'with every tool, without asking; Read only chats can only look' }

function options(table: any, view: BarView, act?: BarActions): RenderElement {
  const { Box, Text, Button, Client } = table
  const isOn = { bypass: view.bypassAll, connectors: view.isShared, look: view.isLook }
  return (
    <Box key="switches" flexDirection="column" width="100%" gap={1}>
      {act ? (
        <Box key="buttons" flexDirection="column" alignItems="flex-start">
          <Button key="bypass" plain label={`${isOn.bypass ? '☑' : '☐'} ${BYPASS.label}`} onPress={() => act.bypassAll()} />
          <Button key="connectors" plain label={`${isOn.connectors ? '☑' : '☐'} ${CONNECTORS.label}`} onPress={() => act.connectors()} />
          <Button key="look" plain label={`${isOn.look ? '☑' : '☐'} ${LOOK.label}`} onPress={() => act.look()} />
        </Box>
      ) : (
        <Box key="clients" flexDirection="column" width="100%" gap={1}>
          <Client key="sw-bypass" module="./switch.tsx" width="100%" height={2} props={{ ...BYPASS, isOn: isOn.bypass, color: '#F0506E' }} />
          <Client key="sw-connectors" module="./switch.tsx" width="100%" height={2} props={{ ...CONNECTORS, isOn: isOn.connectors, color: GREEN }} />
          <Client key="sw-look" module="./switch.tsx" width="100%" height={2} props={{ ...LOOK, isOn: isOn.look, color: BLUE }} />
        </Box>
      )}
      <Text key="skills" dimColor>✓ Your project rules and Claude's notes always go with a chat</Text>
      <Box key="levels" flexDirection="column">
        <Text dimColor>Access levels</Text>
        {[['Read only', 'answers, changes nothing', GREY], ['Edit only', 'edits files, runs no commands', '#F5A524'], ['Full access', 'runs commands and git push', '#F0506E']].map(([name, note, color]) => (
          <Box key={`level-${name}`} flexDirection="row">
            <Box width={NAME + 2}><Text color={color}>● {name}</Text></Box>
            <Text dimColor>{note}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

// The open panel as a card that floats up over the chat, above the button that opened it.
export function popup($: EngineInterface, e: RenderInput, view: BarView, room: { floatColumns: number; maxColumns: number }): RenderElement {
  const { Box } = $.ui.resolve(e)
  const key = view.open[0] ?? 'limits'
  // The message box is centred, so what the gutters leave is its width.
  const prompt = Math.max(36, room.floatColumns - 2 * room.maxColumns)
  const width = Math.min(WIDEST, prompt)
  // The Active model card sits at the left, and the four buttons fill the right half.
  const index = PANELS.findIndex(one => one.key === key)
  const middle = index < 0 ? 0 : 0.5 + (0.5 * (index + 0.5)) / PANELS.length
  const start = Math.min(prompt - width, Math.max(0, Math.round(middle * prompt - width / 2)))

  return (
    <Box width={0}>
      <Box
        key="popup"
        position="absolute"
        anchor="above"
        right={prompt - width - start}
        width={width}
        borderStyle="round"
        borderColor={view.isLook ? LIT : BLUE}
        backgroundColor={view.isLook ? '#0a0e28' : 'inverseText'}
      >
        {/* A see-through tint over the theme's own background lifts the card off the chat, light or dark. */}
        <Box key="tint" flexDirection="column" width="100%" backgroundColor={view.isLook ? '#1a1f5266' : `${BLUE}26`} paddingX={2} paddingY={1}>
          {panel($, e, view, key, width - 6)}
        </Box>
      </Box>
    </Box>
  )
}
