import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableConnections, buildSnippet, CLIENT_OPTIONS, endpointUrl } from '../src/ui/snippets';
import type { ClientId, SnippetProvider } from '../src/server/engine';

// A provider with the same shape as the engine: Claude Desktop has no HTTP snippet.
const provider: SnippetProvider = {
	httpSnippet: (client, options) =>
		client === 'claude-desktop'
			? null
			: { client, label: client, language: 'json', target: 'http target', text: `http ${client} ${options.url} ${options.token}` },
	stdioSnippet: (client, options) => ({
		client,
		label: client,
		language: 'shell',
		target: 'stdio target',
		text: `stdio ${client} ${options?.vaultPath ?? '-'}`,
	}),
};
const context = { port: 27823, token: 'T'.repeat(43), vaultPath: '/v' };

test('the endpoint address uses the loopback address and the port', () => {
	assert.equal(endpointUrl(27823), 'http://127.0.0.1:27823/mcp');
});

test('six clients are offered, in order', () => {
	assert.deepEqual(
		CLIENT_OPTIONS.map((option) => option.id),
		['claude-code', 'claude-desktop', 'cursor', 'vscode', 'codex', 'generic'],
	);
});

test('Claude Desktop gets only the standalone connection', () => {
	assert.deepEqual(availableConnections(provider, 'claude-desktop', context), ['standalone']);
	for (const client of CLIENT_OPTIONS.filter((option) => option.id !== 'claude-desktop')) {
		assert.deepEqual(availableConnections(provider, client.id, context), ['endpoint', 'standalone']);
	}
});

test('the endpoint snippet carries the url and the token', () => {
	const result = buildSnippet(provider, 'cursor', 'endpoint', context);
	assert.equal(result.connection, 'endpoint');
	assert.equal(result.snippet.text, `http cursor http://127.0.0.1:27823/mcp ${context.token}`);
});

test('the standalone snippet pins the vault path and carries no token', () => {
	const result = buildSnippet(provider, 'codex', 'standalone', context);
	assert.equal(result.connection, 'standalone');
	assert.equal(result.snippet.text, 'stdio codex /v');
	assert.equal(result.snippet.text.includes(context.token), false);
});

test('asking for an endpoint snippet where none exists falls back to standalone', () => {
	const result = buildSnippet(provider, 'claude-desktop' as ClientId, 'endpoint', context);
	assert.equal(result.connection, 'standalone');
});
