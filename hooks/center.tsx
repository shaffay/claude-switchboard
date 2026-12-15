import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Access, Team } from '../types'
import { cube, HUES, lineIcon, logo, ring, SPARKLE, tile, toggle } from './gauge'
import type { IconName } from './gauge'
import { FRAMES, group, iconButton, INK, lit, LIT, padded, pill, rule, tag } from './glass'
import type { Table } from './glass'
import { PANELS, panel } from './popup'
import { LABEL } from './tools'
import { ACCESS, accessOf, claudeName, COMPACT_AT, DEFAULT, FULL, gaugesOf, kilo, SHORT, subtitleOf, TABS, TEAM, titleOf } from './view'
import type { BarActions, BarView, Gauge } from './view'

const RING_FRAMES = ['cyan', 'violet', 'pink'] as const satisfies readonly (keyof typeof FRAMES)[]
// What one column of the band measures on screen, and what the panel keeps for its own edges.
const COLUMN = 8
const EDGES = 44
// Each picker's share of its row.
const SHARES = { model: 0.23, effort: 0.17, access: 0.22, team: 0.18, compactAt: 0.2 }

const capital = (word: string) => (word ? word[0]!.toUpperCase() + word.slice(1) : word)

function heading(table: Table, view: BarView, act: BarActions): RenderElement {
  const { Box, Text, Svg } = table
  const { isLook } = view

  return (
    <Box key="heading" flexDirection="row" alignItems="center" gap="sm" width="100%">
      <Svg source={tile(38)} alt="" width={38} height={38} />
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Box flexDirection="row" alignItems="center" gap="xs">
          <Text size="heading" weight="semibold">Model Control Center</Text>
          {tag(table, isLook, 'expanded', '• Expanded', 'on')}
        </Box>
        {/* Work in progress takes this line, so the panel keeps its height. */}
        {view.busy
          ? <Text size="caption" color="warning" wrap="truncate-end">● {view.busy}</Text>
          : <Text size="caption" dimColor wrap="truncate-end">Configure your model, access, limits, and tools in one place.</Text>}
      </Box>
      <Box key="tools" flexDirection="row" alignItems="center" gap="xs" flexShrink={0}>
        {iconButton(table, isLook, { key: 'pin', label: view.isPinned ? 'Unpin: new chats open as you left the last one' : 'Pin: new chats open expanded', icon: 'pin', tone: view.isPinned ? 'on' : 'plain', onPress: () => act.pin() })}
        {iconButton(table, isLook, { key: 'refresh', label: 'Refresh', icon: 'refresh', onPress: () => act.refresh() })}
        {pill(table, isLook, { key: 'compact-claude', label: "Compact Claude's side of this chat", text: 'Compact', icon: 'compact', onPress: () => act.compactClaude() })}
        {iconButton(table, isLook, { key: 'hide', label: 'Collapse', icon: 'up', tone: 'read', onPress: () => act.size('slim') })}
      </Box>
    </Box>
  )
}

function ringCard(table: Table, isLook: boolean, gauge: Gauge, index: number): RenderElement {
  const { Box, Text, Svg } = table
  const isFull = (gauge.percent ?? 0) >= FULL

  return lit(table, isLook, gauge.key, RING_FRAMES[index] ?? 'cyan', { width: '30%', flexGrow: 1, flexShrink: 1 }, { paddingX: 'sm', paddingY: 0.6 }, (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={1} width="100%">
      <Box flexDirection="row" alignItems="center" columnGap={1.2}>
        <Svg source={ring(gauge.percent, 38, isLook ? HUES[index] : undefined)} alt={`${gauge.label} ${gauge.text}`} width={38} height={38} />
        <Box flexDirection="column">
          <Text size="heading" weight="semibold" tabular {...(isFull && !isLook ? { color: 'error' } : {})}>{gauge.text}</Text>
          <Text size="caption" dimColor>{gauge.label}</Text>
        </Box>
      </Box>
      {gauge.more ? (
        <Box flexDirection="row" alignItems="center" columnGap={0.8}>
          {rule(table, isLook, 'half')}
          <Box width={0.2} />
          <Svg source={lineIcon(gauge.isTime ? 'clock' : 'compact', 14, isLook ? '#c4cdf5' : undefined)} alt={gauge.isTime ? 'Resets in' : 'Tokens'} width={14} height={14} />
          <Text size="caption" dimColor tabular>{gauge.more}</Text>
        </Box>
      ) : null}
    </Box>
  ))
}

