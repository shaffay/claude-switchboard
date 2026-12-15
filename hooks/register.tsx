import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Access, ChatSettings, Engine, Ids, Meter, Pick, Size, Spend, Target, Team } from '../types'
import { bar } from './bar'
import { codexMeter, loadCatalog, NO_CATALOG, NO_METER } from './catalog'
import { ENGINES, LABEL, command, isStep, liveStep, liveText, parse } from './engines'
import type { Step } from './engines'
import { held, reserve, week } from './guard'
import { environment, HELPER_NOTE, prepare, SERVER, serveBox } from './helper'
import { loadIcons } from './icons'
import { addWeekly, NO_LIMITS, NO_WEEKLY, readLimits, readWeekly, used } from './limits'
import { applyLook, COCKPIT_SCENE, isLookWanted, saveLook, SCENE } from './look'
import { popup } from './popup'
import { digest, project, textsOf } from './project'
import { route } from './router'
import { findTools, NO_TOOLS } from './tools'
import type { BarView } from './view'

const NO_IDS: Ids = { antigravity: null, codex: null, grok: null }
const NO_PICK: Pick = { model: null, effort: null }
const NO_PICKS: Record<Engine, Pick> = { antigravity: NO_PICK, codex: NO_PICK, grok: NO_PICK }
const NO_METERS: Record<Engine, Meter> = { antigravity: NO_METER, codex: NO_METER, grok: NO_METER }
const NO_SUMMARIES: Record<Engine, string | null> = { antigravity: null, codex: null, grok: null }
const NO_SPEND_ONE: Spend = { tokens: 0, turns: 0, base: null }
const NO_SPEND: Record<Engine, Spend> = { antigravity: NO_SPEND_ONE, codex: NO_SPEND_ONE, grok: NO_SPEND_ONE }
const NO_SETTINGS: ChatSettings = {
  access: { antigravity: 'read', codex: 'read', grok: 'read' },
  team: 'solo',
  compactAt: 0,
}

const ids = atom({ plugin: 'switchboard', key: 'ids' } as const, NO_IDS)
const bound = atom({ plugin: 'switchboard', key: 'bound' } as const, null)
const last = atom({ plugin: 'switchboard', key: 'last' } as const, null)
const picks = atom({ plugin: 'switchboard', key: 'picks' } as const, NO_PICKS)
const meters = atom({ plugin: 'switchboard', key: 'meters' } as const, NO_METERS)
const summaries = atom({ plugin: 'switchboard', key: 'summaries' } as const, NO_SUMMARIES)
const spend = atom({ plugin: 'switchboard', key: 'spend' } as const, NO_SPEND)
const settings = atom({ plugin: 'switchboard', key: 'settings' } as const, NO_SETTINGS)
const catalog = atom({ plugin: 'switchboard', key: 'catalog' } as const, NO_CATALOG)
const limits = atom({ plugin: 'switchboard', key: 'limits' } as const, NO_LIMITS)
const weekly = atom({ plugin: 'switchboard', key: 'weekly' } as const, NO_WEEKLY)
const tools = atom({ plugin: 'switchboard', key: 'tools' } as const, NO_TOOLS)
const icons = atom({ plugin: 'switchboard', key: 'icons' } as const, {})
const busy = atom({ plugin: 'switchboard', key: 'busy' } as const, null)
const size = atom({ plugin: 'switchboard', key: 'size' } as const, 'full' as Size)
const isPinned = atom({ plugin: 'switchboard', key: 'isPinned' } as const, false)
const claudeEffort = atom({ plugin: 'switchboard', key: 'claudeEffort' } as const, null)
const exempt = atom({ plugin: 'switchboard', key: 'exempt' } as const, false)
const confirmFull = atom({ plugin: 'switchboard', key: 'confirmFull' } as const, null)
const blocked = atom({ plugin: 'switchboard', key: 'blocked' } as const, false)
const bypassAll = atom({ plugin: 'switchboard', key: 'bypassAll' } as const, false)
const isShared = atom({ plugin: 'switchboard', key: 'isShared' } as const, true)
const told = atom({ plugin: 'switchboard', key: 'told' } as const, NO_IDS)
const isLook = atom({ plugin: 'switchboard', key: 'isLook' } as const, false)
const open = atom({ plugin: 'switchboard', key: 'open' } as const, [] as string[])

