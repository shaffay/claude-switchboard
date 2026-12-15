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
      'json',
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
    const dirs = [...new Set([launch.project.cwd, ...launch.project.dirs, ...(launch.project.memory ? [launch.project.memory] : [])])]
    return [
      launch.bin,
      '--output-format',
      'json',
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
    const item = e.item as { type?: string; text?: string } | undefined
    return e.type === 'item.completed' && item?.type === 'agent_message' ? [item.text ?? ''] : []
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

// Grok and Antigravity print one JSON object; other lines may precede it.
const parseObject = (stdout: string): Reply => {
  const data = json(stdout.slice(stdout.indexOf('{')))
  const id = str(data?.sessionId) ?? str(data?.conversation_id)
  const text = str(data?.text) ?? str(data?.response) ?? ''

  const usage = (data?.usage ?? {}) as Record<string, unknown>
  const calls = Object.values((data?.modelUsage ?? {}) as Record<string, { modelCalls?: number }>)
    .reduce((sum, one) => sum + (one.modelCalls ?? 0), 0)
  // Grok adds up every call of the turn; the average is what one call held.
  const total = num(usage.input_tokens) + num(usage.cache_read_input_tokens) + num(usage.cache_read_tokens)
  const tokens = Math.round(total / Math.max(1, calls)) || undefined
  const spent = num(usage.total_tokens) || num(usage.input_tokens) + num(usage.output_tokens)

  return { id, text: text.trim(), isError: !text, spent, ...(tokens ? { tokens } : {}) }
}

export const parse = (engine: Engine, stdout: string): Reply =>
  engine === 'codex' ? parseCodex(stdout) : parseObject(stdout)
