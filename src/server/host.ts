import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type { EndpointFactory, LogLevel, VaultEndpoint, VaultEndpointStatus } from './engine';
import { PORT_PROBE_COUNT } from '../settings/settings';

export const LOOPBACK = '127.0.0.1';

export type HostState =
	| 'stopped'
	| 'starting'
	| 'running'
	| 'port-busy'
	| 'unavailable'
	| 'error';

export interface HostConfig {
	/** Absolute path of the vault, or null when the vault is not a folder on disk. */
	vaultPath: string | null;
	token: string;
	/** Port to bind. */
	port: number;
	/** True when the port was never chosen: try port to port + PORT_PROBE_COUNT - 1 and keep the first that binds. */
	probe: boolean;
	ignore: string[];
	allowedOrigins: string[];
	log?: (level: LogLevel, message: string, fields?: Record<string, unknown>) => void;
}

export interface HostView {
	state: HostState;
	/** Bound port, or the port that was busy. 0 when none. */
	port: number;
	/** Safe to show: never an absolute path. */
	error: string | null;
	/** Present while the endpoint exists. */
	endpoint: VaultEndpointStatus | null;
}

export type HostListener = (view: HostView) => void;

/** The text for a failure. Absolute paths are cut out so the text is safe to show. */
export function safeMessage(error: unknown): string {
	const text = error instanceof Error ? error.message : String(error);
	return text.replace(/(?:[A-Za-z]:)?[\\/][^\s'"]+/g, '<path>').slice(0, 200);
}

function listen(server: Server, port: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const onError = (error: Error): void => {
			server.removeListener('listening', onListening);
			reject(error);
		};
		const onListening = (): void => {
			server.removeListener('error', onError);
			resolve();
		};
		server.once('error', onError);
		server.once('listening', onListening);
		server.listen(port, LOOPBACK);
	});
}

function isAddressInUse(error: unknown): boolean {
	return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'EADDRINUSE';
}

/**
 * Owns the loopback HTTP listener and the endpoint behind it. All calls to
 * start, stop and restart run one after the other.
 */
export class EndpointHost {
	private server: Server | null = null;
	private endpoint: VaultEndpoint | null = null;
	private readonly sockets = new Set<Socket>();
	private readonly listeners = new Set<HostListener>();
	private chain: Promise<void> = Promise.resolve();
	private generation = 0;
	private state: HostState = 'stopped';
	private port = 0;
	private error: string | null = null;

	constructor(private readonly factory: EndpointFactory) {}

	onChange(listener: HostListener): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	view(): HostView {
		return {
			state: this.state,
			port: this.port,
			error: this.error,
			endpoint: this.endpoint ? this.endpoint.status() : null,
		};
	}

	/** Starts the listener and the endpoint. Resolves when the port is bound, not when indexing is done. */
	start(config: HostConfig): Promise<void> {
		return this.enqueue(() => this.doStart(config));
	}

	stop(): Promise<void> {
		return this.enqueue(() => this.doStop('stopped'));
	}

	restart(config: HostConfig): Promise<void> {
		return this.enqueue(async () => {
			await this.doStop('stopped');
			await this.doStart(config);
		});
	}

	private enqueue(task: () => Promise<void>): Promise<void> {
		const next = this.chain.then(task, task);
		this.chain = next.catch(() => undefined);
		return next;
	}

	private setState(state: HostState, error: string | null = null): void {
		this.state = state;
		this.error = error;
		this.emit();
	}

	private emit(): void {
		const view = this.view();
		for (const listener of this.listeners) {
			try {
				listener(view);
			} catch (listenerError) {
				console.error('Vault Graph MCP: a status listener failed', listenerError);
			}
		}
	}

	private async doStart(config: HostConfig): Promise<void> {
		if (this.server) return;
		if (config.vaultPath === null) {
			this.port = 0;
			this.setState('unavailable');
			return;
		}
		const generation = ++this.generation;
		this.port = config.port;
		this.setState('starting');

		const server = createServer((req, res) => this.dispatch(req, res));
		server.on('connection', (socket) => {
			this.sockets.add(socket);
			socket.once('close', () => this.sockets.delete(socket));
		});
		const candidates = config.probe
			? Array.from({ length: PORT_PROBE_COUNT }, (_, index) => config.port + index)
			: [config.port];

		let bound: number | null = null;
		for (const candidate of candidates) {
			try {
				await listen(server, candidate);
				bound = candidate;
				break;
			} catch (listenError) {
				if (!isAddressInUse(listenError)) {
					this.port = candidate;
					this.setState('error', safeMessage(listenError));
					return;
				}
			}
		}
		if (bound === null) {
			// Every candidate was busy.
			this.setState('port-busy');
			return;
		}
		this.server = server;
		this.port = bound;

		try {
			const endpoint = await this.factory({
				vaultPath: config.vaultPath,
				token: config.token,
				allowedHosts: [`${LOOPBACK}:${bound}`, `localhost:${bound}`],
				allowedOrigins: config.allowedOrigins,
				ignore: config.ignore,
				watch: true,
				log: config.log,
			});
			if (generation !== this.generation) {
				await endpoint.close();
				return;
			}
			this.endpoint = endpoint;
			endpoint.ready.then(
				() => {
					if (generation === this.generation && this.endpoint === endpoint) this.setState('running');
				},
				(readyError: unknown) => {
					if (generation === this.generation && this.endpoint === endpoint) {
						this.setState('error', safeMessage(readyError));
					}
				},
			);
		} catch (startError) {
			await this.closeServer();
			this.setState('error', safeMessage(startError));
			return;
		}

		this.setState('starting');
	}

	private dispatch(req: IncomingMessage, res: ServerResponse): void {
		const endpoint = this.endpoint;
		if (!endpoint) {
			res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
			res.end('{"error":"starting"}');
			return;
		}
		void endpoint.handle(req, res);
	}

	private async closeServer(): Promise<void> {
		const server = this.server;
		this.server = null;
		if (!server) return;
		const closed = new Promise<void>((resolve) => {
			server.close(() => resolve());
		});
		for (const socket of this.sockets) socket.destroy();
		this.sockets.clear();
		await closed;
	}

	private async doStop(next: HostState): Promise<void> {
		this.generation++;
		const endpoint = this.endpoint;
		this.endpoint = null;
		await this.closeServer();
		if (endpoint) await endpoint.close();
		this.setState(next);
	}
}
