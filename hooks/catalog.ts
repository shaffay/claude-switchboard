import type { EngineInterface } from 'claude-code'

import type { Catalog, Meter, Model, Tools } from '../types'
import { homeOf, isWindows } from './tools'

export const NO_CATALOG: Catalog = { antigravity: [], codex: [], grok: [] }
export const NO_METER: Meter = { tokens: null, window: null }
const EFFORT = /-(low|medium|high|xhigh|max)$/

async function output($: EngineInterface, argv: string[]) {
  try {
    return (await $.process.run(argv, { timeoutMs: 60_000 })).stdout
  } catch {
    return ''
  }
}

async function textOf($: EngineInterface, path: string): Promise<string> {
  try {
    return await $.fs.read(path)
  } catch {
    return ''
  }
}

async function codexHome($: EngineInterface): Promise<string> {
  return (await $.env.get('CODEX_HOME')) ?? `${await homeOf($)}/.codex`
}

// `agy models` prints "gemini-4-neon-high<tab>label": one model per family.
export const agyModels = (text: string): Model[] => {
  const families = new Map<string, string[]>()
  for (const line of text.split('\n')) {
    const [id, label] = line.split('\t')
    if (!id || !label) continue
    const effort = EFFORT.exec(id)?.[1]
    const family = id.replace(EFFORT, '')
    families.set(family, [...(families.get(family) ?? []), ...(effort ? [effort] : [])])
  }

  return [...families].map(([id, efforts]) => ({ id, efforts, window: null }))
}

export const grokModels = (text: string): Model[] =>
  text.split('\n').flatMap(line => {
    const id = /^\s+[-*] (\S+)/.exec(line)?.[1]
    return id && id !== 'default' ? [{ id, efforts: ['low', 'medium', 'high', 'xhigh'], window: null }] : []
  })

type CodexModel = {
  slug?: string
  visibility?: string
  context_window?: number
  supported_reasoning_levels?: { effort: string }[]
}

export const codexModels = (text: string): Model[] => {
  try {
    const data = JSON.parse(text) as { models?: CodexModel[] }
    return (data.models ?? []).flatMap(one =>
      one.slug && one.visibility === 'list'
        ? [{
            id: one.slug,
            efforts: (one.supported_reasoning_levels ?? []).map(level => level.effort),
            window: one.context_window ?? null,
          }]
        : [],
    )
  } catch {
    return []
  }
}

export async function loadCatalog($: EngineInterface, tools: Tools): Promise<Catalog> {
  const [antigravity, codex, grok] = await Promise.all([
    tools.antigravity ? output($, [tools.antigravity, 'models']) : '',
    tools.codex ? textOf($, `${await codexHome($)}/models_cache.json`) : '',
    tools.grok ? output($, [tools.grok, 'models']) : '',
  ])

  return { antigravity: agyModels(antigravity), codex: codexModels(codex), grok: grokModels(grok) }
}

// Codex writes exact context figures into its own session file.
export async function codexMeter($: EngineInterface, id: string): Promise<Meter> {
  const home = await codexHome($)
  if (!/^[\w-]+$/.test(id)) return NO_METER
  const onWindows = await isWindows($)
  const found = onWindows
    ? await output($, ['where.exe', '/R', `${home}/sessions`.replaceAll('/', '\\'), `*${id}.jsonl`])
    : await output($, ['/usr/bin/find', `${home}/sessions`, '-name', `*${id}.jsonl`])
  const file = found.trim().split(/\r?\n/)[0]
  if (!file) return NO_METER
  const rows = onWindows
    ? await output($, ['findstr.exe', '/L', '/C:token_count', file])
    : await output($, ['/usr/bin/grep', '"token_count"', file])
  const last = rows.trim().split(/\r?\n/).at(-1)
  try {
    const { payload } = JSON.parse(last ?? '') as {
      payload: { info?: { last_token_usage?: { total_tokens?: number }; model_context_window?: number } }
    }
    return {
      tokens: payload.info?.last_token_usage?.total_tokens ?? null,
      window: payload.info?.model_context_window ?? null,
    }
  } catch {
    return NO_METER
  }
}
