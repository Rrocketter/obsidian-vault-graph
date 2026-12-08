import { createHash, randomBytes } from 'node:crypto';

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/;

/** Where the token lives. In the plugin this is Obsidian's secret storage. */
export interface SecretStore {
	getSecret(id: string): string | null;
	setSecret(id: string, secret: string): void;
}

/** 32 random bytes as base64url: 43 characters. */
export function generateToken(): string {
	return randomBytes(32).toString('base64url');
}

export function isValidToken(value: unknown): value is string {
	return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/**
 * Secret ids allow lower-case letters, digits and dashes. One id per vault,
 * so two vaults with the plugin never share a token.
 */
export function secretIdForVault(vaultPath: string): string {
	const digest = createHash('sha256').update(vaultPath).digest('hex').slice(0, 12);
	return `vault-graph-mcp-token-${digest}`;
}

/** Returns the stored token, or creates, stores and returns a new one when none is stored or the stored one is malformed. */
export function loadOrCreateToken(store: SecretStore, id: string): string {
	const existing = store.getSecret(id);
	if (isValidToken(existing)) return existing;
	return regenerateToken(store, id);
}

export function regenerateToken(store: SecretStore, id: string): string {
	const token = generateToken();
	store.setSecret(id, token);
	return token;
}

/** The parts of Obsidian's App that pickSecretStore reads. */
export interface TokenStoreHost {
	secretStorage?: Partial<SecretStore> | null;
	loadLocalStorage(key: string): unknown;
	saveLocalStorage(key: string, data: unknown): void;
}

/**
 * Obsidian's secret storage when this build has it. Some installs report a
 * recent app version but run on an older installer where app.secretStorage is
 * undefined; there the token goes to the vault's local storage instead. That
 * store stays on this device and is not part of data.json or any synced file.
 */
export function pickSecretStore(app: TokenStoreHost): SecretStore {
	const secrets = app.secretStorage;
	if (secrets && typeof secrets.getSecret === 'function' && typeof secrets.setSecret === 'function') {
		return secrets as SecretStore;
	}
	return {
		getSecret: (id) => {
			const value = app.loadLocalStorage(id);
			return typeof value === 'string' ? value : null;
		},
		setSecret: (id, secret) => app.saveLocalStorage(id, secret),
	};
}
