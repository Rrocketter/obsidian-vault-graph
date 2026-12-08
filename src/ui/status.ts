import type { HostView } from '../server/host';

export type StatusTone = 'ok' | 'neutral' | 'error';

export interface StatusText {
	/** First line of the settings tab. */
	line: string;
	/** Second line of the settings tab, or an empty string. */
	detail: string;
	/** Text of the status bar item. */
	bar: string;
	/** Tooltip of the status bar item. */
	tooltip: string;
	tone: StatusTone;
}

function plural(count: number, one: string, many: string): string {
	return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

function requestsLine(accepted: number, refused: number): string {
	return `${plural(accepted, 'request', 'requests')} accepted, ${refused.toLocaleString('en-US')} refused.`;
}

/** The text for each state of the endpoint. */
export function describeStatus(view: HostView, enabled: boolean): StatusText {
	const address = `127.0.0.1:${view.port}`;
	switch (view.state) {
		case 'stopped':
			return {
				line: enabled ? 'Stopped.' : 'Stopped. The endpoint is switched off.',
				detail: '',
				bar: 'Graph MCP: off',
				tooltip: 'The endpoint is stopped.',
				tone: 'neutral',
			};
		case 'starting':
			return {
				line: view.port > 0 ? `Indexing. Listening on ${address}.` : 'Indexing.',
				detail: 'Requests are answered when the index is ready.',
				bar: 'Graph MCP: indexing',
				tooltip: `Indexing the vault. Address: http://${address}/mcp`,
				tone: 'neutral',
			};
		case 'running': {
			const status = view.endpoint;
			const counts = status ? ` ${plural(status.notes, 'note', 'notes')}, ${plural(status.links, 'link', 'links')}.` : '';
			return {
				line: `Running on ${address}.${counts}`,
				detail: status ? requestsLine(status.requests, status.rejected) : '',
				bar: 'Graph MCP: on',
				tooltip: `Address: http://${address}/mcp`,
				tone: 'ok',
			};
		}
		case 'port-busy':
			return {
				line: `Port ${view.port} is in use.`,
				detail: 'Another program or another vault uses this port. Choose a different port below.',
				bar: 'Graph MCP: error',
				tooltip: `Port ${view.port} is in use.`,
				tone: 'error',
			};
		case 'unavailable':
			return {
				line: 'Not available in this vault.',
				detail: 'The vault is not a folder on this computer.',
				bar: 'Graph MCP: off',
				tooltip: 'The vault is not a folder on this computer.',
				tone: 'error',
			};
		case 'error':
			return {
				line: 'The endpoint failed.',
				detail: view.error ?? 'Unknown error.',
				bar: 'Graph MCP: error',
				tooltip: view.error ?? 'The endpoint failed.',
				tone: 'error',
			};
	}
}
