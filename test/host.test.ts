import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { test } from 'node:test';
import { EndpointHost, safeMessage } from '../src/server/host';
import type { HostConfig } from '../src/server/host';
import type { EndpointFactory, VaultEndpoint, VaultEndpointOptions } from '../src/server/engine';

interface Fake {
	factory: EndpointFactory;
	options: VaultEndpointOptions[];
	closed: number;
	release: () => void;
}

/** A fake endpoint: answers "ok" and records what it was given. */
function fakeFactory(opts: { readyDelay?: boolean; fail?: Error; readyFails?: Error } = {}): Fake {
	let release = (): void => {};
	const fake: Fake = {
		options: [],
		closed: 0,
		release: () => release(),
		factory: (options) => {
			fake.options.push(options);
			if (opts.fail) return Promise.reject(opts.fail);
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			const ready = opts.readyFails ? Promise.reject(opts.readyFails) : opts.readyDelay ? gate : Promise.resolve();
			ready.catch(() => undefined);
			const endpoint: VaultEndpoint = {
				ready,
				status: () => ({
					state: 'ready',
					version: 'fake',
					vaultName: 'fake',
					notes: 1,
					links: 0,
					requests: 0,
					rejected: 0,
					lastRequestAt: null,
				}),
				handle: (_req, res) => {
					res.writeHead(200, { 'Content-Type': 'text/plain' });
					res.end('ok');
					return Promise.resolve();
				},
				close: () => {
					fake.closed++;
					return Promise.resolve();
				},
			};
			return Promise.resolve(endpoint);
		},
	};
	return fake;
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

async function occupy(port: number): Promise<net.Server> {
	const server = net.createServer();
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, '127.0.0.1', () => resolve());
	});
	return server;
}

function closeServer(server: net.Server): Promise<void> {
	return new Promise((resolve) => server.close(() => resolve()));
}

function config(port: number, extra: Partial<HostConfig> = {}): HostConfig {
	return {
		vaultPath: '/vault',
		token: 'T'.repeat(43),
		port,
		probe: false,
		ignore: ['.obsidian/'],
		allowedOrigins: [],
		...extra,
	};
}

function get(port: number): Promise<{ status: number; body: string }> {
	return new Promise((resolve, reject) => {
		http
			.get({ host: '127.0.0.1', port, path: '/mcp', agent: false }, (res) => {
				let body = '';
				res.on('data', (chunk: Buffer) => (body += chunk.toString()));
				res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
			})
			.on('error', reject);
	});
}

test('binds to 127.0.0.1 and hands the endpoint the matching hosts', async () => {
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	const port = await freePort();
	await host.start(config(port));
	try {
		assert.equal(host.view().port, port);
		assert.deepEqual(await get(port), { status: 200, body: 'ok' });
		assert.deepEqual(fake.options[0]?.allowedHosts, [`127.0.0.1:${port}`, `localhost:${port}`]);
		assert.deepEqual(fake.options[0]?.ignore, ['.obsidian/']);
		assert.equal(fake.options[0]?.vaultPath, '/vault');

		// Not reachable through any other address of this machine.
		const others = Object.values(os.networkInterfaces())
			.flat()
			.filter((entry) => entry && entry.family === 'IPv4' && !entry.internal);
		for (const entry of others) {
			if (!entry) continue;
			await assert.rejects(
				new Promise((resolve, reject) => {
					const socket = net.connect({ host: entry.address, port }, () => resolve(socket));
					socket.on('error', reject);
				}),
			);
		}
	} finally {
		await host.stop();
	}
});

test('state goes from starting to running when the index is ready', async () => {
	const fake = fakeFactory({ readyDelay: true });
	const host = new EndpointHost(fake.factory);
	const port = await freePort();
	await host.start(config(port));
	try {
		assert.equal(host.view().state, 'starting');
		fake.release();
		await new Promise((resolve) => setImmediate(resolve));
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(host.view().state, 'running');
		assert.equal(host.view().endpoint?.notes, 1);
	} finally {
		await host.stop();
	}
});

