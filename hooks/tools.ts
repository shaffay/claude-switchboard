import type { EngineInterface } from 'claude-code'

import type { Engine, Tools } from '../types'

export const NO_TOOLS: Tools = { antigravity: null, codex: null, grok: null }
export const ENGINES: readonly Engine[] = ['codex', 'grok', 'antigravity']

export const LABEL: Record<Engine, string> = {
  antigravity: 'Antigravity',
  codex: 'Codex',
  grok: 'Grok Build',
}

const WINGET: Partial<Record<Engine, string>> = {
  antigravity: 'Google.AntigravityCLI_Microsoft.Winget.Source_8wekyb3d8bbwe\\agy.exe',
  grok: 'xAI.GrokBuild_Microsoft.Winget.Source_8wekyb3d8bbwe\\grok.exe',
}
const NAMES: Record<Engine, string[]> = {
  antigravity: ['agy', 'antigravity'],
  codex: ['codex'],
  grok: ['grok'],
}

const EXTRA: Record<Engine, string[]> = {
  antigravity: [],
  codex: [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
  ],
  grok: [],
}

const FOLDERS = (home: string) => [
  `${home}/.local/bin`,
  '/opt/homebrew/bin',
  '/usr/local/bin',
  `${home}/.npm-global/bin`,
  `${home}/.bun/bin`,
  `${home}/.cargo/bin`,
  '/usr/bin',
]

export async function isWindows($: EngineInterface): Promise<boolean> {
  return (await $.env.get('OS')) === 'Windows_NT'
}

export async function homeOf($: EngineInterface): Promise<string> {
  // A Git Bash HOME (/c/Users/...) is not a path Windows programs can open.
  if (await isWindows($)) return (await $.env.get('USERPROFILE')) ?? ''
  return (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
}

async function firstLine($: EngineInterface, argv: string[]): Promise<string> {
  try {
    return (await $.process.run(argv, { timeoutMs: 20_000 })).stdout.trim().split(/\r?\n/)[0]?.trim() ?? ''
  } catch {
    return ''
  }
}

// On Windows only a real .exe is used: a .cmd shim would let cmd.exe reinterpret the prompt.
async function lookupWindows($: EngineInterface, engine: Engine, home: string): Promise<string | null> {
  const folders = [`${home}\\.local\\bin`, `${home}\\.grok\\bin`, `${home}\\.cargo\\bin`, `${home}\\.bun\\bin`, `${home}\\AppData\\Local\\Microsoft\\WinGet\\Links`]
  for (const dir of folders) {
    for (const name of NAMES[engine]) if (await $.fs.exists(`${dir}\\${name}.exe`)) return `${dir}\\${name}.exe`
  }
  // winget keeps a portable tool in its own folder, which an app started earlier does not have on its PATH.
  const winget = WINGET[engine]
  if (winget) {
    const path = `${home}\\AppData\\Local\\Microsoft\\WinGet\\Packages\\${winget}`
    if (await $.fs.exists(path)) return path
  }
  for (const name of NAMES[engine]) {
    const found = await firstLine($, ['where.exe', `${name}.exe`])
    if (/^[A-Za-z]:\\.*\.exe$/i.test(found)) return found
  }
  if (engine !== 'codex') return null
  // The ChatGPT app from the Microsoft Store carries its own Codex.
  const app = await firstLine($, ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', '(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation'])
  const inside = app ? `${app}\\app\\resources\\codex.exe` : ''

  return inside && (await $.fs.exists(inside)) ? inside : null
}

async function lookup($: EngineInterface, engine: Engine, home: string): Promise<string | null> {
  if (await isWindows($)) return lookupWindows($, engine, home)
  const guesses = [...EXTRA[engine], ...FOLDERS(home).flatMap(dir => NAMES[engine].map(name => `${dir}/${name}`))]
  for (const path of guesses) if (await $.fs.exists(path)) return path
  // Anything else on the person's own PATH.
  for (const name of NAMES[engine]) {
    try {
      const found = (await $.process.run(['/bin/sh', '-lc', `command -v ${name}`], { timeoutMs: 15_000 })).stdout.trim().split('\n')[0]
      if (found?.startsWith('/')) return found
    } catch {
      // No such program: try the next name.
    }
  }

  return null
}

// Where each tool is installed on this computer, found again whenever one is missing.
export async function findTools($: EngineInterface): Promise<Tools> {
  const home = await homeOf($)
  const cached = (await $.store.get('tools')) as { paths?: Tools } | undefined
  const known = cached?.paths
  const found = { ...NO_TOOLS }
  for (const engine of ENGINES) {
    const was = known?.[engine]
    found[engine] = was && (await $.fs.exists(was)) ? was : await lookup($, engine, home)
  }
  await $.store.set('tools', { paths: found })

  return found
}