// Plugins that draw a usage band of their own above the prompt.
const SAME_RINGS: readonly string[] = ['skins']
const SHORTCUTS = [['ag', 'antigravity'], ['cx', 'codex'], ['gk', 'grok']] as const
// BRIDGE: is the name this opener had before the plugin was called Switchboard.
const OPENER = /^(?:SWITCH|BRIDGE):[ \t]*(antigravity|codex|grok|cursor|auto|claude)\b/im
// The same line may go on with a model and an effort: "SWITCH:antigravity gemini-4-carbon high".
const OPENER_PICK = /^(?:SWITCH|BRIDGE):[ \t]*\w+[ \t]+([a-z0-9][\w.-]*)(?:[ \t]+(low|medium|high|xhigh|max))?[ \t]*$/im
const NO_NOTHING: Meter = NO_METER
// A tool that was stopped by its permissions usually says one of these.
const REFUSED = /(permission|access|approval)\b[^.\n]{0,40}\b(denied|not granted|required|refused)|auto-denied|read[- ]only|not (allowed|permitted) to|(can't|cannot|could not|unable to) (run|execute|write|edit|commit|push)|raise access/i
const NEXT_LEVEL: Record<Access, Access> = { read: 'edit', edit: 'full', full: 'read' }
const SUMMARIZE =
  'Summarize this conversation so it can continue in a new one: the goal, decisions, files touched, what is done and what is next. Under 300 words. Change nothing.'

const toEngine = (word: string): Engine | null => {
  const name = word.trim().toLowerCase()
  if (name === 'agy') return 'antigravity'
  if (name === 'cursor') return 'grok'
  return (
    SHORTCUTS.find(([short]) => short === name)?.[1] ??
    ENGINES.find(engine => engine === name) ??
    null
  )
}

const toTarget = (word: string): Target | null => {
  const name = word.trim().toLowerCase()
  if (name === 'auto') return 'auto'
  if (name === 'off' || name === 'claude') return 'off'
  return toEngine(name)
}

// Every value is kept with the conversation, so it outlives an app restart.
const saveId = async ($: EngineInterface, engine: Engine, id: string | null) =>
  $.state.set({ plugin: 'switchboard', key: 'ids' } as const, { ...(await read($, ids)), [engine]: id }, { lasts: 'transcript' })
const saveBound = async ($: EngineInterface, value: Target) =>
  $.state.set({ plugin: 'switchboard', key: 'bound' } as const, value, { lasts: 'transcript' })
const saveLast = async ($: EngineInterface, value: Engine | null) =>
  $.state.set({ plugin: 'switchboard', key: 'last' } as const, value, { lasts: 'transcript' })
const savePick = async ($: EngineInterface, engine: Engine, change: Partial<Pick>) => {
  const all = await read($, picks)
  await $.state.set({ plugin: 'switchboard', key: 'picks' } as const, { ...all, [engine]: { ...all[engine], ...change } }, { lasts: 'transcript' })
}
const saveSettings = async ($: EngineInterface, change: Partial<ChatSettings>) =>
  $.state.set({ plugin: 'switchboard', key: 'settings' } as const, { ...(await read($, settings)), ...change }, { lasts: 'transcript' })
const saveAccess = async ($: EngineInterface, target: Target, access: Access) => {
  const now = (await read($, settings)).access
  const chosen = ENGINES.filter(engine => target === 'auto' || engine === target)
  await saveSettings($, { access: { ...now, ...Object.fromEntries(chosen.map(engine => [engine, access])) } })
}
const saveSummary = async ($: EngineInterface, engine: Engine, text: string | null) =>
  $.state.set({ plugin: 'switchboard', key: 'summaries' } as const, { ...(await read($, summaries)), [engine]: text }, { lasts: 'transcript' })
const setBusy = async ($: EngineInterface, text: string | null) =>
  $.state.set({ plugin: 'switchboard', key: 'busy' } as const, text)

// The Claude app's connectors, MCP servers and skills go with every chat unless turned off.
const isSharedNow = async ($: EngineInterface) => (await $.store.get('isShared')) !== false

// Full access in every chat, when the person has turned that on.
const isBypassAll = async ($: EngineInterface) => (await $.store.get('bypassAll')) === true
const setBypassAll = async ($: EngineInterface, isOn: boolean) => {
  await $.store.set('bypassAll', isOn)
  await $.state.set({ plugin: 'switchboard', key: 'bypassAll' } as const, isOn)
}
const accessOf = async ($: EngineInterface, engine: Engine): Promise<Access> =>
  (await isBypassAll($)) ? 'full' : (await read($, settings)).access[engine]

// Where this chat goes, or null for Claude. A chat opened with an opener line is
// found again from its history, should the stored value be gone.
const linked = async ($: EngineInterface): Promise<Engine | 'auto' | null> => {
  const stored = await read($, bound)
  if (stored) return stored === 'off' ? null : stored

  const opened = (await $.session.messages())
    .filter(row => row.role === 'user')
    .flatMap(row => OPENER.exec(row.text)?.[1] ?? [])
    .at(-1)
  const target = toTarget(opened ?? '')

  return target === 'off' ? null : target
}

const meterFor = async ($: EngineInterface, engine: Engine, tokens: number | undefined) => {
  const id = (await read($, ids))[engine]
  const meter = engine === 'codex' && id ? await codexMeter($, id) : { ...NO_NOTHING, tokens: tokens ?? null }
  const all = await read($, meters)
  await $.state.set({ plugin: 'switchboard', key: 'meters' } as const, { ...all, [engine]: meter })
}

// What one call cost this chat, and the tool's own limits as they stood before it.
const addSpend = async ($: EngineInterface, engine: Engine, spent: number, before: Spend['base']) => {
  const all = await read($, spend)
  const one = all[engine]
  const base = one.base ?? (before?.length ? before : null)
  await $.state.set({ plugin: 'switchboard', key: 'spend' } as const, { ...all, [engine]: { tokens: one.tokens + spent, turns: one.turns + 1, base } }, { lasts: 'transcript' })
  await $.state.set({ plugin: 'switchboard', key: 'weekly' } as const, await addWeekly($, engine, spent))
}

const toolsNow = async ($: EngineInterface) => {
  const known = await read($, tools)
  if (Object.values(known).some(Boolean)) return known
  const found = await findTools($)
  await $.state.set({ plugin: 'switchboard', key: 'tools' } as const, found)

  return found
}

type SendOptions = { access: Access; effort?: string; fresh?: boolean; onStep?: (line: string) => void; onText?: (text: string) => void }
// `note` is said after the answer, when the Access level may have stopped something.
type Sent = { isError: boolean; text: string; note?: string }

// One piece of a reply: the answer itself, or a line of what the tool is doing meanwhile.
type Piece = { kind: 'text' | 'think'; text: string }

// Lines of progress from tools that are working, handed to the chat while they do.
const makeFeed = () => {
  const pieces: Piece[] = []
  let wake: (() => void) | null = null

  return {
    push: (line: string) => {
      pieces.push({ kind: 'think', text: `${line}\n` })
      wake?.()
    },
    say: (text: string) => {
      pieces.push({ kind: 'text', text })
      wake?.()
    },
    // Hands out progress lines and pieces of the answer until the work is done, then gives its result.
    follow: async function* follow<T>(work: Promise<T>): AsyncGenerator<Piece, T> {
      let isDone = false
      let value: T | undefined
      let failure: unknown
      void work.then(
        found => { value = found; isDone = true; wake?.() },
        error => { failure = error; isDone = true; wake?.() },
      )
      for (;;) {
        for (let piece = pieces.shift(); piece !== undefined; piece = pieces.shift()) yield piece
        if (isDone) break
        await new Promise<void>(resolve => { wake = resolve })
      }
      wake = null
      if (failure !== undefined) throw failure

      return value as T
    },
  }
}

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// One call to one tool. A fresh call is a one-off and leaves the conversation as it was.
const send = async ($: EngineInterface, engine: Engine, prompt: string, options: SendOptions): Promise<Sent> => {
  const bin = (await toolsNow($))[engine]
  if (!bin) {
    return { isError: true, text: `**${LABEL[engine]} is not installed** on this computer. Install it, sign in once, then try again.` }
  }
  const id = options.fresh ? null : (await read($, ids))[engine]
  const pick = (await read($, picks))[engine]
  const before = (await read($, limits))[engine]
  const found = await project($)
  const helper = (await isSharedNow($)) ? await prepare($, engine, bin, found) : null
  // A conversation that began before the connectors were shared hears of them now.
  const isTold = !helper || !id || (await read($, told))[engine] === id
  const argv = command(engine, isTold ? prompt : `${prompt}\n\n(${HELPER_NOTE.join('\n')})`, id, options.access, { model: pick.model, effort: pick.effort ?? options.effort ?? null }, {
    bin,
    project: id ? found : { ...found, texts: await textsOf($, found) },
    extra: helper ? HELPER_NOTE : [],
    helper,
  })
  let stdout = ''
  let stderr = ''
  let unread = ''
  let latest = 'Starting'
  let lastLine = ''
  const began = await $.clock.now()
  const show = async () => setBusy($, `${LABEL[engine]} · ${latest.length > 32 ? latest.slice(0, 31) + "…" : latest} · ${clock((await $.clock.now()) - began)}`)
  const note = (step: Step) => {
    if (step.text === latest) return
    latest = step.text
    const line = `${LABEL[engine]}: ${step.text}`
    if (line !== lastLine) options.onStep?.(line)
    lastLine = line
    void show()
  }
  options.onStep?.(`${LABEL[engine]}: started`)
  const serving = helper ? serveBox($, helper.box, options.access, text => note({ kind: 'tool', text })) : null
  // Text that comes after a step starts a paragraph of its own.
  let hasText = false
  let hasStepped = false
  const write = (written: string) => {
    const text = hasText ? written : written.trimStart()
    if (!text) return
    options.onText?.(hasText && hasStepped ? `\n\n${text}` : text)
    hasText = true
    hasStepped = false
  }
  // The clock in the bar keeps counting even while a tool prints nothing.
  const tick = $.clock.every(1000, () => void show())
  void show()

  try {
    for await (const chunk of $.process.spawn({ argv, env: environment(helper) })) {
      if (chunk.stream === 'stdout') {
        stdout += chunk.text
        unread += chunk.text
        const lines = unread.split('\n')
        unread = lines.pop() ?? ''
        for (const line of lines) {
          const step = liveStep(engine, line)
          if (step) note(step)
          if (isStep(engine, line)) hasStepped = true
          write(liveText(engine, line) ?? '')
        }
      } else stderr = (stderr + chunk.text).slice(-2000)
    }
  } catch (error) {
    return { isError: true, text: `**${LABEL[engine]} could not run:** ${String(error)}` }
  } finally {
    tick.cancel()
    await serving?.close()
  }

  const reply = parse(engine, stdout)
  await addSpend($, engine, reply.spent, before)
  if (!options.fresh) {
    if (reply.id) await saveId($, engine, reply.id)
    if (reply.id && helper) await $.state.set({ plugin: 'switchboard', key: 'told' } as const, { ...(await read($, told)), [engine]: reply.id }, { lasts: 'transcript' })
    await meterFor($, engine, reply.tokens)
  }

  // Without Full access a tool may silently refuse a command, such as git push.
  const refused = options.access !== 'full' && ((reply.isError && !reply.text && !stderr.trim()) || REFUSED.test(reply.isError ? `${reply.text}\n${stderr}` : reply.text))
  await $.state.set({ plugin: 'switchboard', key: 'blocked' } as const, refused)
  const advice = `Access is "${options.access === 'read' ? 'Read only' : 'Edit only (no commands)'}", which may have stopped it. Set Access to Full access in the bar, then send again.`

  if (reply.isError) {
    return { isError: true, text: `**${LABEL[engine]} problem:** ${reply.text || stderr.trim() || (refused ? `Nothing came back. ${advice}` : 'No reply came back.')}` }
  }

  return { isError: false, text: reply.text, ...(refused ? { note: `\n\n> ${advice}` } : {}) }
}

// The conversation turn: carries over what the tool has not seen.
const converse = async ($: EngineInterface, engine: Engine, prompt: string, effort?: string, onStep?: (line: string) => void, onText?: (text: string) => void): Promise<Sent> => {
  const summary = (await read($, summaries))[engine]
  const isNew = !(await read($, ids))[engine] || (await read($, last)) !== engine
  const earlier = summary ? `Summary of our earlier conversation:\n${summary}\n\n` : isNew ? await digest($, prompt) : ''
  const reply = await send($, engine, earlier + prompt, { access: await accessOf($, engine), ...(effort ? { effort } : {}), ...(onStep ? { onStep } : {}), ...(onText ? { onText } : {}) })
  if (!reply.isError) {
    if (summary) await saveSummary($, engine, null)
    await saveLast($, engine)
  }

  return reply
}

// A summary from the old conversation opens a new, much smaller one.
const shrink = async ($: EngineInterface, engine: Engine) => {
  if (!(await read($, ids))[engine]) return `Nothing to compact for ${LABEL[engine]} yet.`
  const reply = await send($, engine, SUMMARIZE, { access: 'read' })
  if (!reply.isError) {
    await saveSummary($, engine, reply.text)
    await saveId($, engine, null)
    await meterFor($, engine, undefined)
  }

  return reply.isError ? reply.text : `Compacted. ${LABEL[engine]} carries a short summary into the next message.`
}

const compact = async ($: EngineInterface, engine: Engine) => {
  if (await read($, busy)) return 'Still working on the last request.'
  await setBusy($, 'Compacting…')
  const note = await shrink($, engine)
  await setBusy($, null)

  return note
}

const restart = async ($: EngineInterface, engine: Engine) => {
  await saveId($, engine, null)
  await saveSummary($, engine, null)
  await saveLast($, null)
  await meterFor($, engine, undefined)
}

const refreshLimits = async ($: EngineInterface, force: boolean) => {
  const found = await readLimits($, await toolsNow($), force)
  await $.state.set({ plugin: 'switchboard', key: 'limits' } as const, found)
  await $.state.set({ plugin: 'switchboard', key: 'weekly' } as const, await readWeekly($))
}

// Finds the tools again, their models and their app icons.
const refreshAll = async ($: EngineInterface, force: boolean) => {
  const found = await findTools($)
  await $.state.set({ plugin: 'switchboard', key: 'tools' } as const, found)
  await $.state.set({ plugin: 'switchboard', key: 'icons' } as const, await loadIcons($))
  await $.state.set({ plugin: 'switchboard', key: 'catalog' } as const, await loadCatalog($, found))
  await refreshLimits($, force)
}

// Picking Full access asks first; any lower level is applied at once and ends a bypass of every chat.
const chooseAccess = async ($: EngineInterface, target: Target, access: Access) => {
  if (access === 'full') return $.state.set({ plugin: 'switchboard', key: 'confirmFull' } as const, 'chat')
  if (await isBypassAll($)) await setBypassAll($, false)
  await $.state.set({ plugin: 'switchboard', key: 'blocked' } as const, false)
  await saveAccess($, target, access)
}

const answerConfirm = async ($: EngineInterface, target: Target, isAllowed: boolean) => {
  const asked = await read($, confirmFull)
  await $.state.set({ plugin: 'switchboard', key: 'confirmFull' } as const, null)
  if (!isAllowed || !asked) return
  if (asked === 'all') await setBypassAll($, true)
  else await saveAccess($, target, 'full')
  await $.state.set({ plugin: 'switchboard', key: 'blocked' } as const, false)
  $.ui.toast('Full access is on. Send your message again.')
}

// What was found on this computer, for when something does not show.
const doctor = async ($: EngineInterface) => {
  const found = await read($, tools)
  const seen = await read($, limits)
  const models = await read($, catalog)
  const rows = ENGINES.map(engine => {
    const figures = seen[engine].map(one => `${one.label} ${one.percent}%`).join(', ')
    return found[engine]
      ? `- ${LABEL[engine]}: ${found[engine]} · ${models[engine].length} models · limits: ${figures || 'not read'}`
      : `- ${LABEL[engine]}: not installed`
  })
  const logos = Object.keys(await read($, icons)).join(', ')

  const shared = (await $.tool.list()).filter(tool => tool.mcp).length
  const sharing = (await isSharedNow($)) ? `${shared} connector and MCP tools, with your skills and notes` : 'off'

  return ['Switchboard found:', ...rows, `- Shared with them (${SERVER}): ${sharing}`, `- App icons read: ${logos || 'none (plain stand-ins are drawn)'}`].join('\n')
}

// The other tools, the one with most room first.
const others = async ($: EngineInterface, engine: Engine) => {
  const now = await read($, limits)
  const ready = await toolsNow($)
  return ENGINES.filter(one => one !== engine && ready[one]).toSorted((a, b) => used(now, a) - used(now, b))
}

// The whole reply to one message, handed over piece by piece as each step ends.
async function* answer($: EngineInterface, target: Engine | 'auto', prompt: string): AsyncGenerator<Piece> {
  const { team, compactAt } = await read($, settings)
  const feed = makeFeed()
  const text = (value: string): Piece => ({ kind: 'text', text: value })
  try {
    if (team === 'council') {
      await setBusy($, 'Asking every tool…')
      const earlier = await digest($, prompt)
      const ready = await toolsNow($)
      const running = ENGINES.filter(engine => ready[engine]).map(engine => ({ engine, reply: send($, engine, earlier + prompt, { access: 'read', fresh: true, onStep: feed.push }) }))
      for (const one of running) {
        const reply = yield* feed.follow(one.reply)
        yield text(`### ${LABEL[one.engine]}\n${reply.text}\n\n`)
      }
      return
    }

    let engine: Engine
    let effort: string | undefined
    if (target === 'auto') {
      const chosen = route(prompt, await read($, limits), await read($, last), await toolsNow($))
      engine = chosen.engine
      effort = chosen.effort
      yield text(`_Auto → ${LABEL[engine]}: ${chosen.why}._\n\n`)
    } else engine = target

    const held = (await read($, meters))[engine].tokens
    if (compactAt && held && held >= compactAt) {
      await setBusy($, `Compacting ${LABEL[engine]} first…`)
      yield text(`_${await shrink($, engine)}_\n\n`)
    }

    const [second] = await others($, engine)
    let task = prompt
    if (team === 'team' && second) {
      const plan = yield* feed.follow(send($, second, `${await digest($, prompt)}Plan this task in short numbered steps. Name the files and the risks. Do not do it.\n\n${prompt}`, { access: 'read', fresh: true, onStep: feed.push }))
      if (!plan.isError) {
        task = `${prompt}\n\nA plan from another assistant (check it, do not trust it blindly):\n${plan.text}`
        yield text(`### Plan by ${LABEL[second]}\n${plan.text}\n\n### ${LABEL[engine]}\n`)
      }
    }

    // The answer shows as it is written, where the tool writes it piece by piece.
    let isWritten = false
    const first = yield* feed.follow(converse($, engine, task, effort, feed.push, piece => {
      isWritten = true
      feed.say(piece)
    }))
    if (first.isError || !isWritten) yield text(`${isWritten ? '\n\n' : ''}${first.text}`)
    if (first.note) yield text(first.note)
    if (first.isError || team === 'solo' || !second) return

    const review = yield* feed.follow(send($, second, `Another assistant was asked:\n${prompt}\n\nIt answered:\n${first.text}\n\nCheck that answer and, if files changed, the changes (git diff). Report real problems only. If there are none, reply with exactly LGTM.`, { access: 'read', fresh: true, onStep: feed.push }))
    yield text(`\n\n### Review by ${LABEL[second]}\n${review.text}`)
    if (review.isError || /^\W*LGTM\W*$/i.test(review.text) || (await accessOf($, engine)) === 'read') return

    const fixed = yield* feed.follow(converse($, engine, `A reviewer reported:\n${review.text}\n\nFix what is valid. Say what you rejected and why.`, effort, feed.push))
    yield text(`\n\n### After review\n${fixed.text}${fixed.note ?? ''}`)
  } finally {
    await setBusy($, null)
    $.clock.after(0, () => void refreshLimits($, true))
  }
}

// Everything the bar and its pop-ups show. Reading it while drawing redraws them when it changes.
async function viewOf($: EngineInterface): Promise<BarView> {
  const stored = await read($, bound)
  const target: Target = stored ?? 'off'
  const current = target === 'off' || target === 'auto' ? await read($, last) : target
  const usage = await $.session.usage()
  const rate = usage.rateLimits
  const week5 = rate.find(one => one.kind === 'five_hour')
  const week7 = rate.find(one => one.kind === 'seven_day')
  const claude = {
    context: { tokens: usage.context.tokens ?? null, window: usage.context.window || null },
    limits: [
      ...(week5 ? [{ label: '5h', percent: Math.round(week5.percentUsed), ...(week5.resetsAt ? { resets: Date.parse(week5.resetsAt) } : {}) }] : []),
      ...(week7 ? [{ label: 'week', percent: Math.round(week7.percentUsed), ...(week7.resetsAt ? { resets: Date.parse(week7.resetsAt) } : {}) }] : []),
    ],
  }
  const all = await read($, catalog)
  const models = current && target !== 'off' ? all[current] : []
  const picked = current && target !== 'off' ? (await read($, picks))[current] : NO_PICK
  const chosen = models.find(one => one.id === picked.model)
  return {
    target,
    current: target === 'off' ? null : current,
    pick: picked,
    meter: current && target !== 'off' ? (await read($, meters))[current] : NO_METER,
    models: models.map(one => one.id),
    efforts: chosen?.efforts ?? [...new Set(models.flatMap(one => one.efforts))],
    modelCount: { antigravity: all.antigravity.length, codex: all.codex.length, grok: all.grok.length },
    settings: await read($, settings),
    limits: await read($, limits),
    weekly: (await read($, weekly)).tokens,
    tools: await read($, tools),
    icons: await read($, icons),
    spend: await read($, spend),
    claude,
    now: await $.clock.now(),
    open: await read($, open),
    busy: await read($, busy),
    size: await read($, size),
    isPinned: await read($, isPinned),
    isShared: await isSharedNow($),
    claudeModel: await $.session.model(),
    claudeEffort: await read($, claudeEffort),
    confirmFull: await read($, confirmFull),
    blocked: await read($, blocked),
    bypassAll: await isBypassAll($),
    isLook: await read($, isLook),
  }
}

const toggleBypass = async ($: EngineInterface) => {
  if (await isBypassAll($)) await setBypassAll($, false)
  else await $.state.set({ plugin: 'switchboard', key: 'confirmFull' } as const, 'all')
}

const toggleShared = async ($: EngineInterface) => {
  const isOn = !(await isSharedNow($))
  await $.store.set('isShared', isOn)
  await $.state.set({ plugin: 'switchboard', key: 'isShared' } as const, isOn)
}

const saveSize = async ($: EngineInterface, value: Size) => {
  await $.store.set('size', value)
  await $.state.set({ plugin: 'switchboard', key: 'size' } as const, value)
}

// A new chat opens as the last one was left, or whole when the panel is pinned.
const restoreSize = async ($: EngineInterface) => {
  const pinned = (await $.store.get('isPinned')) === true
  const stored = await $.store.get('size')
  const was = stored ?? ((await $.store.get('hidden')) === true ? 'thin' : 'full')
  await $.state.set({ plugin: 'switchboard', key: 'isPinned' } as const, pinned)
  await $.state.set({ plugin: 'switchboard', key: 'size' } as const, !pinned && (was === 'slim' || was === 'thin') ? was : 'full')
}

const togglePin = async ($: EngineInterface) => {
  const pinned = !(await read($, isPinned))
  await $.store.set('isPinned', pinned)
  await $.state.set({ plugin: 'switchboard', key: 'isPinned' } as const, pinned)
}

const showLook = async ($: EngineInterface, isOn: boolean) => {
  const isDrawn = await saveLook($, isOn)
  await $.state.set({ plugin: 'switchboard', key: 'isLook' } as const, isDrawn)
  if (isOn && !isDrawn) $.ui.toast('This app does not draw looks. The bar keeps its plain colours.')
}

// Claude's own /compact. It starts in a run of its own, since work a press starts ends with the press.
const compactClaude = ($: EngineInterface) =>
  $.clock.after(1, () => $.command.run({ command: 'compact' }).catch((error: unknown) => $.ui.toast(`Compacting failed: ${String(error)}`)))

export const register: Register = on => {
  // The text of each main-loop turn, held until its first model step.
  const typed = new Map<string, string>()

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'switch',
      description: 'Send this chat to Codex, Grok Build, Antigravity or Auto instead of Claude',
      argumentHint: '[auto | codex | grok | antigravity | claude | read | edit | full | bypass [off] | solo | review | team | council | new | compact | doctor | look [off] | model <id> | effort <level>]',
    })
    await $.command.register({
      name: 'reserve',
      description: 'Keep the last part of your weekly Claude limit back for the other tools',
      argumentHint: '[percent | off | use | stop]',
    })
    for (const [name, engine] of SHORTCUTS) {
      await $.command.register({ name, description: `Ask ${LABEL[engine]} once (does not use Claude)`, argumentHint: '<task>' })
    }
    const opened = await linked($)
    if (opened) await saveBound($, opened)
    await restoreSize($)
    await $.state.set({ plugin: 'switchboard', key: 'isLook' } as const, await applyLook($))
    $.clock.after(0, () => void refreshAll($, false))

    return next(e)
  })

  on('command.run', { command: 'switch' }, async ($, e) => {
    const [word = '', value = ''] = e.args.trim().toLowerCase().split(/\s+/)
    const picked = toTarget(word)
    if (picked) await saveBound($, picked)
    const now = await linked($)
    if (now && (word === 'read' || word === 'edit' || word === 'full')) await saveAccess($, now, word)
    if (word === 'bypass') await setBypassAll($, value !== 'off')
    if (word === 'look') await showLook($, value !== 'off')
    if (word === 'solo' || word === 'review' || word === 'team' || word === 'council') await saveSettings($, { team: word })

    let note = ''
    if (word === 'doctor') {
      await refreshAll($, true)
      note = await doctor($)
    }
    if (now && now !== 'auto' && word === 'new') await restart($, now)
    if (now && now !== 'auto' && word === 'compact') note = await compact($, now)
    if (now && now !== 'auto' && (word === 'model' || word === 'effort')) {
      await savePick($, now, { [word]: value && value !== 'default' ? value : null })
    }
    const { team } = await read($, settings)
    const level = now && now !== 'auto' ? await accessOf($, now) : 'read'

    return {
      text: note || (now === 'auto'
        ? `Auto picks a tool for each message. Ultra: ${team}. /switch claude returns to Claude.`
        : now
          ? `This chat goes to ${LABEL[now]}: access ${level}${(await isBypassAll($)) ? ' (full access in every chat)' : ''}, ultra ${team}. /switch claude returns to Claude.`
          : 'This chat goes to Claude.'),
      isTextDisplayOnly: true,
    }
  })

  on('command.run', { command: 'reserve' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const percent = Number(word.replace('%', ''))
    if (word === 'off') await $.store.set('reserve', 0)
    if (word && Number.isFinite(percent) && percent >= 0 && percent < 100) await $.store.set('reserve', percent)
    if (word === 'use' || word === 'stop') {
      await $.state.set({ plugin: 'switchboard', key: 'exempt' } as const, word === 'use', { lasts: 'transcript' })
    }
    const kept = await reserve($)
    const now = await week($)

    return {
      text: [
        kept ? `Reserve: the last ${kept}% of your week.` : 'Reserve is off.',
        now ? `Week used: ${now.percent}%.` : 'No weekly figure read yet.',
        (await read($, exempt)) ? 'This chat may spend the reserve.' : '',
      ].join(' ').trim(),
      isTextDisplayOnly: true,
    }
  })

  for (const [name, engine] of SHORTCUTS) {
    on('command.run', { command: name }, async ($, e) => ({
      text: e.args.trim() ? await converse($, engine, e.args.trim()).then(done => `${done.text}${done.note ?? ''}`) : `Type your task after /${name}.`,
      isTextDisplayOnly: true,
    }))
  }

  // Keeps the shared weekly figure fresh for chats that have not asked Claude yet.
  on('session.measure', async ($, e, next) => {
    await week($)
    return next(e)
  })

  on('turn.start', async (_, e, next) => {
    if (!e.agentId) {
      typed.set(e.turnId, e.text)
      }

    return next(e)
  })

  // Answering here without next() means no request is sent to Claude.
  on('turn.step', async function* ($, e, next) {
    let target: Engine | 'auto' | null = null
    let text = ''
    let opened: Target | null = null
    let chosen = ''

    // Only a turn's first step chooses who answers: switching while Claude works must not cut it off.
    if (!e.agentId && typed.has(e.turnId)) {
      text = (typed.get(e.turnId) ?? '').trim()
      typed.delete(e.turnId)
      opened = toTarget(OPENER.exec(text)?.[1] ?? '')
      if (opened) await saveBound($, opened)
      const [, model, effort = null] = OPENER_PICK.exec(text) ?? []
      if (model && opened && opened !== 'auto' && opened !== 'off') {
        await savePick($, opened, { model, effort })
        chosen = ` · ${model}${effort ? ` · ${effort}` : ''}`
      }
      target = await linked($)
    }

    if (!target && !opened) {
      const stop = (await read($, exempt)) ? null : await held($)
      if (stop === null) {
        const effort = e.agentId || e.effort === undefined ? null : String(e.effort)
        if (effort && effort !== (await read($, claudeEffort))) await $.state.set({ plugin: 'switchboard', key: 'claudeEffort' } as const, effort)
        // Claude answering means the other tools have not seen what follows.
        if (!e.agentId && (await read($, last))) await saveLast($, null)
        return yield* next(e)
      }
      yield { kind: 'text' as const, index: 0, text: stop }
      yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage: null }
      return { turnId: e.turnId, index: e.index, answer: stop, toolUses: [], stopReason: 'end_turn' as const, usage: null }
    }

    let said = ''
    if (opened) {
      said = `Connected to **${opened === 'auto' ? 'Auto' : opened === 'off' ? 'Claude' : LABEL[opened]}**${chosen}. Type your message here as usual.`
      yield { kind: 'text' as const, index: 0, text: said }
    } else if (!text) {
      said = 'Nothing to send.'
      yield { kind: 'text' as const, index: 0, text: said }
    } else {
      // Each run of progress lines, and each run of answer text, is a block of its own, in order.
      let block = -1
      let kind: Piece['kind'] | null = null
      for await (const piece of answer($, target!, text)) {
        if (piece.kind !== kind) {
          kind = piece.kind
          block += 1
        }
        if (piece.kind === 'text') said += piece.text
        yield piece.kind === 'think'
          ? { kind: 'thinking' as const, index: block, text: piece.text }
          : { kind: 'text' as const, index: block, text: piece.text }
      }
    }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage: null }

    return { turnId: e.turnId, index: e.index, answer: said, toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const view = await viewOf($)
    const { target } = view

    // Other mods draw here too, so theirs stay above the bar.
    const beneath = await next(e)
    const { Box } = $.ui.resolve(e)
    const ours = await bar($, e, view, {
      choose: value => void saveBound($, value),
      pick: (engine, change) => void savePick($, engine, change),
      access: value => void chooseAccess($, target, value),
      cycle: () => void read($, settings).then(now => chooseAccess($, target, NEXT_LEVEL[target === 'auto' || target === 'off' ? now.access.codex : now.access[target]])),
      allowFull: isAllowed => void answerConfirm($, target, isAllowed),
      bypassAll: () => void toggleBypass($),
      team: (team: Team) => void saveSettings($, { team }),
      compactAt: compactAt => void saveSettings($, { compactAt }),
      connectors: () => void toggleShared($),
      look: () => void isLookWanted($).then(was => showLook($, !was)),
      compactClaude: () => void compactClaude($),
      compact: engine => $.clock.after(0, () => void compact($, engine).then(note => $.ui.toast(note))),
      restart: engine => void restart($, engine),
      refresh: () => {
            $.clock.after(0, () => void refreshAll($, true))
      },
      size: value => void saveSize($, value),
      pin: () => void togglePin($),
      toggle: panel =>
        void read($, open).then(was => {
          // One panel at a time keeps the bar short.
          void $.state.set({ plugin: 'switchboard', key: 'open' } as const, was.includes(panel) ? [] : [panel])
          // Opening the limits fetches them fresh.
          if (panel === 'limits' && !was.includes(panel)) $.clock.after(0, () => void refreshLimits($, true))
        }),
    }, e.props.bodyColumns)

    return (
      <Box flexDirection="column">
        {beneath}
        {ours}
      </Box>
    )
  })

  // The skins plugin's usage band shows the same rings, so it steps aside while the bar is open.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if ((await read($, size)) === 'thin') return next(e)

    return next({ ...e, props: { ...e.props, rows: e.props.rows.filter(row => !SAME_RINGS.includes(row.plugin)) } })
  })

  // What the Cockpit look draws behind the chat.
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.props.scene !== SCENE) return next(e)
    const table = $.ui.resolve(e)
    if (!('Svg' in table)) return next(e)
    const { Svg } = table

    return <Svg source={COCKPIT_SCENE} alt="" />
  })

  // The open panel floats up over the chat, so the bar keeps its height and nothing needs scrolling.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const panels = await read($, open)
    if (e.surface !== 'desktop' || !panels.length || (await read($, size)) === 'thin') return next(e)

    return popup($, e, await viewOf($), e.props)
  })

  on('ui.message', async ($, e, next) => {
    if (e.element === 'sw-bypass') await toggleBypass($)
    if (e.element === 'sw-connectors') await toggleShared($)
    const chosen = toTarget(e.element.replace(/^go-/, ''))
    if (e.element.startsWith('go-') && chosen) {
      await saveBound($, chosen)
      await $.state.set({ plugin: 'switchboard', key: 'open' } as const, [])
    }
    if (e.element === 'sw-look') await showLook($, !(await isLookWanted($)))

    return next(e)
  })
}
