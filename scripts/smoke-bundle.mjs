// Loads the built main.js in plain Node with a fake "obsidian" module, starts the
// plugin on a throwaway copy of the fixture vault and sends two requests.
// It shows that the CommonJS bundle runs outside the repository's node_modules.
import { createRequire } from 'node:module';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const root = process.cwd();
if (!existsSync(path.join(root, 'main.js'))) {
	console.error('smoke: main.js is missing. Run npm run build first.');
	process.exit(1);
}

class FakePlugin {
	constructor(app, manifest) {
		this.app = app;
		this.manifest = manifest;
		this.saved = null;
	}
	loadData() { return Promise.resolve(null); }
	saveData(data) { this.saved = JSON.stringify(data); return Promise.resolve(); }
	addSettingTab() {}
	addCommand() {}
	addStatusBarItem() {
		return { addClass() {}, toggleClass() {}, setText() {}, setAttribute() {} };
	}
	register() {}
	registerDomEvent() {}
}
class FileSystemAdapter {
	constructor(base) { this.base = base; }
	getBasePath() { return this.base; }
}
const fakeObsidian = {
	Plugin: FakePlugin,
	PluginSettingTab: class {},
	Setting: class {},
	Notice: class {},
	FileSystemAdapter,
	normalizePath: (value) => value.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '') || '/',
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
	return request === 'obsidian' ? fakeObsidian : originalLoad.call(this, request, ...rest);
};

// main.js is CommonJS, but package.json says "type": "module", so Node needs a .cjs name.
// Obsidian loads the file its own way and does not care.
mkdirSync(path.join(root, 'build'), { recursive: true });
copyFileSync(path.join(root, 'main.js'), path.join(root, 'build', 'main.cjs'));
const exported = require(path.join(root, 'build', 'main.cjs'));
const PluginClass = exported.default ?? exported;
const secrets = new Map();
const app = {
	vault: { adapter: new FileSystemAdapter(path.join(root, 'test/fixtures/vault')), configDir: '.obsidian' },
	secretStorage: { getSecret: (id) => secrets.get(id) ?? null, setSecret: (id, value) => void secrets.set(id, value) },
	workspace: { onLayoutReady() {} },
};
const plugin = new PluginClass(app, { id: 'vault-graph-mcp' });
await plugin.onload();
plugin.settings.port = await new Promise((resolve) => {
	const probe = net.createServer();
	probe.listen(0, '127.0.0.1', () => {
		const { port } = probe.address();
		probe.close(() => resolve(port));
	});
});
await plugin.restart();

function post(headers, body) {
	return new Promise((resolve, reject) => {
		const payload = JSON.stringify(body);
		const req = http.request(
			{ host: '127.0.0.1', port: plugin.settings.port, path: '/mcp', method: 'POST', agent: false, headers: { 'Content-Length': Buffer.byteLength(payload), ...headers } },
			(res) => {
				let text = '';
				res.on('data', (chunk) => (text += chunk));
				res.on('end', () => resolve({ status: res.statusCode, text }));
			},
		);
		req.on('error', reject);
		req.end(payload);
	});
}

let failed = false;
const expect = (label, ok) => {
	console.log(`smoke: ${ok ? 'ok  ' : 'FAIL'} ${label}`);
	if (!ok) failed = true;
};

for (let i = 0; i < 100 && plugin.host.view().state === 'starting'; i++) await new Promise((r) => setTimeout(r, 50));
expect('state is running', plugin.host.view().state === 'running');
expect('token is not in data.json', !plugin.saved || !plugin.saved.includes(plugin.accessToken()));
const noToken = await post({ 'Content-Type': 'application/json' }, { jsonrpc: '2.0', id: 1, method: 'ping' });
expect('no token gives 401', noToken.status === 401);
const init = await post(
	{ Authorization: `Bearer ${plugin.accessToken()}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
	{ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'smoke', version: '0' } } },
);
expect('initialize answers 200 with serverInfo', init.status === 200 && init.text.includes('serverInfo'));
plugin.onunload();
await plugin.host.stop();
process.exit(failed ? 1 : 0);
