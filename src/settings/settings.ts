import { normalizePath } from 'obsidian';

/** First port tried in a new vault. */
export const DEFAULT_PORT = 27823;
/** Number of consecutive ports tried on the first start, beginning at DEFAULT_PORT. */
export const PORT_PROBE_COUNT = 10;
export const MIN_PORT = 1024;
export const MAX_PORT = 65535;
export const MAX_IGNORE_LINES = 200;
export const MAX_IGNORE_LENGTH = 200;

export interface VaultGraphSettings {
	/** The endpoint runs while this is true. */
	enabled: boolean;
	/** Port of the endpoint. Client configurations contain it, so it only changes when the user changes it. */
	port: number;
	/** True once the port was chosen: by the first successful bind or by the user. Until then the plugin probes a range. */
	portPinned: boolean;
	/** Extra ignore globs, one per entry, same syntax as the --ignore flag of the npm server. */
	ignore: string[];
	showStatusBar: boolean;
	/** Origin header values the endpoint accepts. No control in the settings tab: a client that sends Origin can be allowed from data.json. */
	allowedOrigins: string[];
	/** Hidden flag. When true, the endpoint logs every level to the console. */
	debug: boolean;
}

export const DEFAULT_SETTINGS: VaultGraphSettings = {
	enabled: true,
	port: DEFAULT_PORT,
	portPinned: false,
	ignore: [],
	showStatusBar: true,
	allowedOrigins: [],
	debug: false,
};

export function isValidPort(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= MIN_PORT && value <= MAX_PORT;
}

/** Parses the text of the port field. Returns null for anything outside 1024 to 65535. */
export function parsePort(text: string): number | null {
	const trimmed = text.trim();
	if (!/^\d{1,5}$/.test(trimmed)) return null;
	const value = Number(trimmed);
	return isValidPort(value) ? value : null;
}

/**
 * Cleans one ignore glob. normalizePath removes a trailing slash, which
 * the engine reads as "this folder", so the slash is put back.
 */
export function normalizeIgnoreLine(line: string): string | null {
	const trimmed = line.trim();
	if (trimmed === '' || trimmed.length > MAX_IGNORE_LENGTH) return null;
	const wantsFolder = trimmed.endsWith('/') || trimmed.endsWith('\\');
	const normalized = normalizePath(trimmed);
	if (normalized === '' || normalized === '/' || normalized === '.') return null;
	return wantsFolder ? `${normalized}/` : normalized;
}

export function normalizeIgnoreList(lines: readonly unknown[]): string[] {
	const out: string[] = [];
	for (const line of lines) {
		if (typeof line !== 'string') continue;
		const cleaned = normalizeIgnoreLine(line);
		if (cleaned !== null && !out.includes(cleaned)) out.push(cleaned);
		if (out.length >= MAX_IGNORE_LINES) break;
	}
	return out;
}

export function parseIgnoreText(text: string): string[] {
	return normalizeIgnoreList(text.split(/\r?\n/));
}

function stringList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 200);
}

/**
 * Builds valid settings from whatever data.json held: missing keys, wrong
 * types and out-of-range values fall back to the defaults.
 */
export function loadSettings(raw: unknown): VaultGraphSettings {
	const data: Record<string, unknown> = typeof raw === 'object' && raw !== null && !Array.isArray(raw)
		? (raw as Record<string, unknown>)
		: {};
	const portValid = isValidPort(data.port);
	return {
		enabled: typeof data.enabled === 'boolean' ? data.enabled : DEFAULT_SETTINGS.enabled,
		port: portValid ? (data.port as number) : DEFAULT_SETTINGS.port,
		// A saved port only counts as chosen when it is valid and the flag says so.
		portPinned: portValid && data.portPinned === true,
		ignore: normalizeIgnoreList(stringList(data.ignore)),
		showStatusBar: typeof data.showStatusBar === 'boolean' ? data.showStatusBar : DEFAULT_SETTINGS.showStatusBar,
		allowedOrigins: stringList(data.allowedOrigins),
		debug: data.debug === true,
	};
}
