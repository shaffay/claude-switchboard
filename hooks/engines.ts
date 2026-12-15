import type { Access, Engine, Pick } from '../types'
import { helperArgs } from './helper'
import type { Helper } from './helper'
import type { Project } from './project'
import { ENGINES, LABEL } from './tools'

export { ENGINES, LABEL }

// Antigravity's plan mode otherwise writes a plan file instead of answering.
const ANSWER_ONLY =
  'This is read-only: change nothing and write no plan document. Shell commands are refused here and end your turn: use your file, search and MCP tools instead. Put the full answer in your reply.\n\n'

// Sent once, ahead of the first message of a conversation. Rules and notes short enough are put in
// whole, as Claude has them, which saves the tool a round of reading; the rest are named.
export const briefing = (prompt: string, project: Project, extra: string[] = [], canWrite = false) => {
  const texts = project.texts ?? []
  const isShown = (path: string) => texts.some(one => one.path === path)
  const index = project.memory ? `${project.memory}/MEMORY.md` : null
  const files = [
    ...project.rules.filter(path => !isShown(path)).map(path => `${path} (project rules)`),
    ...(index && !isShown(index) ? [`${index} (notes from earlier sessions)`] : []),
  ]
  return [
    ...(files.length ? ['Before answering, read these files and follow them:', ...files.map((file, i) => `${i + 1}. ${file}`)] : []),
    ...texts.flatMap(one => [`<file path="${one.path}">`, one.text.trim(), '</file>']),
    ...(texts.length ? ['Follow the files above: they are the rules of this project and the notes of earlier sessions.'] : []),
    ...(project.memory ? [`The notes are Claude's memory, in ${project.memory}. Open the linked files that matter for the task.`] : []),
    ...(project.memory && canWrite
      ? ['When the person tells you something lasting (who they are, how they want work done, a decision), keep it there as Claude does: one short .md file for one fact, and one line for it in MEMORY.md.']
      : []),
    ...(project.skills.length
      ? [`Skills: if the task matches one, read its SKILL.md under ${project.skills.join(' or ')} and follow it.`]
      : []),
    'Never read or print .env files or secrets. Do not commit or push unless asked.',
    'Reply with the result only: do not announce what you are about to read or do.',
    ...extra,
    '',
    'Task:',
    prompt,
  ].join('\n')
}

export type Launch = { bin: string; project: Project; extra?: string[]; helper?: Helper | null }

export const command = (
  engine: Engine,
  prompt: string,
  id: string | null,
  access: Access,
  pick: Pick = { model: null, effort: null },
  launch: Launch,
): string[] => {
  const text = id ? prompt : briefing(prompt, launch.project, launch.extra, access !== 'read')
  const shared = helperArgs(engine, launch.helper ?? null)
  const readOnly = access === 'read'
  const full = access === 'full'

  if (engine === 'grok') {
    return [
      launch.bin,
      '--no-auto-update',
      '--output-format',
      'streaming-json',
      '--permission-mode',
      // Plan mode would end a turn to write a plan; the denied tools are what keep it read-only.
      full ? 'bypassPermissions' : readOnly ? 'default' : 'acceptEdits',
      ...(readOnly ? ['--deny', 'Edit', '--deny', 'Write', '--deny', 'Bash'] : []),
      ...shared,
      ...(pick.model ? ['-m', pick.model] : []),
      ...(pick.effort ? ['--reasoning-effort', pick.effort] : []),
      ...(id ? ['-r', id] : []),
      '-p',
      text,
    ]
  }

  if (engine === 'antigravity') {
    const dirs = [...new Set([launch.project.cwd, ...launch.project.dirs, ...(launch.project.memory ? [launch.project.memory] : []), ...launch.project.skills])]
    return [
      launch.bin,
      '--output-format',
      'stream-json',
      '--mode',
      readOnly ? 'plan' : 'accept-edits',
      ...(full ? ['--dangerously-skip-permissions'] : []),
      '--disable-slash-commands',
      ...shared,
      ...dirs.flatMap(dir => ['--add-dir', dir]),
      // Antigravity names a model with its effort: gemini-4-neon-high.
      ...(pick.model ? ['--model', pick.effort ? `${pick.model}-${pick.effort}` : pick.model] : []),
      ...(!pick.model && pick.effort ? ['--effort', pick.effort] : []),
      ...(id ? ['--conversation', id] : []),
      '-p',
      readOnly ? ANSWER_ONLY + text : text,
    ]
  }

  return [
    launch.bin,
    'exec',
    '--sandbox',
    full ? 'danger-full-access' : readOnly ? 'read-only' : 'workspace-write',
    ...(pick.model ? ['-m', pick.model] : []),
    ...(pick.effort ? ['-c', `model_reasoning_effort="${pick.effort}"`] : []),
    ...shared,
    ...(id ? ['resume', id] : []),
    '--json',
    '--skip-git-repo-check',
    '--',
    text,
  ]
}

