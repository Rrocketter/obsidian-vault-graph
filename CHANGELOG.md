# Changelog

## 0.1.0

First release.

- Serves the link graph of the current vault as an MCP endpoint on `http://127.0.0.1:27823/mcp` (streamable HTTP, bearer token).
- Ten read-only tools from the `vault-graph-mcp` engine: overview, search, read note, list notes, links, neighbours, subgraph, find path, related notes, graph report.
- Settings tab with status, port, access token and ready-made configuration for Claude Code, Claude Desktop, Cursor, VS Code, Codex and other clients.
- Commands: restart endpoint, copy endpoint address, copy setup for Claude Code.
- Status bar item.
- Keyword search only. No embeddings, no cache, no writes, no outgoing network requests.
