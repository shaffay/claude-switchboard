import type { Engine, Limits, Tools } from '../types'
import { used } from './limits'

export type Route = { engine: Engine; effort: 'low' | 'medium' | 'high'; why: string }

const RULES: { why: string; engine: Engine; effort: Route['effort']; words: RegExp }[] = [
  {
    why: 'design and UI work',
    engine: 'antigravity',
    effort: 'high',
    words: /\b(ui|ux|design|redesign|layout|css|styl\w*|theme|animation|visual|screen|mockup|landing|responsive|icon|colou?r|font|glass|3d)\b/i,
  },
  {
    why: 'code and engineering work',
    engine: 'codex',
    effort: 'high',
    words: /\b(fix|bug|error|crash|refactor|implement|build|backend|api|endpoint|route|database|schema|migration|test|tests|security|performance|architecture|deploy|feature)\b/i,
  },
  {
    why: 'a quick question or lookup',
    engine: 'grok',
    effort: 'low',
    words: /\b(what|why|where|how|explain|find|search|summari[sz]e|list|show|translate|rename|commit message)\b/i,
  },
]

// Past this share of a limit, a tool is only used when the others are fuller.
export const NEARLY_FULL = 92

// Picks a tool for one message, among the tools that are installed.
export const route = (prompt: string, limits: Limits, previous: Engine | null, tools?: Tools): Route => {
  const ready = (['grok', 'antigravity', 'codex'] as const).filter(engine => !tools || tools[engine])
  const short = prompt.length < 160
  const matched = RULES.find(rule => rule.words.test(prompt) && ready.includes(rule.engine))
  // A short follow-up ("yes", "do it") stays where the work is.
  const wanted: Route =
    previous && short && !matched && ready.includes(previous)
      ? { engine: previous, effort: 'medium', why: 'follow-up' }
      : matched
        ? { engine: matched.engine, effort: matched.engine !== 'grok' && short ? 'medium' : matched.effort, why: matched.why }
        : { engine: ready.includes('codex') ? 'codex' : (ready[0] ?? 'codex'), effort: 'medium', why: 'general work' }

  if (used(limits, wanted.engine) < NEARLY_FULL) return wanted
  const roomiest = ready.toSorted((a, b) => used(limits, a) - used(limits, b))[0] ?? wanted.engine

  return { ...wanted, engine: roomiest, why: `${wanted.why}; its usual tool is near its limit` }
}