// `spent` is what this one call used; `tokens` is what the conversation holds now.
export type Reply = { id: string | null; text: string; isError: boolean; tokens?: number; spent: number }

const json = (raw: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(raw)
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const str = (value: unknown) => (typeof value === 'string' ? value : null)
const num = (value: unknown) => (typeof value === 'number' ? value : 0)

const parseCodex = (stdout: string): Reply => {
  const events: Record<string, unknown>[] = stdout
    .split('\n')
    .flatMap(line => { const value = json(line); return value ? [value] : [] })
  const id = events.map(e => str(e.thread_id)).find(Boolean) ?? null
  const answers = events.flatMap(e => {
    const item = e.item as { type?: string; text?: string; phase?: string } | undefined
    return e.type === 'item.completed' && item?.type === 'agent_message' && item.phase !== 'commentary' ? [item.text ?? ''] : []
  })
  const spent = events.reduce((sum, e) => {
    const usage = (e.type === 'turn.completed' ? e.usage : null) as Record<string, unknown> | null
    return sum + num(usage?.input_tokens) + num(usage?.output_tokens)
  }, 0)
  const failure = events.map(e => str(e.message)).find(Boolean)

  return answers.length
    ? { id, text: answers.join('\n\n'), isError: false, spent }
    : { id, text: failure ?? '', isError: true, spent }
}

const events = (stdout: string): Record<string, unknown>[] =>
  stdout.split('\n').flatMap(line => { const value = json(line); return value ? [value] : [] })

// Grok and Antigravity end with one record of the whole turn; Grok's text comes in pieces before it.
const fromData = (data: Record<string, unknown> | null): Reply => {
  const id = str(data?.sessionId) ?? str(data?.conversation_id)
  const text = str(data?.text) ?? str(data?.response) ?? ''

  const usage = (data?.usage ?? {}) as Record<string, unknown>
  const calls = Object.values((data?.modelUsage ?? {}) as Record<string, { modelCalls?: number }>)
    .reduce((sum, one) => sum + (one.modelCalls ?? 0), 0)
  // Grok adds up every call of the turn; the average is what one call held.
  const total = num(usage.input_tokens) + num(usage.cache_read_input_tokens) + num(usage.cache_read_tokens)
  const tokens = Math.round(total / Math.max(1, calls)) || undefined
  const spent = num(usage.total_tokens) || num(usage.input_tokens) + num(usage.output_tokens)

  return { id, text: text.trim(), isError: !text.trim(), spent, ...(tokens ? { tokens } : {}) }
}

const parseGrok = (stdout: string): Reply => {
  const all = events(stdout)
  const end = all.find(one => one.type === 'end')
  if (!end) return fromData(json(stdout.slice(stdout.indexOf('{'))))
  // What it says after using a tool starts a paragraph of its own.
  let text = ''
  let hasStepped = false
  for (const one of all) {
    if (one.type === 'tool_call') hasStepped = true
    if (one.type !== 'text' || !str(one.data)) continue
    text += `${text && hasStepped ? '\n\n' : ''}${str(one.data)}`
    hasStepped = false
  }

  return fromData({ ...end, text })
}

const parseAgy = (stdout: string): Reply => {
  const result = events(stdout).find(one => one.event === 'result')?.result
  return fromData(result && typeof result === 'object' ? (result as Record<string, unknown>) : json(stdout.slice(stdout.indexOf('{'))))
}

export const parse = (engine: Engine, stdout: string): Reply =>
  engine === 'codex' ? parseCodex(stdout) : engine === 'grok' ? parseGrok(stdout) : parseAgy(stdout)

// A piece of the answer itself, from one line of live output, for the chat to show as it comes.
// Codex hands its answer over whole, so it has none.
export const liveText = (engine: Engine, line: string): string | null => {
  const e = json(line)
  if (engine === 'grok') return e?.type === 'text' ? str(e.data) : null
  if (engine !== 'antigravity' || e?.event !== 'step_update') return null
  const step = e.step_update as { step_type?: string; text_delta?: string } | undefined
  return step?.step_type === 'agent_response' ? str(step.text_delta) : null
}

// Whether a line of live output is the tool going off to do something.
export const isStep = (engine: Engine, line: string): boolean => {
  const e = json(line)
  return engine === 'grok'
    ? e?.type === 'tool_call'
    : engine === 'antigravity' && (e?.step_update as { step_type?: string } | undefined)?.step_type === 'tool'
}

// What a tool is doing right now, read from one line of its live output.
export type Step = { kind: 'think' | 'tool' | 'write'; text: string }

const clip = (text: string, size = 110) => (text.length > size ? `${text.slice(0, size - 1)}…` : text)
const plain = (command: string) => clip(command.replace(/^\/bin\/(?:z|ba)?sh -\w*c\s+/, '').replace(/^(['"])(.*)\1$/s, '$2').replace(/\s+/g, ' ').trim())

const VERB: [RegExp, string][] = [
  [/terminal|command|^exec$|bash|shell/i, 'Running'],
  [/read|view|open/i, 'Reading'],
  [/write|edit|replace|patch|create/i, 'Editing'],
  [/grep|search|find/i, 'Searching'],
  [/list|ls/i, 'Listing'],
]
const doing = (tool: string, target: string) => {
  const verb = VERB.find(([pattern]) => pattern.test(tool))?.[1] ?? `Using ${tool}`
  if (verb === 'Running') {
    const parts = plain(target).split(' ')
    const names = parts[0] === 'git' ? parts.slice(0, 2) : parts.slice(0, 1)
    return names.every(name => /^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(name)) ? `Running \`${names.join(' ')}\`` : 'Running a command'
  }
  return target ? `${verb} \`${plain(target)}\`` : verb
}
const firstText = (input: unknown): string => {
  if (!input || typeof input !== 'object') return ''
  const entry = Object.entries(input).find(([key]) => /^(command(line)?|cmd|path|file_?path|targetfile|absolutepath|directory)$/i.test(key))
  return str(entry?.[1]) ?? ''
}

export const liveStep = (engine: Engine, line: string): Step | null => {
  const e = json(line)
  if (!e) return null

  if (engine === 'codex') {
    const item = e.item as { type?: string; command?: string; text?: string; phase?: string; tool?: string; server?: string } | undefined
    if (e.type === 'item.started' && item?.type === 'command_execution') return { kind: 'tool', text: doing('command', item.command ?? '') }
    if (e.type === 'item.started' && (item?.type === 'file_change' || item?.type === 'patch')) return { kind: 'tool', text: 'Editing files' }
    if (item?.type === 'mcp_tool_call' && item.server === 'claude_app') return null
    if (e.type === 'item.started' && item?.type === 'mcp_tool_call') return { kind: 'tool', text: `Using ${item.server ?? 'a connector'} ${item.tool ?? ''}`.trim() }
    if (e.type === 'item.started' && item?.type === 'web_search') return { kind: 'tool', text: 'Searching the web' }
    if (e.type === 'item.started' && item?.type === 'reasoning') return { kind: 'think', text: 'Thinking' }
    if (e.type === 'item.completed' && item?.type === 'agent_message' && item.phase === 'commentary') return { kind: 'think', text: clip(item.text ?? '', 160) }
    return null
  }

  if (engine === 'grok') {
    if (e.type === 'thought') return { kind: 'think', text: 'Thinking' }
    if (e.type === 'tool_call' && /^(search_tool|use_tool)$/.test(str(e.toolName) ?? '')) return null
    if (e.type === 'tool_call') return { kind: 'tool', text: doing(str(e.toolName) ?? str(e.title) ?? 'a tool', firstText(e.rawInput)) }
    if (e.type === 'text') return { kind: 'write', text: 'Writing the answer' }
    return null
  }

  const step = e.step_update as { state?: string; step_type?: string; tool_name?: string; tool_info?: { parameters?: unknown }; text_delta?: string } | undefined
  if (e.event !== 'step_update' || step?.state !== 'ACTIVE') return null
  if (step.step_type === 'tool' && step.tool_name === 'call_mcp_tool') return null
  if (step.step_type === 'tool') return { kind: 'tool', text: doing(step.tool_name ?? 'a tool', firstText(step.tool_info?.parameters)) }
  if (step.step_type === 'agent_response' && step.text_delta) return { kind: 'write', text: 'Writing the answer' }

  return null
}
