import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { isLookOnly, search } from './helper'
import { planOf } from './limits'
import { claudeName } from './view'

const STEP = { index: 0, model: 'claude', messageCount: 1 }
let lastArgv: readonly string[] = []
let pieces: string[] | null = null
let storeValues: Record<string, unknown> = {}
let onWindows = false
let files = new Map<string, string>()
let added: string[][] = []
const LISTED = [
  { name: 'mcp__Linear__list_issues', description: 'Lists issues in Linear', mcp: true },
  { name: 'mcp__Linear__create_issue', description: 'Creates an issue in Linear', mcp: true },
  { name: 'Bash', description: 'Runs a command', mcp: false },
]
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
  files = new Map()
  added = []
  on('fs.read', (_, e) => {
    const text = e.path.endsWith('scripts/claude_mcp.py') ? '# helper' : files.get(e.path)
    if (text === undefined) throw new Error('missing')
    return { value: text } as never
  })
  on('fs.write', (_, e) => { files.set(e.path, e.text); return { value: undefined } as never })
  on('fs.remove', (_, e) => { files.delete(e.path); return { value: undefined } as never })
  on('fs.rename', (_, e) => { files.set(e.to, files.get(e.from) ?? ''); files.delete(e.from); return { value: undefined } as never })
  on('fs.list', (_, e) => ({ value: [...files.keys()].filter(path => path.startsWith(`${e.path}/`)).map(path => ({ name: path.slice(e.path.length + 1), kind: 'file' })) }) as never)
  on('process.run', (_, e) => { added.push([...e.argv]); return { value: { exitCode: e.argv.includes('add') ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never })
  on('tool.list', () => ({ value: LISTED }) as never)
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
  expect(lastArgv.join(' ')).toContain('--deny Bash')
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
    settings: { access: { antigravity: 'read', codex: 'read', grok: 'read' }, team: 'review', compactAt: 0 },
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

test('the slim bar picks the model and lists who can answer', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'codex', size: 'slim', isLook: true })

  const ui = await mount($)
  expect((await ui.find({ type: 'Select', key: 'model' })) !== undefined).toBe(true)
  expect((await ui.find({ type: 'Button', key: 'cycle' })) === undefined).toBe(true)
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
  try {
    await turn($, 't1', 'SWITCH:grok')
    expect(await turn($, 't2', 'say hello')).toBe('hello from grok')
    expect(seen).toEqual(['C:\\Users\\test\\.local\\bin\\grok.exe'])
  } finally {
    onWindows = false
  }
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

test('a tool is started with the connectors, skills and notes of the Claude app', async ($, on) => {
  stand(on, [])
  await turn($, 't1', 'SWITCH:codex')
  await turn($, 't2', 'list my issues')
  const line = lastArgv.join(' ')
  expect(line).toContain('mcp_servers.claude_app.command')
  expect(line).toContain('find_tools')
  // Codex takes the helper for one run; nothing is added to its settings.
  expect(added.some(argv => argv.includes('add'))).toBe(false)
})

test('Grok is told of the helper once, with its own command', async ($, on) => {
  stand(on, [])
  await turn($, 't1', 'SWITCH:grok')
  await turn($, 't2', 'hello')
  const adds = added.filter(argv => argv.includes('add'))
  expect(adds.length).toBe(1)
  expect(adds[0]!.join(' ')).toContain('mcp add claude_app -e SWITCHBOARD_BOX=${SWITCHBOARD_BOX}')
  expect(lastArgv.join(' ')).toContain('MCPTool(claude_app__*)')
})

test('sharing can be turned off', async ($, on) => {
  stand(on, [])
  storeValues = { isShared: false }
  await turn($, 't1', 'SWITCH:grok')
  await turn($, 't2', 'hello')
  expect(lastArgv.join(' ').includes('claude_app')).toBe(false)
  expect(added.some(argv => argv.includes('add'))).toBe(false)
})

test('a Read only chat may look with a connector, not change anything', () => {
  for (const name of ['list_issues', 'search_threads', 'get_thread', 'ads_get_ad_accounts', 'offplan_search', 'readDocument']) expect(isLookOnly(name)).toBe(true)
  for (const name of ['create_issue', 'send_message', 'delete_draft', 'update_values', 'get_and_delete', 'ads_boost_ig_post', 'unknown_thing']) expect(isLookOnly(name)).toBe(false)
})

test('a connector is found by what it does or by its name', () => {
  const tools = [
    { name: 'mcp__1a59__list_issues', description: 'Lists issues in a Linear workspace' },
    { name: 'mcp__1a59__list_teams', description: 'Lists teams in Linear' },
    { name: 'mcp__Gmail__search_threads', description: 'Searches email' },
  ]
  expect(search(tools, 'linear issues')[0]?.name).toBe('mcp__1a59__list_issues')
  expect(search(tools, 'email')[0]?.name).toBe('mcp__Gmail__search_threads')
  expect(search(tools, 'zzz')).toEqual([])
})

test('the answer shows piece by piece, with a break after each step', async ($, on) => {
  stand(on, [])
  held(on, { bound: 'grok' })
  pieces = [
    '{"type":"text","data":"Let me "}\n{"type":"text","data":"look."}\n{"type":"tool_call","toolName":"read_file","rawInput":{"path":"a.md"}}\n',
    '{"type":"text","data":"Done."}\n{"type":"end","sessionId":"s1","usage":{"input_tokens":1,"output_tokens":1}}\n',
  ]
  await $.turn.start({ turnId: 'p1', text: 'go' })
  const stream = $.turn.step({ ...STEP, turnId: 'p1' })
  const texts: string[] = []
  let piece = await stream.next()
  while (!piece.done) {
    if (piece.value.kind === 'text') texts.push(piece.value.text)
    piece = await stream.next()
  }
  expect(texts.length).toBeGreaterThan(1)
  expect(piece.value.answer).toBe('Let me look.\n\nDone.')
})

test('an ordinary answer on Read only carries no warning', async ($, on) => {
  stand(on, [], [], 10, TOOLS, true, '{"text":"The rule is formatAED. Permission checks live in can.js.","sessionId":"s1","usage":{}}')
  held(on, { bound: 'grok' })

  expect(await turn($, 't1', 'which rule?')).toBe('The rule is formatAED. Permission checks live in can.js.')
})
