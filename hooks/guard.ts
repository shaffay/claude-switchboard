import type { EngineInterface } from 'claude-code'

import type { Tools, Week } from '../types'

export const DEFAULT_RESERVE = 5

export async function reserve($: EngineInterface): Promise<number> {
  const stored = await $.store.get('reserve')
  return typeof stored === 'number' ? stored : DEFAULT_RESERVE
}

// The weekly window as this chat last saw it, else as any chat last saw it.
export async function week($: EngineInterface): Promise<Week | null> {
  const live = (await $.session.usage()).rateLimits.find(one => one.kind === 'seven_day')
  if (live) {
    const seen = { percent: live.percentUsed, resetsAt: live.resetsAt ?? null }
    await $.store.set('week', seen)
    return seen
  }
  const stored = (await $.store.get('week')) as Week | undefined
  if (!stored?.resetsAt) return null

  return Date.parse(stored.resetsAt) > (await $.clock.now()) ? stored : null
}

// The message to show in place of Claude's answer, or null to let it run.
// With no other tool installed there is nothing to carry on with, so Claude is never held.
export async function held($: EngineInterface): Promise<string | null> {
  const kept = await reserve($)
  if (kept <= 0) return null
  const stored = (await $.store.get('tools')) as { paths?: Tools } | undefined
  if (!stored?.paths || Object.values(stored.paths).every(path => !path)) return null
  const now = await week($)
  if (!now || now.percent < 100 - kept) return null

  return [
    `**Claude is held back:** your week is at ${now.percent}% and the last ${kept}% is reserved.`,
    'Pick Codex, Grok Build or Antigravity in the bar to carry on without Claude,',
    'or type `/reserve use` to let this chat spend the reserve.',
  ].join(' ')
}
