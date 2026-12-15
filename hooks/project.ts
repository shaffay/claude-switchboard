import type { EngineInterface } from 'claude-code'

import { homeOf } from './tools'

export type Project = { cwd: string; dirs: string[]; rules: string[]; memory: string | null; skills: string[] }

const MAX_ROWS = 14
const MAX_ROW = 900
const MAX_TOTAL = 6000

// The rules, notes and skills this chat already works with, found from where it runs.
export async function project($: EngineInterface): Promise<Project> {
  const cwd = await $.session.cwd()
  const home = await homeOf($)
  const found = await $.fs.ancestors({ names: ['CLAUDE.md', 'AGENTS.md'] })
  const rules = [...new Set(found.map(file => `${file.dir}/${file.name}`))]
  const slug = cwd.replace(/[^A-Za-z0-9]/g, '-')
  const notes = `${home}/.claude/projects/${slug}/memory`
  const memory = home && (await $.fs.exists(`${notes}/MEMORY.md`)) ? notes : null
  const skills = home
    ? (await Promise.all([`${home}/.claude/skills`, `${home}/.claude/plugins/cache`].map(async dir => ((await $.fs.exists(dir)) ? [dir] : [])))).flat()
    : []

  return { cwd, dirs: [...new Set(found.map(file => file.dir))], rules, memory, skills }
}

// What a tool that has not seen this chat needs to carry it on.
export async function digest($: EngineInterface, current: string): Promise<string> {
  const rows = (await $.session.messages())
    .filter(row => (row.role === 'user' || row.role === 'assistant') && row.text.trim())
    .filter(row => !/^(BRIDGE|SWITCH):/m.test(row.text) && row.text.trim() !== current.trim())
    .slice(-MAX_ROWS)
    .map(row => `${row.role === 'user' ? 'Person' : 'Assistant'}: ${row.text.trim().slice(0, MAX_ROW)}`)
  const text = rows.join('\n').slice(-MAX_TOTAL)

  return text ? `Recent conversation in this chat (context only):\n${text}\n\nNow:\n` : ''
}
