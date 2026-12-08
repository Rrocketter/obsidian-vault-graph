import type { ClientId, ClientSnippet, SnippetProvider } from '../server/engine';

export type ConnectionKind = 'endpoint' | 'standalone';

export interface ClientOption {
	id: ClientId;
	label: string;
}

/** The clients of the "Client" dropdown, in display order. */
export const CLIENT_OPTIONS: readonly ClientOption[] = [
	{ id: 'claude-code', label: 'Claude Code' },
	{ id: 'claude-desktop', label: 'Claude Desktop' },
	{ id: 'cursor', label: 'Cursor' },
	{ id: 'vscode', label: 'VS Code' },
	{ id: 'codex', label: 'Codex' },
	{ id: 'generic', label: 'Other' },
];

export const CONNECTION_LABELS: Record<ConnectionKind, string> = {
	endpoint: 'Through this endpoint (Obsidian must be open)',
	standalone: 'Standalone server (works without Obsidian, needs Node.js)',
};

export interface SnippetContext {
	port: number;
	token: string;
	/** Vault folder, pinned into the standalone snippets. */
	vaultPath: string | null;
}

export function endpointUrl(port: number): string {
	return `http://127.0.0.1:${port}/mcp`;
}

/** The connection kinds a client can use. Claude Desktop has no endpoint option. */
export function availableConnections(provider: SnippetProvider, client: ClientId, context: SnippetContext): ConnectionKind[] {
	const kinds: ConnectionKind[] = [];
	if (provider.httpSnippet(client, { url: endpointUrl(context.port), token: context.token }) !== null) kinds.push('endpoint');
	kinds.push('standalone');
	return kinds;
}

/**
 * The snippet for one client and one connection kind. When the client
 * cannot use the endpoint, the standalone snippet is returned instead.
 */
export function buildSnippet(
	provider: SnippetProvider,
	client: ClientId,
	connection: ConnectionKind,
	context: SnippetContext,
): { snippet: ClientSnippet; connection: ConnectionKind } {
	if (connection === 'endpoint') {
		const snippet = provider.httpSnippet(client, { url: endpointUrl(context.port), token: context.token });
		if (snippet !== null) return { snippet, connection: 'endpoint' };
	}
	return {
		snippet: provider.stdioSnippet(client, context.vaultPath ? { vaultPath: context.vaultPath } : {}),
		connection: 'standalone',
	};
}
