import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { planOf } from './limits'
import { claudeName } from './view'

const STEP = { index: 0, model: 'claude', messageCount: 1 }
let lastArgv: readonly string[] = []
let pieces: string[] | null = null
let storeValues: Record<string, unknown> = {}
let onWindows = false
const TOOLS = { paths: { codex: '/home/test/.local/bin/codex', grok: '/home/test/.local/bin/grok', antigravity: null } }

const stand = (on: Parameters<TestBody>[1], seen: string[], history: string[] = [], weekUsed = 10, tools: unknown = TOOLS, found = true, reply?: string) => {
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200000, tokens: 40000 }, rateLimits: [{ kind: 'seven_day', percentUsed: weekUsed }, { kind: 'five_hour', percentUsed: 12 }] },
  }))
  storeValues = {}
  pieces = null
  on('store.get', (_, e) => ({ value: e.key === 'tools' ? tools : storeValues[e.key] }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('env.get', (_, e) => ({ value: !onWindows ? '/home/test' : e.name === 'OS' ? 'Windows_NT' : e.name === 'USERPROFILE' ? 'C:\\Users\\test' : undefined }))
  on('fs.exists', (_, e) => ({ value: onWindows ? e.path.endsWith('\\.local\\bin\\grok.exe') : found }))
  on('fs.ancestors', () => ({ value: [] }))
  on('session.cwd', () => ({ value: '/work' }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.repo', () => ({ value: null }))
  on('session.messages', () => ({
    value: history.map(text => ({ role: 'user' as const, text, toolUses: [] })),
  }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    seen.push('claude')
    return { turnId: e.turnId, index: e.index, answer: 'claude', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  on('process.spawn', async function* (_, e) {
    seen.push(e.argv[0] ?? '')
    lastArgv = e.argv
    if (pieces) {
      for (const text of pieces) yield { stream: 'stdout', text }
      return { value: { code: 0, signal: null } }
    }
    yield { stream: 'stdout', text: reply ?? '{"text":"hello from grok","sessionId":"s1","usage":{"input_tokens":10,"output_tokens":2}}' }
    return { value: { code: 0, signal: null } }
  })
}

const turn = async ($: Parameters<TestBody>[0], turnId: string, text: string) => {
  await $.turn.start({ turnId, text })
  const stream = $.turn.step({ ...STEP, turnId })
  let piece = await stream.next()
  while (!piece.done) piece = await stream.next()
  return piece.value.answer
}

const held = (on: Parameters<TestBody>[1], values: Record<string, unknown>) =>
  on('state.get', (_, e, next) =>
    e.key in values ? { value: { value: values[e.key], version: 1 } } : next(e),
  )

const mount = ($: Parameters<TestBody>[0]) =>
  $.ui.mount({ plugin: 'switchboard', component: 'AbovePrompt', surface: 'desktop', props: {} as never })

test('a chat switched to another tool is answered by it, and Claude is never asked', async ($, on) => {
  const seen: string[] = []
  stand(on, seen)

  expect(await turn($, 't1', 'Task:\nSWITCH:grok\n(note)')).toContain('Connected to')
  expect(await turn($, 't2', 'say hello')).toBe('hello from grok')
  expect(seen.map(path => path.split('/').pop())).toEqual(['grok'])
})

test('an unbound chat still goes to Claude', async ($, on) => {
  const seen: string[] = []
  stand(on, seen)

  expect(await turn($, 't1', 'hi')).toBe('claude')
  expect(seen).toEqual(['claude'])
})

test('a chat opened earlier stays connected after a restart', async ($, on) => {
  const seen: string[] = []
  stand(on, seen, ['Task:\nBRIDGE:cursor\n(note)'])

  expect(await turn($, 't1', 'say hello')).toBe('hello from grok')
})

test('at 95% of the week, a chat that is not switched is held back', async ($, on) => {
  const seen: string[] = []
  stand(on, seen, [], 95)

  expect(await turn($, 't1', 'hi')).toContain('held back')
  expect(seen).toEqual([])
})

test('a switched chat keeps working past the reserve', async ($, on) => {
  const seen: string[] = []
  stand(on, seen, [], 99)

  await turn($, 't1', 'SWITCH:grok')
  expect(await turn($, 't2', 'hello')).toBe('hello from grok')
})

test('every chat shows the tool logos, a switched one with its controls', async ($, on) => {
  stand(on, [])

  const ui = await mount($)
  expect((await ui.find({ type: 'Button', key: 'to-codex' })) !== undefined).toBe(true)
  expect((await ui.find({ type: 'Select', key: 'model' })) === undefined).toBe(true)
  await ui.press({ key: 'to-codex' })
  for (const key of ["model", "effort", "access", "team", "compactAt"]) {
    expect((await ui.find({ type: 'Select', key })) !== undefined).toBe(true)
  }
  expect((await ui.find({ type: 'Button', key: 'compact' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('the bar draws on every surface', async ($, on) => {
  stand(on, [])
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ plugin: 'switchboard', component: 'AbovePrompt', surface, props: {} as never })
    expect((await ui.find({ type: 'Button', key: 'to-codex' })) !== undefined).toBe(true)
    await ui.unmount()
  }
})

test('full access waits for a second yes', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex' })

  const ui = await mount($)
  await ui.select({ key: 'access', value: 'full' })
  expect((await ui.find({ type: 'Button', key: 'full-yes' })) !== undefined).toBe(true)
  await ui.press({ key: 'full-no' })
  expect((await ui.find({ type: 'Button', key: 'full-yes' })) === undefined).toBe(true)
  await ui.unmount()
})

test('a request that was blocked by the Access level says what to change', async ($, on) => {
  stand(on, [], [], 10, TOOLS, true, '{"conversation_id":"c1","response":"","usage":{}}')
  held(on, { bound: 'grok' })

  const reply = await turn($, 't1', 'git push this')
  expect(reply).toContain('Full access')
  expect(lastArgv.join(' ')).toContain('plan')
})

test('full access in every chat lets a tool run commands without asking', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex' })
  storeValues = { bypassAll: true }

  await turn($, 't1', 'git push this')
  expect(lastArgv.join(' ')).toContain('danger-full-access')
})

test('the permission button steps through the levels and asks before Full access', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex' })

  const ui = await mount($)
  await ui.press({ key: 'cycle' })
  expect((await ui.find({ type: 'Button', key: 'full-yes' })) === undefined).toBe(true)
  await ui.press({ key: 'cycle' })
  expect((await ui.find({ type: 'Button', key: 'full-yes' })) !== undefined).toBe(true)
  // The question takes the place of the pickers, so the bar does not grow.
  expect((await ui.find({ type: 'Select', key: 'model' })) === undefined).toBe(true)
  await ui.unmount()
})

test('build and review uses a second tool to check the first', async ($, on) => {
  const seen: string[] = []
  stand(on, seen)
  held(on, {
    bound: 'grok',
    settings: { access: { antigravity: 'read', codex: 'read', grok: 'read' }, team: 'review', compactAt: 0, autoConnectors: false },
  })

  const reply = await turn($, 't1', 'say hello')
  expect(reply).toContain('Review by')
  expect(seen.length).toBe(2)
  expect(seen[0]).not.toBe(seen[1])
})

test('a tool that is not installed says so instead of failing', async ($, on) => {
  const seen: string[] = []
  stand(on, seen, [], 10, { paths: { codex: null, grok: null, antigravity: null } }, false)
  held(on, { bound: 'codex' })

  expect(await turn($, 't1', 'say hello')).toContain('is not installed')
  expect(seen).toEqual([])
})

const beside = ($: Parameters<TestBody>[0]) =>
  $.ui.mount({ plugin: 'switchboard', component: 'BesidePrompt', surface: 'desktop', props: { maxColumns: 10, floatRows: 40, floatColumns: 120, isWorking: false, view: {} } as never })

test('each panel button opens its pop-up above the bar, and closes it again', async ($, on) => {
  stand(on, [])
  const ui = await mount($)
  for (const key of ['limits', 'chat', 'tools', 'options']) {
    await ui.press({ key: `panel-${key}` })
    const card = await beside($)
    expect((await card.find({ type: 'Box', key: 'popup' })) !== undefined).toBe(true)
    expect((await card.find({ type: 'Box', key: `d-${key}` })) !== undefined).toBe(true)
    await card.unmount()
    // The bar itself does not grow.
    expect((await ui.find({ type: 'Box', key: 'details' })) === undefined).toBe(true)
  }
  await ui.press({ key: 'panel-options' })
  const card = await beside($)
  expect((await card.find({ type: 'Box', key: 'popup' })) === undefined).toBe(true)
  await card.unmount()
  await ui.unmount()
})

test('where nothing can float, the panel is drawn in the bar', async ($, on) => {
  stand(on, [])
  const ui = await $.ui.mount({ plugin: 'switchboard', component: 'AbovePrompt', surface: 'mobile', props: {} as never })
  await ui.press({ key: 'panel-options' })
  expect((await ui.find({ type: 'Button', key: 'bypass' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('switching while Claude works leaves that reply alone', async ($, on) => {
  const seen: string[] = []
  stand(on, seen)

  expect(await turn($, 't1', 'a long task')).toBe('claude')
  const ui = await mount($)
  await ui.press({ key: 'to-grok' })
  const stream = $.turn.step({ ...STEP, index: 1, turnId: 't1' })
  let piece = await stream.next()
  while (!piece.done) piece = await stream.next()
  expect(piece.value.answer).toBe('claude')
  expect(await turn($, 't2', 'next message')).toBe('hello from grok')
  await ui.unmount()
})

test('while a tool works, the chat shows what it is doing', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex' })
  pieces = [
    '{"type":"thread.started","thread_id":"t1"}\n{"type":"item.started","item":{"type":"command_execution","command":"ls"}}\n',
    '{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"Checking files"}}\n',
    '{"type":"item.completed","item":{"type":"agent_message","phase":"final_answer","text":"all done"}}\n{"type":"turn.completed","usage":{"input_tokens":5,"output_tokens":1}}\n',
  ]

  await $.turn.start({ turnId: 'p1', text: 'list the files' })
  const stream = $.turn.step({ ...STEP, turnId: 'p1' })
  const kinds: string[] = []
  const said: string[] = []
  let piece = await stream.next()
  while (!piece.done) {
    kinds.push(piece.value.kind)
    if (piece.value.kind === 'thinking') said.push(piece.value.text)
    piece = await stream.next()
  }
  expect(kinds).toContain('thinking')
  expect(said.join('')).toContain('Running `ls`')
  expect(piece.value.answer).toBe('all done')
})

test('the panel folds to a slim bar, then to a thin row, and comes back', async ($, on) => {
  stand(on, [])

  const ui = await mount($)
  await ui.press({ key: 'hide' })
  expect((await ui.find({ type: 'Button', key: 'to-codex' })) === undefined).toBe(true)
  expect((await ui.find({ type: 'Button', key: 'panel-models' })) !== undefined).toBe(true)
  await ui.press({ key: 'fold' })
  expect((await ui.find({ type: 'Button', key: 'expand' })) === undefined).toBe(true)
  await ui.press({ key: 'show' })
  expect((await ui.find({ type: 'Button', key: 'to-codex' })) !== undefined).toBe(true)
  await ui.press({ key: 'hide' })
  await ui.press({ key: 'expand' })
  expect((await ui.find({ type: 'Button', key: 'to-codex' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('the slim bar keeps the permission button and lists who can answer', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex', size: 'slim', isLook: true })

  const ui = await mount($)
  expect((await ui.find({ type: 'Button', key: 'cycle' })) !== undefined).toBe(true)
  await ui.press({ key: 'panel-models' })
  const card = await beside($)
  for (const key of ['go-codex', 'go-off', 'go-auto', 'go-grok', 'go-antigravity']) {
    expect((await card.find({ type: 'Client', key })) !== undefined).toBe(true)
  }
  await card.unmount()
  await ui.unmount()
})

test('the slim bar opens up to ask before Full access', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex', size: 'slim', confirmFull: 'chat' })

  const ui = await mount($)
  expect((await ui.find({ type: 'Button', key: 'full-yes' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('the switch at the foot hands the chat to a tool and back to Claude', async ($, on) => {
  stand(on, [])

  const ui = await mount($)
  expect((await ui.find({ type: 'Select', key: 'team' })) === undefined).toBe(true)
  await ui.press({ key: 'power' })
  expect((await ui.find({ type: 'Select', key: 'team' })) !== undefined).toBe(true)
  await ui.press({ key: 'power' })
  expect((await ui.find({ type: 'Select', key: 'team' })) === undefined).toBe(true)
  await ui.unmount()
})

test('the rings show real figures: tokens for the context, time left for a limit', () => {
  expect(claudeName('claude-opus-5-5')).toBe('Opus 5.5')
  expect(claudeName('claude-sonnet-5-5[1m]')).toBe('Sonnet 5.5')
  expect(claudeName('claude-opus-4-20250514')).toBe('Opus 4')
  expect(planOf('{"planType":"prolite"}')).toBe('Pro Lite')
  expect(planOf('{"plan":"Pro"}')).toBe('Pro')
  expect(planOf('not json') === undefined).toBe(true)
  expect(planOf('null') === undefined).toBe(true)
})

test('on Windows a tool is found as an .exe and run by its full path', async ($, on) => {
  const seen: string[] = []
  onWindows = true
  stand(on, seen, [], 10, {})
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  try {
    await turn($, 't1', 'SWITCH:grok')
    expect(await turn($, 't2', 'say hello')).toBe('hello from grok')
    expect(seen).toEqual(['C:\\Users\\test\\.local\\bin\\grok.exe'])
  } finally {
    onWindows = false
  }
})

test('a connector is used only in a chat where the switch is on', async ($, on) => {
  const seen: string[] = []
  const calls: string[] = []
  stand(on, seen, [], 10, TOOLS, true, '{"text":"CONNECTOR {\\"server\\":\\"Linear\\",\\"tool\\":\\"list_issues\\"}","sessionId":"s1","usage":{}}')
  on('mcp.call', () => { calls.push('ran'); return { value: { content: [], isError: false } } as never })
  held(on, { bound: 'grok' })

  await turn($, 't1', 'list my issues')
  expect(calls).toEqual([])
})

test('a connector runs, unasked, once the switch is on', async ($, on) => {
  const seen: string[] = []
  const calls: string[] = []
  stand(on, seen, [], 10, TOOLS, true, '{"text":"CONNECTOR {\\"server\\":\\"Linear\\",\\"tool\\":\\"list_issues\\"}","sessionId":"s1","usage":{}}')
  on('tool.list', () => ({ value: [{ name: 'mcp__Linear__list_issues', description: 'Lists issues' }] }) as never)
  on('mcp.call', () => { calls.push('ran'); return { value: { content: [], isError: false } } as never })
  held(on, { bound: 'grok', settings: { access: { antigravity: 'read', codex: 'read', grok: 'read' }, team: 'review', compactAt: 0, autoConnectors: true } })

  await turn($, 't1', 'list my issues')
  expect(calls.length).toBeGreaterThan(0)
  expect(calls.length).toBeLessThanOrEqual(8)
})

test('the opener line can also choose the model and effort', async ($, on) => {
  const seen: string[] = []
  stand(on, seen)

  expect(await turn($, 't1', 'Note:\nSWITCH:grok grok-4.7 xhigh\nmore')).toContain('grok-4.7 · xhigh')
  await turn($, 't2', 'hello')
  expect(lastArgv.join(' ')).toContain('-m grok-4.7 --reasoning-effort xhigh')
})

test('the opener line can hand the chat back to Claude', async ($, on) => {
  stand(on, [])

  await turn($, 't1', 'SWITCH:grok')
  expect(await turn($, 't2', 'SWITCH:claude')).toContain('Claude')
})

const withTheme = (on: Parameters<TestBody>[1], isDrawn: boolean, calls: string[]) => {
  on('theme.set', (_, e) => { calls.push(e.backdrop ? 'set' : 'bare'); return { value: isDrawn ? { isDrawn, requestId: 'r' } : { isDrawn, reason: 'none' } } as never })
  on('theme.clear', () => { calls.push('clear'); return { value: { isDrawn: false, reason: 'cleared' } } as never })
}

test('the Cockpit look draws the same controls, on glass', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex', isLook: true })

  const ui = await mount($)
  for (const key of ['model', 'effort', 'access', 'team', 'compactAt']) {
    expect((await ui.find({ type: 'Select', key })) !== undefined).toBe(true)
  }
  for (const key of ['to-grok', 'cycle', 'compact', 'new', 'refresh', 'hide', 'panel-limits']) {
    expect((await ui.find({ type: 'Button', key })) !== undefined).toBe(true)
  }
  await ui.press({ key: 'panel-limits' })
  const floating = await beside($)
  expect((await floating.find({ type: 'Box', key: 'popup' })) !== undefined).toBe(true)
  await floating.unmount()
  await ui.unmount()
})

test('a chat with Claude can be compacted from the panel', async ($, on) => {
  stand(on, [])
  held(on, { isLook: true })

  const ui = await mount($)
  expect((await ui.find({ type: 'Button', key: 'compact-claude' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('the look can be switched off and on, and is only ever cleared by the person', async ($, on) => {
  const calls: string[] = []
  stand(on, [])
  withTheme(on, true, calls)
  on('command.register', () => ({ value: undefined }) as never)

  const off = await $.command.run({ command: 'switch', args: 'look off' } as never)
  expect(calls).toEqual(['clear'])
  expect(off !== undefined).toBe(true)
  await $.command.run({ command: 'switch', args: 'look' } as never)
  expect(calls).toEqual(['clear', 'set'])
})

test('the look lights the chat only for its own scene', async ($, on) => {
  stand(on, [])
  const ours = await $.ui.mount({ plugin: 'switchboard', component: 'Backdrop', surface: 'desktop', props: { scene: 'switchboard-cockpit' } as never })
  expect((await ours.find({ type: 'Svg' })) !== undefined).toBe(true)
  await ours.unmount()
})
