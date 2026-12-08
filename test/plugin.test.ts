import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { test } from 'node:test';
import { FileSystemAdapter, Notice } from './stubs/obsidian';

// The plugin class with a fake app and the stub of the obsidian module.
// Skipped when the engine cannot be resolved, because main.ts imports it.
type PluginModule = typeof import('../src/main');
let mod: PluginModule | null = null;
let skipReason: string | false = false;
try {
	mod = await import('../src/main');
} catch (error) {
	skipReason = `main.ts cannot be loaded (${error instanceof Error ? error.message : String(error)})`;
}

async function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = net.createServer();
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			server.close(() => resolve(port));
		});
	});
}

function fakeApp(vaultPath: string) {
	const secrets = new Map<string, string>();
	return {
		secrets,
		vault: { adapter: new FileSystemAdapter(vaultPath), configDir: '.obsidian' },
		secretStorage: {
			getSecret: (id: string) => secrets.get(id) ?? null,
			setSecret: (id: string, secret: string) => void secrets.set(id, secret),
		},
		workspace: { onLayoutReady: () => {} },
	};
}

function status(port: number, token?: string): Promise<number> {
	return new Promise((resolve, reject) => {
		const headers: Record<string, string> = { 'Content-Type': 'application/json' };
		if (token) headers.Authorization = `Bearer ${token}`;
		const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', agent: false, headers }, (res) => {
			res.resume();
			res.on('end', () => resolve(res.statusCode ?? 0));
		});
		req.on('error', reject);
		req.end('{}');
	});
}

test('plugin: registers three commands without default hotkeys', { skip: skipReason }, async () => {
	const Plugin = mod!.default;
	const plugin = new Plugin(fakeApp('/tmp/none') as never, { id: 'vault-graph-mcp' } as never);
	await plugin.onload();
	assert.deepEqual(
		(plugin as unknown as { commands: { id: string; hotkeys?: unknown }[] }).commands.map((c) => c.id),
		['restart-endpoint', 'copy-endpoint-address', 'copy-claude-code-setup'],
	);
	assert.ok((plugin as unknown as { commands: { hotkeys?: unknown }[] }).commands.every((c) => c.hotkeys === undefined));
	plugin.onunload();
});

test('plugin: first start pins the port, shows a notice and keeps the token out of data.json', { skip: skipReason }, async () => {
	const Plugin = mod!.default;
	const app = fakeApp(`${process.cwd()}/test/fixtures/vault`);
	const plugin = new Plugin(app as never, { id: 'vault-graph-mcp' } as never);
	const base = await freePort();
	await plugin.onload();
	plugin.settings.port = base;
	const before = Notice.messages.length;
	await plugin.restart();
	try {
		const token = plugin.accessToken();
		assert.ok(token && token.length === 43);
		assert.equal(plugin.settings.portPinned, true);
		assert.equal(plugin.settings.port, plugin.host.view().port);
		assert.equal(Notice.messages.length, before + 1);
		assert.equal(await status(plugin.settings.port), 401);
		const saved = (plugin as unknown as { saved: unknown[] }).saved;
		assert.ok(saved.length >= 1);
		assert.equal(JSON.stringify(saved).includes(token), false);
		assert.equal(app.secrets.size, 1);
	} finally {
		plugin.onunload();
		await plugin.host.stop();
	}
});

test('plugin: disabling frees the port and regenerating replaces the token', { skip: skipReason }, async () => {
	const Plugin = mod!.default;
	const app = fakeApp(`${process.cwd()}/test/fixtures/vault`);
	const plugin = new Plugin(app as never, { id: 'vault-graph-mcp' } as never);
	await plugin.onload();
	plugin.settings.port = await freePort();
	plugin.settings.portPinned = true;
	await plugin.restart();
	const port = plugin.settings.port;
	const first = plugin.accessToken();
	assert.equal(await status(port, 'x'.repeat(43)), 401);
	await plugin.regenerateAccessToken();
	const second = plugin.accessToken();
	assert.notEqual(first, second);
	await plugin.setEnabled(false);
	await assert.rejects(status(port));
	assert.equal(plugin.host.view().state, 'stopped');
	await plugin.host.stop();
});

test('plugin: a vault without a folder is unavailable', { skip: skipReason }, async () => {
	const Plugin = mod!.default;
	const app = fakeApp('/x');
	(app.vault as { adapter: unknown }).adapter = {};
	const plugin = new Plugin(app as never, { id: 'vault-graph-mcp' } as never);
	await plugin.onload();
	await plugin.restart();
	assert.equal(plugin.host.view().state, 'unavailable');
	assert.equal(plugin.accessToken(), null);
	plugin.onunload();
});

test('plugin: unloading before the layout is ready starts nothing', { skip: skipReason }, async () => {
	const Plugin = mod!.default;
	const app = fakeApp(`${process.cwd()}/test/fixtures/vault`);
	let ready: (() => void) | null = null;
	app.workspace.onLayoutReady = ((callback: () => void) => {
		ready = callback;
	}) as never;
	const plugin = new Plugin(app as never, { id: 'vault-graph-mcp' } as never);
	await plugin.onload();
	plugin.onunload();
	(ready as (() => void) | null)?.();
	await new Promise((resolve) => setTimeout(resolve, 2300));
	assert.equal(plugin.host.view().state, 'stopped');
});
