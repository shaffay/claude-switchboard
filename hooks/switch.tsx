import type { ClientModule } from 'claude-code'

type Props = { label: string; note: string; isOn: boolean; color: string }

// One clickable on/off row of the Options pop-up. The press goes to the hooks module.
const Switch: ClientModule<Props, { isOver: boolean }> = (props, surface) => {
  const { Box, Text } = surface.elements
  const isOver = surface.state?.isOver ?? false
  surface.onPointer(event => {
    if (event.type === 'enter') surface.setState({ isOver: true })
    if (event.type === 'leave') surface.setState({ isOver: false })
    if (event.type === 'down' && (event.button ?? 'left') === 'left') surface.post('press')
  })

  return (
    <Box flexDirection="row" width="100%" gap={1}>
      <Box width={5}>
        <Text bold color={props.isOn ? props.color : '#8a8f98'}>{props.isOn ? '━━●' : '●━━'}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1}>
        <Text bold={isOver || props.isOn} underline={isOver}>{props.label}</Text>
        <Text dimColor>{props.note}</Text>
      </Box>
      <Text color={props.isOn ? props.color : '#8a8f98'}>{props.isOn ? 'ON' : 'OFF'}</Text>
    </Box>
  )
}

export default Switch
