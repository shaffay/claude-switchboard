import type { EngineInterface } from 'claude-code'

import { homeOf, isWindows } from './tools'

export type Project = { cwd: string; dirs: string[]; rules: string[]; memory: string | null; skills: string[]; texts?: { path: string; text: string }[] }

// Rules and notes up to this long are sent whole. Windows allows much shorter command lines.
const MAX_FILE = 45_000
const MAX_FILES = 110_000
const MAX_ROWS = 14
const MAX_ROW = 900
const MAX_TOTAL = 6000

async function folders($: EngineInterface, path: string): Promise<string[]> {
  try {
    return (await $.fs.list(path)).filter(one => one.kind === 'dir').map(one => `${path}/${one.name}`)
  } catch {
    return []
  }
}

// The Claude app keeps the skills of the person's account in its own data, two folders of ids deep.
async function appSkills($: EngineInterface, home: string): Promise<string[]> {
  const bases = (await isWindows($))
    ? await folders($, `${home}/AppData/Local/Claude-Data`)
    : [`${home}/Library/Application Support/Claude`]
  const found: string[] = []
  for (const base of bases) {
    for (const one of await folders($, `${base}/local-agent-mode-sessions/skills-plugin`)) {
      for (const two of await folders($, one)) if (await $.fs.exists(`${two}/skills`)) found.push(`${two}/skills`)
    }
  }
  return found
}

// The rules, notes and skills this chat already works with, found from where it runs.
export async function project($: EngineInterface): Promise<Project> {
  const cwd = await $.session.cwd()
  const home = await homeOf($)
  const found = await $.fs.ancestors({ names: ['CLAUDE.md', 'AGENTS.md'] })
  // The person's own rules for every project come first, as Claude reads them.
  const own = home && (await $.fs.exists(`${home}/.claude/CLAUDE.md`)) ? [`${home}/.claude/CLAUDE.md`] : []
  const rules = [...new Set([...own, ...found.map(file => `${file.dir}/${file.name}`)])]
  const slug = cwd.replace(/[^A-Za-z0-9]/g, '-')
  const notes = `${home}/.claude/projects/${slug}/memory`
  const memory = home && (await $.fs.exists(`${notes}/MEMORY.md`)) ? notes : null
  const shared = home
    ? (await Promise.all([`${home}/.claude/skills`, `${home}/.claude/plugins/cache`].map(async dir => ((await $.fs.exists(dir)) ? [dir] : [])))).flat()
    : []

  const skills = home ? [...shared, ...(await appSkills($, home))] : []

  return { cwd, dirs: [...new Set(found.map(file => file.dir))], rules, memory, skills }
}

// The rules and the notes' index as text, as long as they fit.
export async function textsOf($: EngineInterface, found: Project): Promise<{ path: string; text: string }[]> {
  if (await isWindows($)) return []
  const texts: { path: string; text: string }[] = []
  let room = MAX_FILES
  for (const path of [...found.rules, ...(found.memory ? [`${found.memory}/MEMORY.md`] : [])]) {
    const text = await $.fs.read(path).catch(() => '')
    if (!text.trim() || text.length > Math.min(MAX_FILE, room)) continue
    texts.push({ path, text })
    room -= text.length
  }
  return texts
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
