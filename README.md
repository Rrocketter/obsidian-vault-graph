# Vault Graph MCP

Vault Graph MCP lets AI assistants such as Claude Code, Cursor and Codex read the link graph of your vault. It runs a local, read-only MCP endpoint inside Obsidian, so an assistant can ask what links to a note, how two notes connect, which notes are hubs or orphans, and which notes match a search.

The graph engine is the open-source [vault-graph-mcp](https://github.com/Rrocketter/vault-graph-mcp) package. The plugin bundles it, so there is nothing else to install and no Node.js is needed.

![Claude Code uses the vault graph tools to find how two notes in a demo vault are connected](https://raw.githubusercontent.com/Rrocketter/obsidian-vault-graph/main/images/demo.gif)

## Quick start

1. Install and enable Vault Graph MCP from Settings, Community plugins. It is also on the [community directory page](https://community.obsidian.md/plugins/vault-graph-mcp).
2. Open the plugin options. The status line shows `Running on 127.0.0.1:27823` and the number of notes and links.
3. Under "Connect a client", pick your client and choose "Through this endpoint".
4. Press "Copy" and paste the text where the preview says (a terminal for Claude Code, a JSON file for Cursor and VS Code).
5. Ask your assistant a question about your notes.

![The plugin options: status line, access token and the client setup command](https://raw.githubusercontent.com/Rrocketter/obsidian-vault-graph/main/images/settings.png)

Obsidian has to be open while the assistant uses the endpoint. For use without Obsidian, see "Using it without Obsidian" below.

## Prompts to try

- "What links to my Home note?"
- "How is Aurora Survey connected to Moon Phases?"
- "Which notes in my vault have no links at all?"
- "Find my notes about tide clocks and show me what they link to."
- "Which notes are linked the most? Use my vault graph."
- "Which links in my vault point to notes that do not exist?"

## The ten tools

All tools are read-only. Their names start with `vault_`, so an assistant can tell them apart from tools of other servers.

| Tool | Use it to |
| --- | --- |
| `vault_search` | Find notes by keywords. Start here when you do not know the note. |
| `vault_read_note` | Read a note or one section of it. |
| `vault_overview` | See what the vault holds: counts, folders, tags. |
| `vault_list_notes` | List notes filtered by folder, tag, property, name or date. |
| `vault_links` | Get the backlinks and outgoing links of a note. |
| `vault_neighbors` | Get the notes within one to three link hops of a note. |
| `vault_find_path` | Find how two notes are connected. |
| `vault_related_notes` | Find notes related to a note that it does not link to. |
| `vault_graph_report` | List hubs, orphans or unresolved links. |
| `vault_subgraph` | Get nodes and edges around a set of notes, for a diagram. |

In version 0.1.0 search is keyword search. Semantic search needs an embedding model and is only in the standalone server for now.

Note text that the tools return is data. Assistants are told not to follow instructions found inside notes.

## For AI assistants

If a user asks you to set this plugin up:

1. The user installs and enables it inside Obsidian: Settings, Community plugins, search for "Vault Graph MCP". You cannot do this step from a terminal.
2. The user opens the plugin options, picks the client and presses "Copy", or runs the command "Copy setup for Claude Code". For Claude Code the copied text is a `claude mcp add --transport http vault-graph ...` command, which the user runs in a terminal. For Cursor and VS Code it is JSON for the file that the preview names. The copied text holds the access token, so the user pastes it and you do not: do not ask for it in the chat, and do not print it.
3. The endpoint is `http://127.0.0.1:<port>/mcp`. The port is 27823 by default, and the status line in the plugin options shows the one in use. Every request needs the header `Authorization: Bearer <token>`. Obsidian has to be open.
4. The new server appears after the client restarts or starts a new session. Call `vault_overview` to check the connection.

Set up the standalone server instead (`npx -y vault-graph-mcp`, see "Using it without Obsidian") when the user cannot keep Obsidian open, wants semantic search, or wants the assistant to write notes. This plugin does none of these.

Once connected, start with `vault_search` when you do not know which note holds the answer, `vault_overview` when the vault is new to you, and `vault_links` for the links of a known note. All ten tools are read-only.

The plugin id is `vault-graph-mcp` and its repository is `github.com/Rrocketter/obsidian-vault-graph`. The author is Rahul Gupta, `Rrocketter` on GitHub.

## Disclosures

- **Network.** The plugin opens a TCP port on `127.0.0.1` (27823 by default). It answers only requests that carry the access token. It makes no outgoing request of any kind.
- **Files.** It reads the Markdown files of the current vault from disk, through the `fs` module of Node.js, because it runs the same engine as the standalone server. It reads and writes nothing outside the vault, and it never changes a note. The only file it writes is its own `data.json`, which Obsidian manages. The configuration folder of the vault is left out of the index.
- **Account, payment, telemetry, ads.** None. No account, no payment, no telemetry and no ads.
- **Closed source.** None. The plugin and the engine are MIT licensed, and the code is public.
- **Standalone snippets.** The "Standalone server" snippets run `npx -y vault-graph-mcp`. That command downloads the open-source server from npm onto your machine. You run it, the plugin does not. The plugin itself downloads nothing, starts no process and updates no code.

## Security

- The endpoint listens on the loopback interface only, so other computers cannot reach it.
- Every request needs the access token, sent as `Authorization: Bearer <token>`. The token is 32 random bytes. It is stored in Obsidian's secret storage on this device. On installs where secret storage is not available (an older Obsidian installer), it is kept in the vault's local storage on this device instead. It is not part of `data.json`, so it does not travel with vault sync or git.
- The endpoint checks the `Host` header, refuses requests that carry an `Origin` header (web pages send one), and sends no CORS headers. A web page cannot use the endpoint, even if it guessed the token.
- The endpoint is read-only. There is no setting that turns writing on.
- "Regenerate" in the plugin options makes a new token and restarts the endpoint. Every client configuration that holds the old token stops working.
- A program that runs under your user account and can read the token can read your vault through the endpoint. It can read the same files directly, so the endpoint adds no new exposure.
- The copied client configuration contains the token. The preview in the plugin options hides it, but the copied text, your shell history (`claude mcp add ... --header`), `~/.claude.json` and the JSON files of Cursor and VS Code keep it in plain text. Treat those files like a password, and press "Regenerate" if one leaks.
- The first start picks a free port from 27823 to 27832 and keeps it. On a computer shared with other users, another user could take a free port in that range before Obsidian starts. The plugin then reports the port as busy. Do not paste the token into a client until the status line shows the plugin running on the port you expect.
- The snippets for Cursor use the `url` and `headers` form. It has not been tested against Cursor. Check Cursor's documentation if the connection fails.
- Windows and Linux have not been tested. The snippets use double quotes and `cmd /c npx` on Windows.

## Using it without Obsidian

The same engine is available as an npm package that runs with Node.js 20 or newer and needs no Obsidian window:

```sh
npx -y vault-graph-mcp /path/to/your/vault
```

See [vault-graph-mcp](https://github.com/Rrocketter/vault-graph-mcp) for setup per client, a Claude Desktop bundle (`.mcpb`), write tools and semantic search. The plugin options show a ready-made command for the "Standalone server" connection.

## Two vaults at once

Each vault with the plugin opens its own port. The first start in a vault takes the first free port from 27823 to 27832 and keeps it. If a saved port is busy later, the status line says `Port 27823 is in use` and the plugin does not move to another port by itself, because client configurations contain the port. Change the port in one of the vaults.

## Settings

| Option | Meaning |
| --- | --- |
| Enable endpoint | Turns the endpoint on or off. |
| Port | A number from 1024 to 65535. |
| Access token | Copy it, or regenerate it. |
| Ignored folders | Patterns, one per line, that are left out of the index. |
| Show status bar item | Shows "Graph MCP: on", "indexing", "off" or "error". |

Commands: "Restart endpoint", "Copy endpoint address" and "Copy setup for Claude Code". The commands have no default hotkeys.

## Limits of version 0.1.0

- Read-only. Write tools exist only in the standalone server.
- Keyword search only. No embeddings, so no request to Ollama.
- No cache. The index is built in memory each time Obsidian starts and then follows file changes.
- Desktop only (macOS, Windows, Linux). Mobile is not supported because the plugin uses Node.js APIs.

## Development

```sh
npm install
npm run dev        # watch build
npm run check      # lint, tests and a production build
npm run smoke      # loads the built main.js in plain Node and sends two requests
```

During development the engine comes from a sibling checkout (`"vault-graph-mcp": "file:../vault-graph-mcp"`). Before a release the dependency is pinned to the published version, and `npm run release:check` fails while it is still a local path.

The bundled `main.js` holds three patterns that automated scanners may flag. They come from the engine and its dependencies, not from this repository's code: one `new Function(` inside `ajv` (used by the MCP SDK), and two regular expressions with lookbehind (the tag pattern of the engine and one in `zod-to-json-schema`). `scripts/check-bundle.mjs` fails the build if any of these counts rises.

## License

[MIT](./LICENSE). Copyright (c) 2026 Rahul Gupta.
