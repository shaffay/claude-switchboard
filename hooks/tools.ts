import type { EngineInterface } from 'claude-code'

import type { Engine, Tools } from '../types'

export const NO_TOOLS: Tools = { antigravity: null, codex: null, grok: null }
export const ENGINES: readonly Engine[] = ['codex', 'grok', 'antigravity']

export const LABEL: Record<Engine, string> = {
  antigravity: 'Antigravity',
  codex: 'Codex',
  grok: 'Grok Build',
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

export async function homeOf($: EngineInterface): Promise<string> {
  return (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
}

async function lookup($: EngineInterface, engine: Engine, home: string): Promise<string | null> {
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
