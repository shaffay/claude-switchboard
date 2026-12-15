import type { RenderElement } from 'claude-code'

import { HUES, lineIcon, logo, ring, tile } from './gauge'
import { frame, iconButton, INK, lit, padded, rule } from './glass'
import type { Table } from './glass'
import { claudeName, DEFAULT, gaugesOf, modelsOf, TABS, titleOf } from './view'
import type { BarActions, BarView } from './view'

const MODEL_WIDTH = 168

// What stands beside the tool: its models to pick from, or what answers when there is no choice here.
function model(table: Table, view: BarView, act: BarActions): RenderElement {
  const { Box, Text, Select } = table
  const { target, pick, isLook } = view
  if (target === 'off' || target === 'auto') {
    return <Box key="answers" flexShrink={1} minWidth={0}><Text size="caption" dimColor wrap="truncate-end">{target === 'off' ? claudeName(view.claudeModel) : 'Best tool for each message'}</Text></Box>
  }

  return frame(table, isLook, 'model-frame', (
    <Select
      key="model"
      value={pick.model ?? DEFAULT}
      options={modelsOf(view).map(one => ({ ...one, label: padded(one.label, MODEL_WIDTH) }))}
      onSelect={(value: string) => act.pick(target, { model: value === DEFAULT ? null : value, effort: null })}
    />
  ))
}

// The panel folded into one bar: who answers, on which model, and how full things are.
export function slim(table: Table, view: BarView, act: BarActions, columns: number): RenderElement {
  const { Box, Text, Button, Svg } = table
  const { isLook, target, icons, busy } = view
  const mark = TABS.find(tab => tab.value === target)?.mark ?? 'claude'
  // The model picker needs the title's room.
  const hasTitle = columns >= 84 && (target === 'off' || target === 'auto')

  return lit(table, isLook, 'slim', 'outer', { width: '100%' }, { paddingX: 'xs', paddingY: 0.6 }, (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={1} width="100%">
      <Box key="left" flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
        <Box flexShrink={0}><Svg source={tile(32)} alt="Model Control Center" width={32} height={32} /></Box>
        {hasTitle ? <Box flexShrink={0}><Text size="footnote" weight="semibold" wrap="clip">Model Control Center</Text></Box> : null}
        {hasTitle ? rule(table, isLook, 'one') : null}
        <Box flexShrink={0}>
          <Button key="panel-models" plain label={`Active model: ${titleOf(view)}`} onPress={() => act.toggle('models')}>
            <Box flexDirection="row" alignItems="center" columnGap={0.6}>
              <Svg source={logo(mark, icons[mark], false, false, 28)} alt="" width={28} height={28} />
              <Text size="footnote" weight="medium" wrap="clip">{titleOf(view)}</Text>
              <Svg source={lineIcon('down', 14, isLook ? INK : undefined)} alt="" width={14} height={14} />
            </Box>
          </Button>
        </Box>
        {model(table, view, act)}
      </Box>
      <Box key="right" flexDirection="row" alignItems="center" columnGap={1.4} flexShrink={busy ? 1 : 0} minWidth={0}>
        {busy ? (
          <Box key="busy" flexShrink={1} minWidth={0}><Text size="caption" color="warning" wrap="truncate-end">● {busy}</Text></Box>
        ) : gaugesOf(view).map((gauge, index) => (
          <Box key={gauge.key} flexDirection="row" alignItems="center" columnGap={0.8}>
            <Svg source={ring(gauge.percent, 24, isLook ? HUES[index] : undefined)} alt={`${gauge.label} ${gauge.text}`} width={24} height={24} />
            <Box flexDirection="column">
              <Text size="caption" weight="semibold" tabular wrap="clip">{gauge.text}</Text>
              <Text size="caption" dimColor wrap="clip">{gauge.short}</Text>
            </Box>
          </Box>
        ))}
        {rule(table, isLook, 'two')}
        <Box key="sizes" flexDirection="row" alignItems="center" columnGap={0.6} flexShrink={0}>
          {iconButton(table, isLook, { key: 'expand', label: 'Expand', icon: 'expand', onPress: () => act.size('full') })}
          {iconButton(table, isLook, { key: 'fold', label: 'Hide behind the message box', icon: 'down', onPress: () => act.size('thin') })}
        </Box>
      </Box>
    </Box>
  ))
}
