import { expect, test } from 'claude-code/testing'

import { briefing, command, liveStep, parse } from './engines'

const project = { cwd: '/work/app', dirs: ['/work'], rules: ['/work/CLAUDE.md'], memory: '/home/me/.claude/projects/-work-app/memory', skills: ['/home/me/.claude/skills'] }
const launch = { bin: '/bin/tool', project }
const run = (engine: 'codex' | 'grok' | 'antigravity', access: 'read' | 'edit' | 'full', id: string | null = 'id1') =>
  command(engine, 'q', id, access, undefined, launch).join(' ')

test('read only never asks a tool to edit', () => {
  expect(run('codex', 'read')).toContain('read-only')
  expect(run('grok', 'read')).toContain('--deny Edit --deny Write --deny Bash')
  expect(run('antigravity', 'read')).toContain('--mode plan')
})

test('each access level gives each tool the matching permission', () => {
  expect(run('codex', 'edit')).toContain('workspace-write')
  expect(run('codex', 'full')).toContain('danger-full-access')
  expect(run('grok', 'edit')).toContain('acceptEdits')
  expect(run('grok', 'full')).toContain('bypassPermissions')
  expect(run('antigravity', 'edit')).not.toContain('--dangerously-skip-permissions')
  expect(run('antigravity', 'full')).toContain('--dangerously-skip-permissions')
})

test('the chosen model and effort reach each tool', () => {
  const pick = { model: 'm', effort: 'high' }
  const text = (engine: 'codex' | 'grok' | 'antigravity', id: string | null) => command(engine, 'q', id, 'read', pick, launch).join(' ')
  expect(text('codex', 'id1')).toContain('-m m -c model_reasoning_effort="high" resume id1')
  expect(text('grok', null)).toContain('-m m --reasoning-effort high')
  expect(text('antigravity', null)).toContain('--model m-high')
})

test('the first message names the project rules, notes and skills; later ones do not', () => {
  expect(run('codex', 'read', null)).toContain('/work/CLAUDE.md')
  expect(run('codex', 'read', null)).toContain('/home/me/.claude/skills')
  expect(run('codex', 'read', 'id1')).not.toContain('/work/CLAUDE.md')
  expect(run('antigravity', 'read', null)).toContain('--add-dir /work')
  expect(briefing('do it', { cwd: '/x', dirs: [], rules: [], memory: null, skills: [] })).not.toContain('Before answering')
})

test('each reply format is understood, with what it cost', () => {
  const codex = '{"type":"thread.started","thread_id":"t1"}\n{"type":"item.completed","item":{"type":"agent_message","text":"hi"}}\n{"type":"turn.completed","usage":{"input_tokens":100,"output_tokens":5}}'
  expect(parse('codex', codex)).toEqual({ id: 't1', text: 'hi', isError: false, spent: 105 })
  expect(parse('grok', 'note\n{"text":"hi","sessionId":"s1","usage":{"input_tokens":10,"output_tokens":2}}')).toEqual({ id: 's1', text: 'hi', isError: false, spent: 12, tokens: 10 })
  expect(parse('antigravity', '{"conversation_id":"c1","response":"hi\\n","usage":{"total_tokens":50}}')).toEqual({ id: 'c1', text: 'hi', isError: false, spent: 50 })
})

test('the streaming formats give the same answer, id and cost', () => {
  const grok = ['{"type":"thought","data":"hm"}', '{"type":"text","data":"hel"}', '{"type":"text","data":"lo"}', '{"type":"end","sessionId":"s9","usage":{"input_tokens":10,"output_tokens":2},"modelUsage":{"m":{"modelCalls":1}}}'].join('\n')
  expect(parse('grok', grok)).toEqual({ id: 's9', text: 'hello', isError: false, spent: 12, tokens: 10 })
  const agy = ['{"event":"step_update","step_update":{"state":"DONE"}}', '{"event":"result","result":{"conversation_id":"c2","response":"done\\n","usage":{"total_tokens":70}}}'].join('\n')
  expect(parse('antigravity', agy)).toEqual({ id: 'c2', text: 'done', isError: false, spent: 70 })
})

test('what a tool is doing is read from its live output', () => {
  expect(liveStep('codex', '{"type":"item.started","item":{"type":"command_execution","command":"/bin/zsh -lc \'git status\'"}}')).toEqual({ kind: 'tool', text: 'Running `git status`' })
  expect(liveStep('codex', '{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"Checking the repo"}}')).toEqual({ kind: 'think', text: 'Checking the repo' })
  expect(liveStep('grok', '{"type":"tool_call","toolName":"read_file","rawInput":{"path":"a.ts"}}')).toEqual({ kind: 'tool', text: 'Reading `a.ts`' })
  expect(liveStep('grok', '{"type":"thought","data":"x"}')?.kind).toBe('think')
  expect(liveStep('antigravity', '{"event":"step_update","step_update":{"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"parameters":{"CommandLine":"git push"}}}}')).toEqual({ kind: 'tool', text: 'Running `git push`' })
  expect(liveStep('codex', '{"type":"item.started","item":{"type":"command_execution","command":"curl --data private"}}')?.text).toBe('Running `curl`')
  expect(liveStep('antigravity', 'not json')).toBeNull()
})
