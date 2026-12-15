import type { RenderElement, RenderNode } from 'claude-code'

import { LIT_HEIGHT, lineIcon, litFrame } from './gauge'
import type { IconName, Lit } from './gauge'

// The parts the bar is built from. With the Cockpit look each is dark glass with a lit edge that
// runs from cyan to violet; without it, plain boxes in the app's own colours, for any theme.

// What `$.ui.resolve(e)` hands over; it differs by surface, so the parts take it as it comes.
export type Table = any

export const LIT = '#1fd6ff'
export const INK = '#eef1ff'
const CLEAR = '#00000000'
const THIN = '#34406e'
const FAINT = '#10163199'

export const FRAMES = {
  outer: { edge: ['#19d3ff', '#3a5bff', '#b04dff'], fill: ['#061534', '#070b24', '#150a35'], isBright: true },
  cyan: { edge: ['#1fc8ff', '#1c8fd6', '#1a6fb8'], fill: ['#04395f', '#052b4d', '#06213f'] },
  violet: { edge: ['#9a5cff', '#7a3dff', '#5a35c8'], fill: ['#2c1468', '#24115a', '#1a0d45'] },
  pink: { edge: ['#c93a9a', '#e0409a', '#ff4fa3'], fill: ['#2a1040', '#3d0f3c', '#4a1138'] },
  model: { edge: ['#a35cff', '#6a3dff', '#3f6bff'], fill: ['#24124f', '#1a1450', '#152a86'] },
  main: { edge: ['#5fe9ff', '#5a8bff', '#d58bff'], fill: ['#00c2ff', '#2a5cff', '#a94dff'] },
} as const satisfies Record<string, Lit>

type Pad = { paddingX?: number | string; paddingY?: number | string }

// A lit frame round what it holds. The two pictures are cut to the Box's shape; the empty placed
// Box makes the last part a layer of its own, above them and open to clicks.
export function lit(table: Table, isLook: boolean, key: string, frame: keyof typeof FRAMES, box: Record<string, unknown>, pad: Pad, children: RenderNode): RenderElement {
  const { Box, Svg } = table
  if (!isLook || !Svg) {
    return <Box key={key} flexDirection="column" borderStyle="round" borderDimColor {...pad} {...box}>{children}</Box>
  }

  return (
    <Box key={key} flexDirection="column" overflow="hidden" borderStyle="round" borderColor={CLEAR} backgroundColor="#060a1f" paddingX={0} paddingY={0} {...box}>
      <Box position="absolute" top={0} left={0} width="100%"><Svg source={litFrame(FRAMES[frame], 'top')} alt="" width={4000} height={LIT_HEIGHT} /></Box>
      <Box position="absolute" bottom={0} left={0} width="100%"><Svg source={litFrame(FRAMES[frame], 'bottom')} alt="" width={4000} height={LIT_HEIGHT} /></Box>
      <Box flexDirection="column" justifyContent="center" width="100%" flexGrow={1} {...pad}>
        <Box position="absolute" width={0} />
        {children}
      </Box>
    </Box>
  )
}

// A quiet group: a thin edge and a faint fill.
export function group(table: Table, isLook: boolean, key: string, box: Record<string, unknown>, children: readonly (RenderNode | null)[]): RenderElement {
  const { Box } = table
  const paint = isLook ? { borderColor: '#262f5a', backgroundColor: '#0a0f2a99' } : { borderDimColor: true }

  return <Box key={key} borderStyle="round" {...paint} {...box}>{children}</Box>
}

type Tone = { border: string; fill: string; icon: string }
const TONES: Record<'read' | 'edit' | 'full' | 'plan' | 'plain' | 'on', Tone> = {
  read: { border: '#3f8cff', fill: '#0d1f4d99', icon: '#8fbcff' },
  edit: { border: '#a07bff', fill: '#22155099', icon: '#c9b6ff' },
  full: { border: '#f2c14b', fill: '#1b173099', icon: '#ffce3a' },
  plan: { border: '#7a45e0', fill: '#331a70cc', icon: '#f0e8ff' },
  plain: { border: THIN, fill: FAINT, icon: INK },
  on: { border: LIT, fill: '#0c3a66cc', icon: LIT },
}
export type ToneName = keyof typeof TONES

type Press = { key: string; label: string; text?: string; icon?: IconName; tone?: ToneName; isSmall?: boolean; onPress: () => void }

