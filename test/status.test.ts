import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeStatus } from '../src/ui/status';
import type { HostView } from '../src/server/host';

function view(partial: Partial<HostView>): HostView {
	return { state: 'stopped', port: 27823, error: null, endpoint: null, ...partial };
}

const endpoint = {
	state: 'ready' as const,
	version: '0.2.0',
	vaultName: 'Test',
	notes: 412,
	links: 1930,
	requests: 7,
	rejected: 2,
	lastRequestAt: null,
};

test('running shows address, counts and request counters', () => {
	const text = describeStatus(view({ state: 'running', endpoint }), true);
	assert.equal(text.line, 'Running on 127.0.0.1:27823. 412 notes, 1,930 links.');
	assert.equal(text.detail, '7 requests accepted, 2 refused.');
	assert.equal(text.bar, 'Graph MCP: on');
	assert.equal(text.tone, 'ok');
	assert.match(text.tooltip, /http:\/\/127\.0\.0\.1:27823\/mcp/);
});

test('singular counts', () => {
	const text = describeStatus(view({ state: 'running', endpoint: { ...endpoint, notes: 1, links: 1, requests: 1, rejected: 0 } }), true);
	assert.equal(text.line, 'Running on 127.0.0.1:27823. 1 note, 1 link.');
	assert.equal(text.detail, '1 request accepted, 0 refused.');
});

test('indexing', () => {
	const text = describeStatus(view({ state: 'starting' }), true);
	assert.match(text.line, /^Indexing/);
	assert.equal(text.bar, 'Graph MCP: indexing');
});

test('stopped, enabled or not', () => {
	assert.equal(describeStatus(view({ state: 'stopped' }), true).line, 'Stopped.');
	assert.match(describeStatus(view({ state: 'stopped' }), false).line, /switched off/);
	assert.equal(describeStatus(view({ state: 'stopped' }), false).bar, 'Graph MCP: off');
});

test('port in use names the port', () => {
	const text = describeStatus(view({ state: 'port-busy', port: 27823 }), true);
	assert.equal(text.line, 'Port 27823 is in use.');
	assert.equal(text.bar, 'Graph MCP: error');
	assert.equal(text.tone, 'error');
});

test('not available in this vault', () => {
	const text = describeStatus(view({ state: 'unavailable', port: 0 }), true);
	assert.equal(text.line, 'Not available in this vault.');
	assert.equal(text.bar, 'Graph MCP: off');
});

test('error shows the safe message', () => {
	const text = describeStatus(view({ state: 'error', error: 'index failed' }), true);
	assert.equal(text.detail, 'index failed');
	assert.equal(text.bar, 'Graph MCP: error');
});
