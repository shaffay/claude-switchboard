import type { EngineInterface } from 'claude-code'

import { homeOf, isWindows } from './tools'

// Each tool's real icon is read from its own app on this computer; nothing is bundled.
const APPS: Record<string, string[]> = {
  claude: ['Claude'],
  codex: ['ChatGPT', 'Codex'],
  grok: ['Grok Build', 'Grok'],
  antigravity: ['Antigravity'],
}
const DAY_MS = 24 * 60 * 60_000
const SIPS = '/usr/bin/sips'
const PLUTIL = '/usr/bin/plutil'

async function iconOf($: EngineInterface, name: string, folders: string[], scratch: string): Promise<string | null> {
  for (const folder of folders) {
    for (const app of APPS[name] ?? []) {
      const base = `${folder}/${app}.app/Contents`
      if (!(await $.fs.exists(`${base}/Info.plist`))) continue
      try {
        const file = (await $.process.run([PLUTIL, '-extract', 'CFBundleIconFile', 'raw', '-o', '-', `${base}/Info.plist`])).stdout.trim()
        if (!file) continue
        const out = `${scratch}/switchboard-${name}.png`
        await $.process.run([SIPS, '-s', 'format', 'png', '-Z', '64', `${base}/Resources/${file.replace(/\.icns$/, '')}.icns`, '--out', out], { timeoutMs: 20_000 })
        const { base64 } = await $.fs.read(out, { as: 'bytes' })
        await $.process.run(['/bin/rm', '-f', out])
        if (base64) return base64
      } catch {
        // Not readable as an icon: try the next app.
      }
    }
  }

  return null
}

export const windowsIcons = (text: string): Record<string, string> => {
  try {
    const found = JSON.parse(text) as Record<string, unknown> | null
    return Object.fromEntries(Object.keys(APPS).flatMap(name => {
      const png = found?.[name]
      return typeof png === 'string' && /^[A-Za-z0-9+/=]+$/.test(png) ? [[name, png]] : []
    }))
  } catch {
    return {}
  }
}

async function readWindows($: EngineInterface): Promise<Record<string, string>> {
  const script = `${$.plugin.root}/scripts/windows_icons.ps1`
  try {
    return windowsIcons((await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { timeoutMs: 45_000 })).stdout)
  } catch {
    return {}
  }
}

export async function loadIcons($: EngineInterface): Promise<Record<string, string>> {
  const stored = (await $.store.get('icons')) as { at: number; png: Record<string, string> } | undefined
  const now = await $.clock.now()
  if (stored && now - stored.at < 7 * DAY_MS) return stored.png
  if (await isWindows($)) {
    const png = await readWindows($)
    if (Object.keys(png).length) await $.store.set('icons', { at: now, png })
    return png
  }
  if (!(await $.fs.exists(SIPS))) return {}

  const home = await homeOf($)
  const scratch = (await $.env.get('TMPDIR'))?.replace(/\/$/, '') ?? '/tmp'
  const png: Record<string, string> = {}
  for (const name of Object.keys(APPS)) {
    const found = await iconOf($, name, ['/Applications', `${home}/Applications`], scratch)
    if (found) png[name] = found
  }
  await $.store.set('icons', { at: now, png })

  return png
}
