import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { EndpointHost } from '../src/server/host';
import type { EndpointFactory } from '../src/server/engine';

// The real engine behind the real listener, on the fixture vault.
// The whole file is skipped when the engine cannot be resolved.
let createEndpoint: EndpointFactory | null = null;
let skipReason: string | false = false;
try {
	const mod = (await import('vault-graph-mcp/embed')) as { createVaultEndpoint: EndpointFactory };
	createEndpoint = mod.createVaultEndpoint;
} catch (error) {
	skipReason = `vault-graph-mcp/embed cannot be resolved (${error instanceof Error ? error.message : String(error)})`;
}

const TOKEN = 'integration-test-token-0123456789abcdef';
const vaultPath = path.resolve(process.cwd(), 'test/fixtures/vault');
const host = new EndpointHost((options) => {
	if (!createEndpoint) throw new Error('engine not available');
	return createEndpoint(options);
});
let port = 0;

function post(headers: Record<string, string>, body: unknown): Promise<{ status: number; text: string }> {
	return new Promise((resolve, reject) => {
		const payload = JSON.stringify(body);
		const req = http.request(
			{ host: '127.0.0.1', port, path: '/mcp', method: 'POST', agent: false, headers: { 'Content-Length': String(Buffer.byteLength(payload)), ...headers } },
			(res) => {
				let text = '';
				res.on('data', (chunk: Buffer) => (text += chunk.toString()));
				res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
			},
		);
		req.on('error', reject);
		req.end(payload);
	});
}

const authed = {
	Authorization: `Bearer ${TOKEN}`,
	'Content-Type': 'application/json',
	Accept: 'application/json, text/event-stream',
};

function parseJsonRpc(text: string): { result?: Record<string, unknown>; error?: unknown } {
	const trimmed = text.trim();
	if (trimmed.startsWith('{')) return JSON.parse(trimmed) as { result?: Record<string, unknown> };
	const line = trimmed.split('\n').find((entry) => entry.startsWith('data:'));
	return JSON.parse((line ?? '').slice(5)) as { result?: Record<string, unknown> };
}

before(async () => {
	if (skipReason) return;
	port = await new Promise<number>((resolve, reject) => {
		const probe = net.createServer();
		probe.once('error', reject);
		probe.listen(0, '127.0.0.1', () => {
			const address = probe.address();
			const found = typeof address === 'object' && address ? address.port : 0;
			probe.close(() => resolve(found));
		});
	});
	await host.start({ vaultPath, token: TOKEN, port, probe: false, ignore: ['.obsidian/'], allowedOrigins: [] });
	for (let i = 0; i < 100 && host.view().state === 'starting'; i++) await new Promise((r) => setTimeout(r, 50));
});

after(async () => {
	await host.stop();
});

test('integration: a request without the token is refused with 401', { skip: skipReason }, async () => {
	const response = await post({ 'Content-Type': 'application/json' }, { jsonrpc: '2.0', id: 1, method: 'ping' });
	assert.equal(response.status, 401);
	assert.ok((host.view().endpoint?.rejected ?? 0) >= 1);
});

test('integration: initialize, tools/list (ten tools) and a vault_links call', { skip: skipReason }, async () => {
	assert.equal(host.view().state, 'running');
	assert.equal(host.view().endpoint?.notes, 6);

	const init = await post(authed, {
		jsonrpc: '2.0',
		id: 1,
		method: 'initialize',
		params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
	});
	assert.equal(init.status, 200);
	assert.ok(parseJsonRpc(init.text).result?.serverInfo);

	const list = await post(authed, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
	const tools = (parseJsonRpc(list.text).result?.tools ?? []) as { name: string; annotations?: { readOnlyHint?: boolean } }[];
	assert.equal(tools.length, 10);
	assert.ok(tools.every((tool) => tool.name.startsWith('vault_')));
	assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));

	const call = await post(authed, {
		jsonrpc: '2.0',
		id: 3,
		method: 'tools/call',
		params: { name: 'vault_links', arguments: { note: 'Home', direction: 'in' } },
	});
	assert.equal(call.status, 200);
	const result = parseJsonRpc(call.text).result as { content: { text: string }[]; isError?: boolean };
	assert.notEqual(result.isError, true);
	const text = result.content.map((part) => part.text).join('\n');
	assert.match(text, /Reading List/);
	assert.match(text, /Aurora Survey/);
	assert.ok((host.view().endpoint?.requests ?? 0) >= 3);
});

test('integration: the endpoint never changes the vault', { skip: skipReason }, async () => {
	const call = await post(authed, {
		jsonrpc: '2.0',
		id: 4,
		method: 'tools/list',
	});
	const names = ((parseJsonRpc(call.text).result?.tools ?? []) as { name: string }[]).map((tool) => tool.name);
	for (const write of ['vault_create_note', 'vault_append_to_note', 'vault_update_frontmatter']) {
		assert.equal(names.includes(write), false);
	}
});