// The active model, which opens the list of who can answer.
export function activeCard(table: Table, view: BarView, act: BarActions): RenderElement {
  const { Box, Text, Button, Svg } = table
  const { isLook } = view

  return lit(table, isLook, 'active', 'model', { width: '30%', flexShrink: 0 }, {}, (
    <Button key="panel-models" plain label={`Active model: ${titleOf(view)}`} onPress={() => act.toggle('models')}>
      <Box flexDirection="row" alignItems="center" columnGap={1.2} width="100%" paddingX="xs" paddingY={0.35}>
        <Box flexShrink={0}><Svg source={cube(40)} alt="" width={40} height={40} /></Box>
        <Box flexDirection="column" alignItems="flex-start" flexGrow={1} flexShrink={1} minWidth={0}>
          <Text size="caption" dimColor>Active Model</Text>
          <Text size="heading" weight="semibold" wrap="truncate-end">{titleOf(view)}</Text>
          <Text size="caption" dimColor wrap="truncate-end">{subtitleOf(view)}</Text>
        </Box>
        <Box flexShrink={0}><Svg source={lineIcon(view.open.includes('models') ? 'up' : 'down', 16, isLook ? INK : undefined)} alt="" width={16} height={16} /></Box>
      </Box>
    </Button>
  ))
}

function choices(table: Table, view: BarView, act: BarActions, columns: number): RenderElement {
  const { Box, Button, Svg } = table
  const { isLook, target, tools, icons, current } = view
  const access = accessOf(view)
  const plan = current ? view.limits.plans?.[current] : undefined
  const isWide = columns >= 84

  return group(table, isLook, 'choices', { flexDirection: 'row', alignItems: 'center', columnGap: 0.8, flexGrow: 1, flexShrink: 1, paddingX: 'xs', paddingY: 0.4 }, [
    <Box key="logos" flexDirection="row" alignItems="center" columnGap={0.3}>
      {TABS.map(tab => (
        <Button key={`to-${tab.value}`} label={tab.name} plain onPress={() => act.choose(tab.value)}>
          <Svg
            source={logo(tab.mark, icons[tab.mark], tab.mark !== 'claude' && tab.mark !== 'auto' && !tools[tab.mark], tab.value === target, 34, isLook ? LIT : undefined)}
            alt={tab.name}
            width={34}
            height={34}
          />
        </Button>
      ))}
    </Box>,
    rule(table, isLook, 'split'),
    <Box key="rights" flexDirection="row" alignItems="center" justifyContent="flex-end" columnGap={0.8} flexGrow={1} flexShrink={1} minWidth={0}>
      {target === 'off'
        ? tag(table, isLook, 'claude-access', "Claude's own settings", 'read', 'lock')
        : pill(table, isLook, {
            key: 'cycle',
            label: `${SHORT[access].text}${view.bypassAll ? ' • every chat' : ''}`,
            text: `${SHORT[access].text}${view.bypassAll && isWide ? ' • every chat' : ''}`,
            icon: SHORT[access].icon,
            tone: SHORT[access].tone,
            onPress: () => act.cycle(),
          })}
      {plan ? tag(table, isLook, 'plan', plan, 'plan', 'crown') : null}
    </Box>,
  ])
}

type Picker = { key: keyof typeof SHARES; name: string; icon: IconName; value: string; options: { value: string; label: string }[]; onSelect: (value: string) => void }

