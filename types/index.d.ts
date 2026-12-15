export type Engine = 'antigravity' | 'codex' | 'grok'
// What a chat goes to: one tool, the router, or Claude ('off').
export type Target = Engine | 'auto' | 'off'
export type Access = 'read' | 'edit' | 'full'
export type Team = 'solo' | 'review' | 'team' | 'council'
export type Ids = Record<Engine, string | null>
export type Pick = { model: string | null; effort: string | null }
export type Meter = { tokens: number | null; window: number | null }
export type Model = { id: string; efforts: string[]; window: number | null }
export type Catalog = Record<Engine, Model[]>
export type Week = { percent: number; resetsAt: string | null }
// resets: when the window refills, in milliseconds since 1970, when the tool says.
export type Limit = { label: string; percent: number; resets?: number }
export type Limits = Record<Engine, Limit[]> & { at: number; plans?: Partial<Record<Engine, string>> }
// How much of the bar shows: the whole panel, one slim bar, or a thin row with an arrow.
export type Size = 'full' | 'slim' | 'thin'
// Where the chat works: the project's name and its git branch.
export type Place = { project: string; branch: string | null; isCloud: boolean }
export type Tools = Record<Engine, string | null>
// What this chat has used of one tool, and that tool's limits when it first did.
export type Spend = { tokens: number; turns: number; base: Limit[] | null }
export type Weekly = { week: number; tokens: Record<Engine, number> }
export type ChatSettings = {
  access: Record<Engine, Access>
  team: Team
  compactAt: number
  // Connector calls run without asking. (An older `connectors` meant: ask before every call.)
  autoConnectors: boolean
}

declare module 'claude-code' {
  interface PluginState {
    switchboard: {
      ids: Ids
      bound: Target | null
      // The tool that answered last in this chat.
      last: Engine | null
      picks: Record<Engine, Pick>
      meters: Record<Engine, Meter>
      summaries: Record<Engine, string | null>
      spend: Record<Engine, Spend>
      settings: ChatSettings
      catalog: Catalog
      limits: Limits
      // Tokens each tool has used through Switchboard since Monday, in every chat.
      weekly: Weekly
      tools: Tools
      icons: Record<string, string>
      busy: string | null
      size: Size
      isPinned: boolean
      place: Place
      // The effort Claude's last reply was asked for.
      claudeEffort: string | null
      exempt: boolean
      // Asking before Full access: for this chat only, or for every chat.
      confirmFull: 'chat' | 'all' | null
      // The last request was probably stopped by the Access level.
      blocked: boolean
      // Full access in every chat, kept in the plugin's own store and mirrored here so the bar redraws.
      bypassAll: boolean
      // The Cockpit look is on and this app draws it.
      isLook: boolean
      // Which detail panels are open: limits, chat, tools, options.
      open: string[]
    }
  }
}
