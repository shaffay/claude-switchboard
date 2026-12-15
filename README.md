<p align="center"><img src="assets/icon.png" alt="Switchboard" width="120"></p>

# Switchboard for Claude

**Run your Claude Code chats on Codex, Grok Build or Antigravity, from the same text box, without spending your Claude limit.**

Switchboard adds a control bar above the prompt in the Claude desktop app and Claude Code. One click sends a chat to another coding tool you already pay for. Your project rules, memory notes and skills go with it, so the other tool works the way Claude does. Replies come back into the same chat.

## What you get

- **One-click switching.** Logos for Claude, ✦ Auto, Codex, Grok Build and Antigravity. The logos are read from the apps installed on your computer; nothing is bundled.
- **Two sizes, and out of the way.** The whole Model Control Center, or one slim bar with the tool, its model and the rings. ⌃ folds the panel to the slim bar, and ⌄ on the slim bar tucks it away behind the message box. New chats open as you left the last one; press the pin to always open them expanded.
- **Live progress.** Follow the current step and elapsed time in the bar, at any size. The chat shows activity as the tool reports it.
- **The Cockpit look.** Dark glass with cyan and violet light for the bar, and a matching theme for the whole chat: the background, your messages and the message box. It is dark, and on by default. Turn it off under Options or with `/switch look off`, and the bar goes back to the app's own colours, light or dark.
- **Ring cards.** How full the chat is in tokens, the 5-hour limit (or Claude's week), and the selected tool's week or month, with the time left until each limit resets. If you use the skins plugin, its own usage row steps aside while the bar is open, since it shows the same rings.
- **Active model.** Press the card to see who can answer, with each tool's plan and usage, and pick one.
- **Quick actions.** Limits, This chat, Tools and Options open a panel above the bar. Limits fetches fresh figures.
- **Usage of this chat.** How many messages and tokens this chat has used on each tool, and how far that moved the tool's own limit.
- **Every limit at a glance.** Claude, Codex, Grok Build and Antigravity, read from each tool's own usage report. No tokens or logins are read by the plugin.
- **Auto.** Picks a tool per message: design work to Antigravity, code work to Codex, quick questions to Grok Build. It skips a tool that is nearly at its limit and any tool that is not installed.
- **Clear permissions.** A coloured button in the bar shows the level and steps through it: Read only (blue), Edit only (violet; edits files, runs no commands), Full access (gold; edits, commands, `git push`; asks you to confirm first). If a request is stopped by the level, the bar says so and offers one click to allow Full access. Turn on **Full access in every chat** under Options to bypass permissions everywhere.
- **Model and effort per tool.**
- **Ultra modes.** Build + review (a second tool checks the first), Plan + build + review, or Ask all three.
- **Compact.** One button, for the selected tool or for Claude's own chat, or Auto-compact at 50k, 100k, 200k or 400k tokens. The old conversation becomes a short summary that opens a fresh, small one.
- **A reserve for Claude.** Other chats stop at 95% of your weekly Claude limit so the last 5% stays free for switching. `/reserve 10` changes it, `/reserve off` removes it. It only applies when another tool is installed.
- **Everything Claude has, by default.** Codex, Grok Build and Antigravity use the connectors and MCP servers of your Claude app (Gmail, Linear, Drive and so on), your Claude skills, your `CLAUDE.md` rules and Claude's memory notes, as tools of their own. They call them without asking. A chat on Read only can only look things up. Turn it off under Options.
- **Answers as they are written.** Grok Build and Antigravity write into the chat word by word, as Claude does. Codex hands its answer over whole.
- **Works after a restart.** Every chat remembers its tool, model, access and usage.

## Install

You need the Claude desktop app or Claude Code (a recent version; the bar needs 2.1.345 or later), and at least one of the tools below, signed in once.

```bash
claude plugin marketplace add shaffay/claude-switchboard
claude plugin install switchboard@claude-switchboard
```

Or inside Claude: `/plugin marketplace add shaffay/claude-switchboard`, then `/plugin install switchboard@claude-switchboard`.

Restart the app. The bar appears in every chat. There is nothing to configure and no prompt to paste.

| Tool | Where it comes from |
|---|---|
| Codex | OpenAI Codex CLI (`codex`) or the ChatGPT desktop app, which includes it |
| Grok Build | xAI's `grok` CLI |
| Antigravity | Google's `agy` CLI |

Switchboard finds them in the usual places (`~/.local/bin`, Homebrew, npm, the ChatGPT app) and on your `PATH`. A tool that is missing is shown faded, and choosing it says what to install.

## Use

- Click a logo to send the **chat** to that tool. Click Claude to return.
- Type as usual. Replies appear in the chat.
- `/switch codex`, `/switch grok`, `/switch antigravity`, `/switch auto`, `/switch claude`
- `/cx`, `/gk`, `/ag` ask one tool a single question and leave the chat where it is.
- A message with a line such as `SWITCH:antigravity gemini-4-carbon high` sets the tool, model and effort of a chat. `SWITCH:claude` hands it back.
- `/switch doctor` lists what was found on this computer, with each tool's limits.
- While another tool is selected, the model and effort pickers under the text box are ignored; use the bar's own.

## How it works

Switchboard is a Claude Code mod. When a chat is switched, it answers the turn itself by running the other tool's own command line (`codex exec`, `grok -p`, `agy -p`) and returns the text, so no request goes to Claude. The first message to a tool carries your `CLAUDE.md` / `AGENTS.md` files and your Claude memory notes; a tool joining an ongoing chat also gets the recent messages. Connectors and skills reach the tools through a small MCP server, `scripts/claude_mcp.py`, that each of them starts. It holds no login: every call goes back to the Claude app, which makes it. Limits come from `codex app-server`, `grok usage` and `agy usage`.

## Good to know

- **Access.** Read only is the default. Edit only lets the tool change files but not run commands, so `git push` is refused. Full access (bypass) lets it run any command without asking. It is off until you confirm. `/switch full` and `/switch bypass` do the same from the keyboard.
- **Privacy.** What you type, and the recent chat when you switch, is sent to the provider of the tool you pick, under that provider's terms.
- **Connectors are on from the start, and nobody is asked before a call.** On Read only, the default, a tool can call only what looks things up, judged by the tool's name (`list_issues`, `search_threads`). On Edit only or Full access it can also send, post and delete. Each call is shown in the chat, and a tool you have blocked for Claude stays blocked.
- **One entry in two tools' settings.** Grok Build and Antigravity take MCP servers only from their own settings, so Switchboard adds one there, `claude_app`, the first time you use them. It offers nothing when you use those tools by themselves. To remove it: `grok mcp remove claude_app`, `agy mcp remove claude_app`. Codex needs no entry.
- Images and attachments are not passed to the other tools.
- On Linux the logos are drawn as plain stand-ins. The Codex limit reader and the connectors need Python (`python3`, or `python` on Windows). On Windows only `.exe` installs are found, including the Codex inside the ChatGPT app. Tested on macOS with Codex, Grok Build 2.0 and Antigravity 1.5.

## Develop

```bash
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## License

MIT. Codex, ChatGPT and OpenAI belong to OpenAI. Grok and xAI belong to xAI. Antigravity and Google belong to Google. Claude and Anthropic belong to Anthropic. This project is independent and is not affiliated with or endorsed by any of them.