function pickers(table: Table, view: BarView, act: BarActions, columns: number): RenderElement | null {
  const { Box, Text, Svg, Select } = table
  const { target, pick, models, settings, isLook } = view
  if (target === 'off') return null
  const engine = target === 'auto' ? null : target
  const orNull = (value: string) => (value === DEFAULT ? null : value)
  const named = (values: string[]) => [{ value: DEFAULT, label: 'Default' }, ...values.map(value => ({ value, label: value }))]
  const rows: Picker[] = [
    ...(engine
      ? [
          { key: 'model' as const, name: 'Model', icon: 'chip' as const, value: pick.model ?? DEFAULT, options: named(models), onSelect: (value: string) => act.pick(engine, { model: orNull(value), effort: null }) },
          { key: 'effort' as const, name: 'Effort', icon: 'gauge' as const, value: pick.effort ?? DEFAULT, options: named(view.efforts).map(one => ({ ...one, label: capital(one.label) })), onSelect: (value: string) => act.pick(engine, { effort: orNull(value) }) },
        ]
      : []),
    { key: 'access', name: 'Access', icon: 'bolt', value: accessOf(view), options: ACCESS, onSelect: value => act.access(value as Access) },
    { key: 'team', name: 'Ultra', icon: 'compact', value: settings.team, options: TEAM, onSelect: value => act.team(value as Team) },
    { key: 'compactAt', name: 'Auto-compact', icon: 'compact', value: String(settings.compactAt), options: COMPACT_AT.map(n => ({ value: String(n), label: n ? `at ${kilo(n)}` : 'Off' })), onSelect: value => act.compactAt(Number(value)) },
  ]
  const whole = rows.reduce((sum, row) => sum + SHARES[row.key], 0)
  const room = columns * COLUMN - EDGES - (rows.length - 1) * 10

  return group(table, isLook, 'pickers', { flexDirection: 'row', justifyContent: 'space-between', columnGap: 1.2, rowGap: 0.4, flexWrap: columns < 70 ? 'wrap' : 'nowrap', width: '100%', paddingX: 'sm', paddingY: 0.6 }, rows.map(row => (
    <Box key={`pick-${row.key}`} flexDirection="column" alignItems="flex-start" gap={0.4} flexShrink={1} minWidth={0}>
      <Box flexDirection="row" alignItems="center" columnGap={0.8}>
        <Svg source={lineIcon(row.icon, 14, isLook ? (row.key === 'access' ? '#ffce3a' : '#cfd6ff') : undefined)} alt="" width={14} height={14} />
        <Text size="caption" weight="medium">{row.name}</Text>
      </Box>
      <Box minWidth={0} flexShrink={1} borderStyle="round" paddingX={0} paddingY={0} {...(isLook ? { borderColor: '#39457a', backgroundColor: '#141b3acc' } : { borderDimColor: true })}>
        <Select
          key={row.key}
          value={row.value}
          options={row.options.map(one => ({ ...one, label: padded(one.label, (room * SHARES[row.key]) / whole) }))}
          onSelect={row.onSelect}
        />
      </Box>
    </Box>
  )))
}

function actions(table: Table, view: BarView, act: BarActions, columns: number): RenderElement {
  const { Box, Text, Button, Svg } = table
  const { isLook, current } = view
  const compact = () => (current ? act.compact(current) : act.compactClaude())

  return (
    <Box key="actions" flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={0.9} rowGap={0.6} flexWrap={columns < 84 ? 'wrap' : 'nowrap'} width="100%">
      {isLook ? lit(table, isLook, 'glow', 'main', { flexShrink: 0 }, {}, (
        <Button key="compact" plain label="Compact now" onPress={compact}>
          <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="sm" paddingY={0.6}>
            <Svg source={lineIcon('compact', 16, '#ffffff')} alt="" width={16} height={16} />
            <Text size="footnote" weight="semibold" color="#ffffff">Compact now</Text>
            <Svg source={SPARKLE} alt="" width={16} height={16} />
          </Box>
        </Button>
      )) : <Button key="compact" variant="primary" label="Compact now" onPress={compact} />}
      {current ? pill(table, isLook, { key: 'new', label: 'New chat', icon: 'plus', onPress: () => act.restart(current) }) : null}
      {rule(table, isLook, 'split')}
      <Text size="caption" dimColor>Quick Actions</Text>
      {PANELS.map(one => pill(table, isLook, { key: `panel-${one.key}`, label: one.label, icon: one.key, tone: view.open.includes(one.key) ? 'on' : 'plain', onPress: () => act.toggle(one.key) }))}
    </Box>
  )
}

