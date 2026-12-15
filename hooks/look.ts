import type { EngineInterface, ThemeSetArgs } from 'claude-code'

import { COCKPIT_COLORS } from './palette'

// The Cockpit look: dark glass with cyan and violet light for the whole chat, the message box included. The engine lets a
// plugin colour the message box, and light what is behind it, but not redraw it.

export const SCENE = 'switchboard-cockpit'
const KEY = 'look'

// A still picture: near black, with cyan low on the left and violet low on the right, so the
// message box in front of them runs from one to the other.
export const COCKPIT_SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="none">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#040c22"/><stop offset=".5" stop-color="#05071a"/><stop offset="1" stop-color="#0c0524"/></linearGradient>
<radialGradient id="cyan" cx=".2" cy="1" r=".5"><stop offset="0" stop-color="#0fb4ff" stop-opacity=".55"/><stop offset=".5" stop-color="#0b5fd0" stop-opacity=".2"/><stop offset="1" stop-color="#0b3fa0" stop-opacity="0"/></radialGradient>
<radialGradient id="violet" cx=".82" cy="1" r=".52"><stop offset="0" stop-color="#9a3dff" stop-opacity=".55"/><stop offset=".5" stop-color="#5a24c8" stop-opacity=".22"/><stop offset="1" stop-color="#3a1490" stop-opacity="0"/></radialGradient>
<radialGradient id="top" cx=".85" cy="0" r=".5"><stop offset="0" stop-color="#5a2bd0" stop-opacity=".2"/><stop offset="1" stop-color="#5a2bd0" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1600" height="1000" fill="url(#sky)"/><rect width="1600" height="1000" fill="url(#top)"/><rect width="1600" height="1000" fill="url(#cyan)"/><rect width="1600" height="1000" fill="url(#violet)"/>
</svg>`

const BASE: ThemeSetArgs = {
  colors: { v: 1, label: 'Switchboard Cockpit', inputs: { dark: COCKPIT_COLORS } },
  backdrop: { scene: SCENE, glass: { blur: 20, tint: '#080b22', opacity: 0.62 } },
  overrideColorScheme: 'dark',
}
const COCKPIT: ThemeSetArgs = {
  ...BASE,
  style: {
    UserMessage: { color: '#f5f5ff', backgroundColor: '#1d1650', borderColor: '#6a45e0', radius: 16 },
  },
}

// On unless the person turned it off under Options.
export async function isLookWanted($: EngineInterface): Promise<boolean> {
  return (await $.store.get(KEY)) !== false
}

// Sets the look, and says whether this app draws it. An older app, the terminal and the editors
// do not, and the bar then keeps the app's own colours.
export async function applyLook($: EngineInterface): Promise<boolean> {
  if (!(await isLookWanted($))) return false
  try {
    return (await $.theme.set(COCKPIT)).isDrawn
  } catch (error) {
    $.ui.log(`Cockpit look without message style: ${String(error)}`)
    return (await $.theme.set(BASE).catch(() => ({ isDrawn: false }))).isDrawn
  }
}

export async function saveLook($: EngineInterface, isOn: boolean): Promise<boolean> {
  await $.store.set(KEY, isOn)
  if (isOn) return applyLook($)
  await $.theme.clear()

  return false
}
