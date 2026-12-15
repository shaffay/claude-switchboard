import type { EngineInterface } from 'claude-code'

import type { Engine, Limit, Limits, Tools, Weekly } from '../types'
import { isWindows } from './tools'

export const NO_LIMITS: Limits = { antigravity: [], codex: [], grok: [], at: 0 }
export const NO_WEEKLY: Weekly = { week: 0, tokens: { antigravity: 0, codex: 0, grok: 0 } }
const STALE_MS = 5 * 60_000

const percent = (value: number) => Math.round(Math.min(100, Math.max(0, value)))
const at = (when: number | undefined) => (when && Number.isFinite(when) ? { resets: when } : {})

// Codex's own report: the weekly window first, then the 5-hour one.
export const codexLimits = (text: string): Limit[] => {
  try {
    const data = JSON.parse(text) as Record<string, { usedPercent?: number; windowDurationMins?: number; resetsAt?: number } | null> | null
    return [data?.secondary, data?.primary].flatMap(one => {
      if (!one || typeof one.usedPercent !== 'number') return []
      return [{ label: (one.windowDurationMins ?? 0) >= 1440 ? 'week' : '5h', percent: percent(one.usedPercent), ...at(one.resetsAt ? one.resetsAt * 1000 : undefined) }]
    })
  } catch {
    return []
  }
}

export const grokLimits = (text: string): Limit[] => {
  try {
    const data = JSON.parse(text) as { period?: string; usedPercent?: number; resetsAt?: string }
    if (typeof data.usedPercent !== 'number') return []
    return [{ label: data.period === 'weekly' ? 'week' : 'month', percent: percent(data.usedPercent), ...at(data.resetsAt ? Date.parse(data.resetsAt) : undefined) }]
  } catch {
    return []
  }
}

// The plan's name, as the tool itself reports it. Antigravity does not say.
const PLAN_NAMES: Record<string, string> = { prolite: 'Pro Lite' }
export const planOf = (text: string): string | undefined => {
  try {
    const data = JSON.parse(text) as { planType?: string; plan?: string } | null
    const name = data?.planType ?? data?.plan
    return typeof name === 'string' && /^[\w ]{2,16}$/.test(name) ? (PLAN_NAMES[name] ?? name[0]!.toUpperCase() + name.slice(1)) : undefined
  } catch {
    return undefined
  }
}

// Switchboard's own count since Monday, for a tool that does not share its limit.
const weekOf = (now: number) => Math.floor((now / 86_400_000 + 3) / 7)

export async function readWeekly($: EngineInterface): Promise<Weekly> {
  const week = weekOf(await $.clock.now())
  const stored = (await $.store.get('weekly')) as Weekly | undefined
  return stored?.week === week ? stored : { ...NO_WEEKLY, week }
}

export async function addWeekly($: EngineInterface, engine: Engine, spent: number): Promise<Weekly> {
  const was = await readWeekly($)
  const now = { ...was, tokens: { ...was.tokens, [engine]: was.tokens[engine] + spent } }
  await $.store.set('weekly', now)
  return now
}

type Bucket = { window?: string; remaining_fraction?: number; reset_time?: string }

// Antigravity reports what is left, per model group. The first group is Gemini's.
export const agyLimits = (text: string): Limit[] => {
  try {
    const data = JSON.parse(text) as { command?: { data?: { groups?: { name?: string; buckets?: Bucket[] }[] } } }
    return (data.command?.data?.groups ?? []).flatMap((group, index) =>
      (group.buckets ?? []).flatMap(bucket => {
        if (typeof bucket.remaining_fraction !== 'number') return []
        const window = bucket.window === 'weekly' ? 'week' : '5h'
        return [{ label: index === 0 ? window : `Claude ${window}`, percent: percent(100 * (1 - bucket.remaining_fraction)), ...at(bucket.reset_time ? Date.parse(bucket.reset_time) : undefined) }]
      }),
    )
  } catch {
    return []
  }
}

async function output($: EngineInterface, argv: string[]) {
  try {
    return (await $.process.run(argv, { timeoutMs: 45_000 })).stdout
  } catch {
    return ''
  }
}

// Shared by every chat, so ten open sessions ask each tool once.
export async function readLimits($: EngineInterface, tools: Tools, force: boolean): Promise<Limits> {
  const stored = (await $.store.get('limits')) as Limits | undefined
  const now = await $.clock.now()
  if (!force && stored && now - stored.at < STALE_MS) return stored
  const python = (await isWindows($)) ? ['python.exe'] : ['/usr/bin/env', 'python3']
  const [codex, grok, antigravity] = await Promise.all([
    tools.codex ? output($, [...python, '-I', `${$.plugin.root}/scripts/codex_limits.py`, tools.codex]) : '',
    tools.grok ? output($, [tools.grok, 'usage', '--json']) : '',
    tools.antigravity ? output($, [tools.antigravity, 'usage', '--json']) : '',
  ])
  const keep = (engine: Engine, found: Limit[]) => (found.length ? found : (stored?.[engine] ?? []))
  const plans = { ...stored?.plans }
  const codexPlan = planOf(codex)
  const grokPlan = planOf(grok)
  const limits: Limits = {
    plans: { ...plans, ...(codexPlan ? { codex: codexPlan } : {}), ...(grokPlan ? { grok: grokPlan } : {}) },
    codex: keep('codex', codexLimits(codex)),
    grok: keep('grok', grokLimits(grok)),
    antigravity: keep('antigravity', agyLimits(antigravity)),
    at: now,
  }
  await $.store.set('limits', limits)

  return limits
}

// The tightest of an engine's own limits (Antigravity's Claude group is separate).
export const used = (limits: Limits, engine: Engine) =>
  Math.max(0, ...limits[engine].filter(one => !one.label.startsWith('Claude')).map(one => one.percent))

// The limit worth a ring: the weekly (or monthly) one, then the 5-hour one.
export const longest = (limits: Limits, engine: Engine) => limits[engine].find(one => one.label === 'week' || one.label === 'month') ?? null
export const shortest = (limits: Limits, engine: Engine) => limits[engine].find(one => one.label === '5h') ?? null
