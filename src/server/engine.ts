/**
 * The only file that imports the engine. The engine package is bundled
 * into main.js at build time, so nothing is downloaded at run time.
 * Other files import types from here and never import the engine itself.
 */
import { createVaultEndpoint, httpSnippet, stdioSnippet, VERSION } from 'vault-graph-mcp/embed';
import type {
	ClientId,
	ClientSnippet,
	LogLevel,
	VaultEndpoint,
	VaultEndpointOptions,
	VaultEndpointStatus,
} from 'vault-graph-mcp/embed';

export type { ClientId, ClientSnippet, LogLevel, VaultEndpoint, VaultEndpointOptions, VaultEndpointStatus };

export type EndpointFactory = (options: VaultEndpointOptions) => Promise<VaultEndpoint>;

/** The two snippet builders of the engine, as a value that tests can replace. */
export interface SnippetProvider {
	httpSnippet(client: ClientId, options: { url: string; token: string; name?: string }): ClientSnippet | null;
	stdioSnippet(client: ClientId, options?: { vaultPath?: string; name?: string }): ClientSnippet;
}

export const engineVersion: string = VERSION;

export const createEndpoint: EndpointFactory = (options) => createVaultEndpoint(options);

export const snippetProvider: SnippetProvider = { httpSnippet, stdioSnippet };
