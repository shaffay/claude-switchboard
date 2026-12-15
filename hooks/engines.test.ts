import { expect, test } from 'claude-code/testing'

import { briefing, command, parse } from './engines'

const project = { cwd: '/work/app', dirs: ['/work'], rules: ['/work/CLAUDE.md'], memory: '/home/me/.claude/projects/-work-app/memory', skills: ['/home/me/.claude/skills'] }
const launch = { bin: '/bin/tool', project }
const run = (engine: 'codex' | 'grok' | 'antigravity', access: 'read' | 'edit' | 'full', id: string | null = 'id1') =>
  command(engine, 'q', id, access, undefined, launch).join(' ')

test('read only never asks a tool to edit', () => {
  expect(run('codex', 'read')).toContain('read-only')
  expect(run('grok', 'read')).toContain('plan')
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
