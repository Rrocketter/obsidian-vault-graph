import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	generateToken,
	isValidToken,
	loadOrCreateToken,
	regenerateToken,
	secretIdForVault,
} from '../src/server/token';
import type { SecretStore } from '../src/server/token';
import { DEFAULT_SETTINGS } from '../src/settings/settings';

class FakeStore implements SecretStore {
	readonly values = new Map<string, string>();
	sets = 0;
	getSecret(id: string): string | null {
		return this.values.get(id) ?? null;
	}
	setSecret(id: string, secret: string): void {
		this.sets++;
		this.values.set(id, secret);
	}
}

test('a token has 43 base64url characters and passes the endpoint pattern', () => {
	const token = generateToken();
	assert.equal(token.length, 43);
	assert.match(token, /^[A-Za-z0-9_-]+$/);
	assert.equal(isValidToken(token), true);
	assert.notEqual(generateToken(), token);
});

test('isValidToken applies the 32 to 256 character rule', () => {
	assert.equal(isValidToken('a'.repeat(31)), false);
	assert.equal(isValidToken('a'.repeat(32)), true);
	assert.equal(isValidToken('a'.repeat(256)), true);
	assert.equal(isValidToken('a'.repeat(257)), false);
	assert.equal(isValidToken('a'.repeat(31) + '+'), false);
	assert.equal(isValidToken(null), false);
});

test('secret ids are lower case, dashed and differ per vault', () => {
	const a = secretIdForVault('/Users/x/VaultA');
	const b = secretIdForVault('/Users/x/VaultB');
	assert.match(a, /^[a-z0-9-]+$/);
	assert.notEqual(a, b);
	assert.equal(a, secretIdForVault('/Users/x/VaultA'));
});

test('the token is created once, then loaded', () => {
	const store = new FakeStore();
	const id = secretIdForVault('/v');
	const first = loadOrCreateToken(store, id);
	assert.equal(loadOrCreateToken(store, id), first);
	assert.equal(store.sets, 1);
});

test('a malformed stored token is replaced', () => {
	const store = new FakeStore();
	const id = secretIdForVault('/v');
	store.values.set(id, 'short');
	const token = loadOrCreateToken(store, id);
	assert.equal(isValidToken(token), true);
	assert.equal(store.getSecret(id), token);
});

test('regenerate stores a different token', () => {
	const store = new FakeStore();
	const id = secretIdForVault('/v');
	const first = loadOrCreateToken(store, id);
	const second = regenerateToken(store, id);
	assert.notEqual(first, second);
	assert.equal(store.getSecret(id), second);
});

test('settings have no field that could hold the token', () => {
	assert.equal(JSON.stringify(DEFAULT_SETTINGS).toLowerCase().includes('token'), false);
});
