import { expect, test } from 'claude-code/testing'

import { agyLimits, codexLimits, grokLimits, NO_LIMITS } from './limits'
import { route } from './router'
import { request, serve } from './connectors'

test('auto sends each kind of work to the right tool', () => {
  expect(route('redesign the panel UI', NO_LIMITS, null).engine).toBe('antigravity')
  expect(route('fix the crash in the payment route', NO_LIMITS, null).engine).toBe('codex')
  expect(route('what does this function do', NO_LIMITS, null).engine).toBe('grok')
  expect(route('yes do it', NO_LIMITS, 'antigravity').engine).toBe('antigravity')
})

test('auto moves off a tool that is nearly at its limit', () => {
  const limits = { ...NO_LIMITS, codex: [{ label: 'week', percent: 96 }] }
  expect(route('fix the crash in the payment route', limits, null).engine).toBe('grok')
})

test('auto only picks tools that are installed', () => {
  const tools = { codex: null, grok: '/bin/grok', antigravity: null }
  expect(route('fix the crash in the payment route', NO_LIMITS, null, tools).engine).toBe('grok')
})

test('each tool\'s own limit report is read', () => {
  expect(codexLimits('{"primary":{"usedPercent":0,"windowDurationMins":300},"secondary":{"usedPercent":74,"windowDurationMins":10080}}'))
    .toEqual([{ label: 'week', percent: 74 }, { label: '5h', percent: 0 }])
  expect(grokLimits('{"period":"monthly","usedPercent":16.8}')).toEqual([{ label: 'month', percent: 17 }])
  expect(agyLimits('{"command":{"data":{"groups":[{"buckets":[{"window":"weekly","remaining_fraction":0.99}]},{"buckets":[{"window":"5h","remaining_fraction":1}]}]}}}'))
    .toEqual([{ label: 'week', percent: 1 }, { label: 'Claude 5h', percent: 0 }])
})

test('a connector call runs only when the person allows it', async () => {
  const wanted = request('Let me look.\nCONNECTOR {"server":"Linear","tool":"list_issues","args":{}}')
  expect(wanted?.tool).toBe('list_issues')

  const calls: string[] = []
  const $ = (answer: string) => ({
    ui: { ask: async () => answer },
    mcp: { call: async () => { calls.push('ran'); return { content: [], isError: false } } },
  }) as never
  expect(await serve($('Deny'), 'Codex', wanted!)).toContain('denied')
  expect(calls).toEqual([])
  await serve($('Allow once'), 'Codex', wanted!)
  expect(calls).toEqual(['ran'])
})