function footer(table: Table, view: BarView, act: BarActions): RenderElement {
  const { Box, Text, Button, Svg } = table
  const { isLook, place, target } = view
  const part = (key: string, icon: IconName, text: string) => (
    <Box key={key} flexDirection="row" alignItems="center" columnGap={0.8} flexShrink={1} minWidth={0}>
      <Box flexShrink={0}><Svg source={lineIcon(icon, 15, isLook ? '#cfd6ff' : undefined)} alt="" width={15} height={15} /></Box>
      <Text size="caption" wrap="truncate-end">{text}</Text>
    </Box>
  )

  return (
    <Box key="footer" flexDirection="row" alignItems="center" justifyContent="space-between" gap="sm" width="100%">
      <Box flexDirection="row" alignItems="center" columnGap={1.4} flexShrink={1} minWidth={0}>
        {place.project ? part('project', 'folder', place.project) : null}
        {place.project ? rule(table, isLook, 'one') : null}
        {part('where', 'laptop', place.isCloud ? 'Cloud' : 'Local')}
        {place.branch ? rule(table, isLook, 'two') : null}
        {place.branch ? part('branch', 'branch', place.branch) : null}
      </Box>
      <Box flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
        <Text size="caption">{claudeName(view.claudeModel)}</Text>
        {view.claudeEffort ? tag(table, isLook, 'effort', capital(view.claudeEffort), 'plan') : null}
        <Button key="power" plain label={target === 'off' ? 'Send this chat to another tool' : 'Return this chat to Claude'} onPress={() => act.power()}>
          <Svg source={toggle(target !== 'off')} alt={target === 'off' ? 'Claude answers' : `${titleOf(view)} answers`} width={34} height={18} />
        </Button>
      </Box>
    </Box>
  )
}

function notice(table: Table, view: BarView, act: BarActions): RenderElement | null {
  const { Box, Text } = table
  const { target, isLook } = view
  const engine = target === 'off' || target === 'auto' ? null : target
  const access = accessOf(view)
  const row = (key: string, color: string, text: string, buttons: RenderElement[]) => (
    <Box key={key} flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap" width="100%" paddingX="xs">
      <Text color={color} size="caption" weight="medium">{text}</Text>
      {buttons}
    </Box>
  )
  if (view.confirmFull) {
    return row('confirm', 'warning', `⚡ Full access${view.confirmFull === 'all' ? ' in every chat' : ''}: ${engine ? LABEL[engine] : 'every tool'} can run any command, delete files and push code, with no undo.`, [
      pill(table, isLook, { key: 'full-yes', label: 'Turn on', icon: 'bolt', tone: 'full', onPress: () => act.allowFull(true) }),
      pill(table, isLook, { key: 'full-no', label: 'Cancel', onPress: () => act.allowFull(false) }),
    ])
  }
  if (view.blocked && access !== 'full' && target !== 'off') {
    return row('blocked', 'warning', `⚠ Stopped by ${SHORT[access].text}. Commands such as git push need Full access.`, [
      pill(table, isLook, { key: 'blocked-fix', label: 'Allow full access', icon: 'bolt', tone: 'full', onPress: () => act.access('full') }),
    ])
  }
  if (engine && !view.tools[engine]) {
    return row('missing', 'warning', `${LABEL[engine]} is not installed on this computer. Install it, sign in once, then press Refresh.`, [])
  }

  return null
}

// The whole panel: title, rings, who answers, the pickers, actions, and where the chat works.
export function center($: EngineInterface, e: RenderInput, view: BarView, act: BarActions, columns: number): RenderElement {
  const table = $.ui.resolve(e) as Table
  const { Box } = table
  const { isLook, open } = view

  return lit(table, isLook, 'center', 'outer', { width: '100%' }, { paddingX: 'sm', paddingY: 1 }, (
    <Box flexDirection="column" gap={0.8} width="100%">
      {heading(table, view, act)}
      <Box key="rings" flexDirection="row" gap="xs" width="100%">
        {gaugesOf(view).map((gauge, index) => ringCard(table, isLook, gauge, index))}
      </Box>
      <Box key="who" flexDirection="row" alignItems="stretch" gap="xs" width="100%">
        {activeCard(table, view, act)}
        {choices(table, view, act, columns)}
      </Box>
      {notice(table, view, act)}
      {/* The question takes the place of the pickers, so the panel does not grow. */}
      {view.confirmFull ? null : pickers(table, view, act, columns)}
      {actions(table, view, act, columns)}
      <Box key="line" width="100%" height={0.05} backgroundColor={isLook ? '#262f5a' : 'promptBorder'} />
      {footer(table, view, act)}
      {/* Only the desktop app floats the open panel over the chat; elsewhere it is drawn here. */}
      {open[0] && e.surface !== 'desktop' ? (
        <Box key="details" mono width="100%">{panel($, e, view, open[0], Math.min(76, columns), act)}</Box>
      ) : null}
    </Box>
  ))
}