// A labelled button. `text` is what it shows when that is shorter than its name.
export function pill(table: Table, isLook: boolean, { key, label, text = label, icon, tone = 'plain', isSmall = false, onPress }: Press): RenderElement {
  const { Box, Text, Button, Svg } = table
  if (!Svg) return <Button key={key} label={label} onPress={onPress} />
  const { border, fill, icon: ink } = TONES[tone]
  const paint = isLook ? { borderColor: border, backgroundColor: fill } : tone === 'on' ? { borderColor: 'suggestion' } : { borderColor: 'promptBorder' }

  return (
    <Button key={key} plain label={label} onPress={onPress}>
      <Box flexDirection="row" alignItems="center" columnGap={0.8} paddingX="xs" paddingY={isSmall ? 0.25 : 0.5} borderStyle="round" {...paint}>
        {icon ? <Svg source={lineIcon(icon, 15, isLook ? ink : undefined)} alt="" width={15} height={15} /> : null}
        <Text size="caption" weight="medium" wrap="truncate-end" {...(isLook ? { color: INK } : {})}>{text}</Text>
      </Box>
    </Button>
  )
}

// A tag that is read, not pressed.
export function tag(table: Table, isLook: boolean, key: string, text: string, tone: ToneName, icon?: IconName): RenderElement {
  const { Box, Text, Svg } = table
  const paint = isLook ? { borderColor: TONES[tone].border, backgroundColor: TONES[tone].fill } : { borderDimColor: true }

  return (
    <Box key={key} flexDirection="row" alignItems="center" columnGap={0.6} paddingX="xs" paddingY={icon ? 0.5 : 0} borderStyle="round" flexShrink={0} {...paint}>
      {icon && Svg ? <Svg source={lineIcon(icon, 14, isLook ? TONES[tone].icon : undefined)} alt="" width={14} height={14} /> : null}
      <Text size="caption" weight="medium" {...(isLook ? { color: tone === 'on' ? LIT : INK } : {})}>{text}</Text>
    </Box>
  )
}

// A square button that is an icon alone.
export function iconButton(table: Table, isLook: boolean, { key, label, icon, tone = 'plain', onPress }: Press & { icon: IconName }): RenderElement {
  const { Box, Button, Svg } = table
  const paint = isLook ? { borderColor: TONES[tone].border, backgroundColor: TONES[tone].fill } : tone === 'on' ? { borderColor: 'suggestion' } : { borderColor: 'promptBorder' }

  return (
    <Button key={key} plain label={label} onPress={onPress}>
      <Box paddingX={0.8} paddingY={0.6} borderStyle="round" {...paint}>
        <Svg source={lineIcon(icon, 16, isLook ? TONES[tone].icon : undefined)} alt={label} width={16} height={16} />
      </Box>
    </Button>
  )
}

// The glass round a picker. The control inside is the app's own.
export function frame(table: Table, isLook: boolean, key: string, select: RenderElement): RenderElement {
  const { Box } = table
  const paint = isLook ? { borderColor: '#39457a', backgroundColor: '#141b3acc' } : { borderDimColor: true }

  return <Box key={key} minWidth={0} flexShrink={1} borderStyle="round" paddingX={0} paddingY={0} {...paint}>{select}</Box>
}

// A thin upright line between two parts of a row.
export function rule(table: Table, isLook: boolean, key: string): RenderElement {
  const { Box } = table

  return <Box key={key} width={0.13} height={1.2} alignSelf="center" flexShrink={0} backgroundColor={isLook ? THIN : 'promptBorder'} />
}

// How wide a label is in the app's body text, near enough to fill a picker with.
const widthOf = (text: string) =>
  [...text].reduce((sum, one) => sum + (/[iljtfrI.,:;·|!' ]/.test(one) ? 4.6 : /[mwMW]/.test(one) ? 11.8 : one > ' ' ? 18 : /[A-Z]/.test(one) ? 9.4 : 8), 0)
const SPACE = 3.9
// What the control takes beside its words: its padding, gap and arrow.
const CHROME = 44

// The app sizes a picker to its words. Hard spaces after them make it as wide as its column.
export const padded = (label: string, width: number): string =>
  label + ' '.repeat(Math.max(0, Math.floor((width - CHROME - widthOf(label)) / SPACE)))