test('first run: probing takes the next free port', async () => {
	const base = await freePort();
	const blocker = await occupy(base);
	const host = new EndpointHost(fakeFactory().factory);
	try {
		await host.start(config(base, { probe: true }));
		assert.equal(host.view().port, base + 1);
		assert.equal((await get(base + 1)).status, 200);
	} finally {
		await host.stop();
		await closeServer(blocker);
	}
});

test('a saved port that is busy gives the in-use state and does not move', async () => {
	const port = await freePort();
	const blocker = await occupy(port);
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	try {
		await host.start(config(port, { probe: false }));
		const view = host.view();
		assert.equal(view.state, 'port-busy');
		assert.equal(view.port, port);
		assert.equal(fake.options.length, 0);
		await assert.rejects(get(port + 1));
	} finally {
		await host.stop();
		await closeServer(blocker);
	}
});

test('stop closes the listener and destroys open sockets', async () => {
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	const port = await freePort();
	await host.start(config(port));
	const socket = net.connect({ host: '127.0.0.1', port });
	socket.on('error', () => undefined);
	await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
	const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()));
	await host.stop();
	await closed;
	assert.equal(host.view().state, 'stopped');
	assert.equal(fake.closed, 1);
	await assert.rejects(get(port));
});

test('restart on a new port frees the old one', async () => {
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	const first = await freePort();
	await host.start(config(first));
	const second = await freePort();
	await host.restart(config(second));
	try {
		assert.equal(host.view().port, second);
		assert.equal((await get(second)).status, 200);
		await assert.rejects(get(first));
		assert.equal(fake.closed, 1);
	} finally {
		await host.stop();
	}
});

test('start twice does not open a second listener', async () => {
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	const port = await freePort();
	await host.start(config(port));
	await host.start(config(port));
	try {
		assert.equal(fake.options.length, 1);
	} finally {
		await host.stop();
	}
});

test('a vault without a folder is unavailable and opens no port', async () => {
	const fake = fakeFactory();
	const host = new EndpointHost(fake.factory);
	await host.start(config(27999, { vaultPath: null }));
	assert.equal(host.view().state, 'unavailable');
	assert.equal(fake.options.length, 0);
});

test('a failing endpoint gives the error state and frees the port', async () => {
	const host = new EndpointHost(fakeFactory({ fail: new Error('cannot read /Users/me/vault: denied') }).factory);
	const port = await freePort();
	await host.start(config(port));
	const view = host.view();
	assert.equal(view.state, 'error');
	assert.equal(view.error?.includes('/Users/me'), false);
	await assert.rejects(get(port));
});

test('an index build that fails turns the state to error', async () => {
	const host = new EndpointHost(fakeFactory({ readyFails: new Error('index failed') }).factory);
	const port = await freePort();
	await host.start(config(port));
	try {
		await new Promise((resolve) => setImmediate(resolve));
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(host.view().state, 'error');
		assert.equal(host.view().error, 'index failed');
	} finally {
		await host.stop();
	}
});

test('listeners hear state changes and stop hearing after removal', async () => {
	const host = new EndpointHost(fakeFactory().factory);
	const seen: string[] = [];
	const off = host.onChange((view) => seen.push(view.state));
	const port = await freePort();
	await host.start(config(port));
	await host.stop();
	assert.equal(seen[0], 'starting');
	assert.equal(seen.at(-1), 'stopped');
	off();
	const count = seen.length;
	await host.start(config(port));
	await host.stop();
	assert.equal(seen.length, count);
});

test('safeMessage cuts absolute paths', () => {
	assert.equal(safeMessage(new Error('ENOENT: no such file /Users/a/b/c.md')).includes('/Users'), false);
	assert.equal(safeMessage(new Error('C:\\Users\\a\\b failed')).includes('Users'), false);
	assert.equal(safeMessage('plain'), 'plain');
});
