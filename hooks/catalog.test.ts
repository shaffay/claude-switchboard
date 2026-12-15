import { expect, test } from 'claude-code/testing'

import { agyModels, codexModels, grokModels } from './catalog'
import { windowsIcons } from './icons'

test('each tool lists its models', () => {
  expect(agyModels('gemini-4-neon-high\tNeon\ngemini-4-neon-low\tNeon')).toEqual([
    { id: 'gemini-4-neon', efforts: ['high', 'low'], window: null },
  ])
  expect(grokModels('Available models:\n  - default\n  * grok-4.7 (default)\n').map(m => m.id)).toEqual(['grok-4.7'])
  expect(codexModels('{"models":[{"slug":"a","visibility":"list"},{"slug":"b","visibility":"hide"}]}').map(m => m.id)).toEqual(['a'])
})

test('Windows icons are kept only for known tools and only as base64', () => {
  expect(windowsIcons('{"codex":"aGk=","grok":"\\"/><x","other":"aGk="}')).toEqual({ codex: 'aGk=' })
  expect(windowsIcons('not json')).toEqual({})
})
