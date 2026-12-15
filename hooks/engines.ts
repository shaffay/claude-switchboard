import type { Access, Engine, Pick } from '../types'
import type { Project } from './project'
import { ENGINES, LABEL } from './tools'

export { ENGINES, LABEL }

// Antigravity's plan mode otherwise writes a plan file instead of answering.
const ANSWER_ONLY =
  'This is read-only: change nothing and write no plan document. Put the full answer in your reply.\n\n'

// Sent once, ahead of the first message of a conversation.
export const briefing = (prompt: string, project: Project, extra: string[] = []) => {
  const files = [
    ...project.rules.map(path => `${path} (project rules)`),
    ...(project.memory ? [`${project.memory}/MEMORY.md (notes from earlier sessions; open the linked files that matter for the task)`] : []),
  ]
  return [
    ...(files.length ? ['Before answering, read these files and follow them:', ...files.map((file, i) => `${i + 1}. ${file}`)] : []),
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

export type Launch = { bin: string; project: Project; extra?: string[] }

export const command = (
  engine: Engine,
  prompt: string,
  id: string | null,
  access: Access,
  pick: Pick = { model: null, effort: null },
  launch: Launch,
): string[] => {
  const text = id ? prompt : briefing(prompt, launch.project, launch.extra)
  const readOnly = access === 'read'
  const full = access === 'full'

  if (engine === 'grok') {
    return [
      launch.bin,
      '--no-auto-update',
      '--output-format',
      'streaming-json',
      '--permission-mode',
      full ? 'bypassPermissions' : readOnly ? 'plan' : 'acceptEdits',
      ...(readOnly ? ['--deny', 'Edit', '--deny', 'Write', '--deny', 'Bash'] : []),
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
  const text = all.flatMap(one => (one.type === 'text' ? [str(one.data) ?? ''] : [])).join('')

  return fromData({ ...end, text })
}

const parseAgy = (stdout: string): Reply => {
  const result = events(stdout).find(one => one.event === 'result')?.result
  return fromData(result && typeof result === 'object' ? (result as Record<string, unknown>) : json(stdout.slice(stdout.indexOf('{'))))
}

export const parse = (engine: Engine, stdout: string): Reply =>
  engine === 'codex' ? parseCodex(stdout) : engine === 'grok' ? parseGrok(stdout) : parseAgy(stdout)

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
    if (e.type === 'item.started' && item?.type === 'mcp_tool_call') return { kind: 'tool', text: `Using ${item.server ?? 'a connector'} ${item.tool ?? ''}`.trim() }
    if (e.type === 'item.started' && item?.type === 'web_search') return { kind: 'tool', text: 'Searching the web' }
    if (e.type === 'item.started' && item?.type === 'reasoning') return { kind: 'think', text: 'Thinking' }
    if (e.type === 'item.completed' && item?.type === 'agent_message' && item.phase === 'commentary') return { kind: 'think', text: clip(item.text ?? '', 160) }
    return null
  }

  if (engine === 'grok') {
    if (e.type === 'thought') return { kind: 'think', text: 'Thinking' }
    if (e.type === 'tool_call') return { kind: 'tool', text: doing(str(e.toolName) ?? str(e.title) ?? 'a tool', firstText(e.rawInput)) }
    if (e.type === 'text') return { kind: 'write', text: 'Writing the answer' }
    return null
  }

  const step = e.step_update as { state?: string; step_type?: string; tool_name?: string; tool_info?: { parameters?: unknown }; text_delta?: string } | undefined
  if (e.event !== 'step_update' || step?.state !== 'ACTIVE') return null
  if (step.step_type === 'tool') return { kind: 'tool', text: doing(step.tool_name ?? 'a tool', firstText(step.tool_info?.parameters)) }
  if (step.step_type === 'agent_response' && step.text_delta) return { kind: 'write', text: 'Writing the answer' }

  return null
}
