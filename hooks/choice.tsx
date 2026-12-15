import type { ClientModule } from 'claude-code'

type Props = { label: string; note: string; isChosen: boolean }

// One row of the Active model pop-up. The press goes to the hooks module.
const Choice: ClientModule<Props, { isOver: boolean }> = (props, surface) => {
  const { Box, Text } = surface.elements
  const isOver = surface.state?.isOver ?? false
  surface.onPointer(event => {
    if (event.type === 'enter') surface.setState({ isOver: true })
    if (event.type === 'leave') surface.setState({ isOver: false })
    if (event.type === 'down' && (event.button ?? 'left') === 'left') surface.post('press')
  })

  return (
    <Box flexDirection="row" width="100%" gap={1}>
      <Text bold color={props.isChosen ? '#1fd6ff' : '#8a8f98'}>{props.isChosen ? '●' : '○'}</Text>
      <Box width={14}><Text bold={isOver || props.isChosen} underline={isOver}>{props.label}</Text></Box>
      <Box flexGrow={1}><Text dimColor wrap="truncate-end">{props.note}</Text></Box>
    </Box>
  )
}

export default Choice
