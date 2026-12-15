import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import { center } from './center'
import { plain } from './plain'
import { slim } from './slim'
import { titleOf } from './view'
import type { BarActions, BarView } from './view'

// The control bar above the message box, in the size the person left it: the whole panel, one
// slim bar, or a thin row. A surface that draws no pictures gets the same controls as text.
export async function bar($: EngineInterface, e: RenderInput, view: BarView, act: BarActions, columns = 88): Promise<RenderElement> {
  const table = $.ui.resolve(e)
  const { Box, Text, Button } = table
  if (view.size === 'thin') {
    // Folded all the way down: one thin row with an arrow in the middle, and the work in progress.
    return (
      <Box flexDirection="row" alignItems="center" justifyContent="center" gap="sm" width="100%">
        <Box width="40%" alignItems="flex-end"><Text size="caption" dimColor>{titleOf(view)}</Text></Box>
        <Button key="show" plain label="⌃ Show" onPress={() => act.size('full')} />
        <Box width="40%">{view.busy ? <Text color="warning" size="caption">● {view.busy}</Text> : null}</Box>
      </Box>
    )
  }
  if (!('Svg' in table)) return plain($, e, view, act, columns)

  // The question before Full access needs the whole panel's room.
  return view.size === 'slim' && !view.confirmFull ? slim(table, view, act, columns) : center($, e, view, act, columns)
}
