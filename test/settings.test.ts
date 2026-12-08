import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	DEFAULT_SETTINGS,
	isValidPort,
	loadSettings,
	normalizeIgnoreLine,
	parseIgnoreText,
	parsePort,
} from '../src/settings/settings';

test('defaults match the documented values', () => {
	assert.deepEqual(loadSettings(null), DEFAULT_SETTINGS);
	assert.equal(DEFAULT_SETTINGS.port, 27823);
	assert.equal(DEFAULT_SETTINGS.enabled, true);
	assert.equal(DEFAULT_SETTINGS.showStatusBar, true);
	assert.deepEqual(DEFAULT_SETTINGS.ignore, []);
	assert.deepEqual(DEFAULT_SETTINGS.allowedOrigins, []);
});

test('partial data keeps the saved keys and defaults the rest', () => {
	const settings = loadSettings({ port: 28000, portPinned: true, ignore: ['Templates/'] });
	assert.equal(settings.port, 28000);
	assert.equal(settings.portPinned, true);
	assert.deepEqual(settings.ignore, ['Templates/']);
	assert.equal(settings.enabled, true);
});

test('invalid data falls back to defaults', () => {
	for (const bad of ['text', 42, [], { port: 'x' }, { port: 80 }, { port: 70000 }, { port: 1.5 }]) {
		const settings = loadSettings(bad);
		assert.equal(settings.port, 27823);
		assert.equal(settings.portPinned, false);
	}
	const mixed = loadSettings({ enabled: 'yes', ignore: 'nope', allowedOrigins: [1, 'app://obsidian.md'], showStatusBar: 0 });
	assert.equal(mixed.enabled, true);
	assert.deepEqual(mixed.ignore, []);
	assert.deepEqual(mixed.allowedOrigins, ['app://obsidian.md']);
	assert.equal(mixed.showStatusBar, true);
});

test('a pinned flag without a valid port does not count', () => {
	assert.equal(loadSettings({ portPinned: true }).portPinned, false);
	assert.equal(loadSettings({ port: 22, portPinned: true }).portPinned, false);
});

test('port range is 1024 to 65535', () => {
	assert.equal(isValidPort(1023), false);
	assert.equal(isValidPort(1024), true);
	assert.equal(isValidPort(65535), true);
	assert.equal(isValidPort(65536), false);
	assert.equal(parsePort(' 27823 '), 27823);
	assert.equal(parsePort('80'), null);
	assert.equal(parsePort('abc'), null);
	assert.equal(parsePort('27.5'), null);
	assert.equal(parsePort('-1'), null);
	assert.equal(parsePort(''), null);
});

test('ignore lines are cleaned, deduplicated and keep a trailing slash', () => {
	assert.equal(normalizeIgnoreLine('  Templates/  '), 'Templates/');
	assert.equal(normalizeIgnoreLine('/Archive//2020/'), 'Archive/2020/');
	assert.equal(normalizeIgnoreLine('**/*.tmp'), '**/*.tmp');
	assert.equal(normalizeIgnoreLine('Daily\\2024'), 'Daily/2024');
	assert.equal(normalizeIgnoreLine('   '), null);
	assert.equal(normalizeIgnoreLine('/'), null);
	assert.equal(normalizeIgnoreLine('x'.repeat(500)), null);
	assert.deepEqual(parseIgnoreText('A/\r\nA/\n\nB/*.md\n'), ['A/', 'B/*.md']);
});
