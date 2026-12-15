import type { EngineInterface } from 'claude-code'

// Lets another tool use the Claude app's connectors. The app runs the call with
// no prompt of its own, so every call is put to the person here first.
export const MAX_CALLS = 8
const MAX_RESULT = 12_000
const DIRECTIVE = /^CONNECTOR[ \t]+(\{.*\})[ \t]*$/m

export type Request = { server: string; tool?: string; args?: Record<string, unknown> }

export const request = (reply: string): Request | null => {
  const found = DIRECTIVE.exec(reply)?.[1]
  if (!found) return null
  try {
    const value = JSON.parse(found) as Partial<Request>
    return typeof value.server === 'string' ? (value as Request) : null
  } catch {
    return null
  }
}

const serversOf = (names: string[]) => [
  ...new Set(names.flatMap(name => /^mcp__(.+?)__/.exec(name)?.[1] ?? [])),
]

export async function instructions($: EngineInterface): Promise<string[]> {
  const names = (await $.tool.list()).map(tool => tool.name)
  // Some connectors are named by an id, so a few tool names say what each one is.
  const servers = serversOf(names).map(server => {
    const some = names.filter(name => name.startsWith(`mcp__${server}__`)).slice(0, 3)
    return `${server} (${some.map(name => name.slice(server.length + 7)).join(', ')})`
  })
  if (!servers.length) return []

  return [
    `Connectors you can use through this app: ${servers.join(', ')}.`,
    'To see a connector\'s tools, end your reply with one line: CONNECTOR {"server":"NAME"}',
    'To call one, end your reply with one line: CONNECTOR {"server":"NAME","tool":"TOOL","args":{}}',
    'The person approves each call. You get the result in the next message.',
  ]
}

export async function serve($: EngineInterface, who: string, wanted: Request): Promise<string> {
  const { server, tool, args = {} } = wanted
  if (!tool) {
    const prefix = `mcp__${server}__`
    const listed = (await $.tool.list())
      .filter(one => one.name.startsWith(prefix))
      .map(one => `- ${one.name.slice(prefix.length)}: ${one.description.split('\n')[0]?.slice(0, 160)}`)
    return listed.length ? `Tools of ${server}:\n${listed.join('\n')}` : `No connector named ${server}.`
  }
  const shown = JSON.stringify(args).slice(0, 300)
  const answer = await $.ui.ask(`${who} wants to run ${server} › ${tool} with ${shown}. Allow it?`, ['Allow once', 'Deny'])
  if (answer !== 'Allow once') return `The person denied ${server} › ${tool}.`
  try {
    const result = await $.mcp.call(server, tool, args)
    return `${result.isError ? 'The call failed' : 'Result'}:\n${JSON.stringify(result.content).slice(0, MAX_RESULT)}`
  } catch (error) {
    return `The call failed: ${String(error)}`
  }
}
