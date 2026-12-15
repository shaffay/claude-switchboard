import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Access, Team } from '../types'
import { PANELS, panel } from './popup'
import { LABEL } from './tools'
import { ACCESS, accessOf, COMPACT_AT, DEFAULT, gaugesOf, kilo, SHORT, subtitleOf, TABS, TEAM, titleOf } from './view'
import type { BarActions, BarView } from './view'

// The same controls for a surface that draws no pictures, such as the terminal.
export function plain($: EngineInterface, e: RenderInput, view: BarView, act: BarActions, columns: number): RenderElement {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const { target, current, pick, models, settings, tools, open, busy } = view
  const engine = target === 'off' || target === 'auto' ? null : target
  const access = accessOf(view)
  const options = (values: string[]) => [DEFAULT, ...values].map(value => ({ value, label: value }))
  const orNull = (value: string) => (value === DEFAULT ? null : value)

  return (
    <Box flexDirection="column" paddingX="sm" width="100%" borderStyle="round" borderDimColor>
      <Box key="who" flexDirection="row" alignItems="center" gap="xs" flexWrap="wrap">
        {TABS.map(tab => <Button key={`to-${tab.value}`} plain label={tab.value === target ? `● ${tab.name}` : tab.name} onPress={() => act.choose(tab.value)} />)}
        {target !== 'off' ? <Button key="cycle" label={`${SHORT[access].text}${view.bypassAll ? ' · every chat' : ''}`} onPress={() => act.cycle()} /> : null}
        <Button key="refresh" plain label="↻" onPress={() => act.refresh()} />
        <Button key="hide" plain label="⌄" onPress={() => act.size('thin')} />
      </Box>
      <Box key="rings" flexDirection="row" gap="md" flexWrap="wrap">
        <Text><Text bold>{titleOf(view)}</Text> <Text dimColor>{subtitleOf(view)}</Text></Text>
        {gaugesOf(view).map(gauge => <Text key={gauge.key}>{gauge.label} <Text bold>{gauge.text}</Text></Text>)}
        {busy ? <Text color="warning">● {busy}</Text> : null}
      </Box>
      {view.confirmFull ? (
        <Box key="confirm" flexDirection="row" gap="sm" flexWrap="wrap">
          <Text color="error">⚡ Full access{view.confirmFull === 'all' ? ' in every chat' : ''}: {engine ? LABEL[engine] : 'every tool'} can run any command, delete files and push code, with no undo.</Text>
          <Button key="full-yes" variant="primary" label="Turn on" onPress={() => act.allowFull(true)} />
          <Button key="full-no" label="Cancel" onPress={() => act.allowFull(false)} />
        </Box>
      ) : view.blocked && access !== 'full' && target !== 'off' ? (
        <Box key="blocked" flexDirection="row" gap="sm" flexWrap="wrap">
          <Text color="warning">⚠ Stopped by {SHORT[access].text}. Commands such as git push need Full access.</Text>
          <Button key="blocked-fix" variant="primary" label="Allow full access" onPress={() => act.access('full')} />
        </Box>
      ) : null}
      {target !== 'off' && !view.confirmFull ? (
        <Box key="cockpit" flexDirection="row" alignItems="center" gap="sm" flexWrap="wrap">
          {engine ? <Select key="model" label="Model" value={pick.model ?? DEFAULT} options={options(models)} onSelect={value => act.pick(engine, { model: orNull(value), effort: null })} /> : null}
          {engine ? <Select key="effort" label="Effort" value={pick.effort ?? DEFAULT} options={options(view.efforts)} onSelect={value => act.pick(engine, { effort: orNull(value) })} /> : null}
          <Select key="access" label="Access" value={access} options={ACCESS} onSelect={value => act.access(value as Access)} />
          <Select key="team" label="Ultra" value={settings.team} options={TEAM} onSelect={value => act.team(value as Team)} />
          <Select key="compactAt" label="Auto-compact" value={String(settings.compactAt)} options={COMPACT_AT.map(n => ({ value: String(n), label: n ? `at ${kilo(n)}` : 'off' }))} onSelect={value => act.compactAt(Number(value))} />
          {current ? <Button key="compact" variant="primary" label="Compact now" onPress={() => act.compact(current)} /> : null}
          {current ? <Button key="new" label="New chat" onPress={() => act.restart(current)} /> : null}
        </Box>
      ) : null}
      {engine && !tools[engine] ? <Text key="missing" color="warning">{LABEL[engine]} is not installed on this computer. Install it, sign in once, then press ↻.</Text> : null}
      <Box key="panels" flexDirection="row" gap="xs" flexWrap="wrap">
        {PANELS.map(one => <Button key={`panel-${one.key}`} variant={open.includes(one.key) ? 'primary' : 'secondary'} label={one.label} onPress={() => act.toggle(one.key)} />)}
      </Box>
      {open[0] && e.surface !== 'desktop' ? <Box key="details" width="100%">{panel($, e, view, open[0], Math.min(76, columns), act)}</Box> : null}
    </Box>
  )
}
