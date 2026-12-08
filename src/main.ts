import { FileSystemAdapter, Notice, Plugin } from 'obsidian';
import { EndpointHost, LOOPBACK } from './server/host';
import type { HostConfig } from './server/host';
import { createEndpoint, snippetProvider } from './server/engine';
import type { LogLevel } from './server/engine';
import { loadOrCreateToken, pickSecretStore, regenerateToken, secretIdForVault } from './server/token';
import { DEFAULT_SETTINGS, loadSettings } from './settings/settings';
import type { VaultGraphSettings } from './settings/settings';
import { VaultGraphSettingTab } from './settings/settings-tab';
import { describeStatus } from './ui/status';
import { endpointUrl } from './ui/snippets';
import type { SnippetContext } from './ui/snippets';

/** The index build waits this long after the workspace is ready, so it does not compete with Obsidian's own start. */
const START_DELAY_MS = 2000;

interface SettingModalHost {
	open(): void;
	openTabById(id: string): void;
}

export default class VaultGraphPlugin extends Plugin {
	settings: VaultGraphSettings = { ...DEFAULT_SETTINGS };
	readonly host = new EndpointHost(createEndpoint);
	private token: string | null = null;
	private statusBarEl: HTMLElement | null = null;
	private startTimer: number | null = null;
	private unloaded = false;

	async onload(): Promise<void> {
		this.settings = loadSettings(await this.loadData());

		this.addSettingTab(new VaultGraphSettingTab(this.app, this));
		this.addCommands();
		this.setUpStatusBar();
		this.register(this.host.onChange(() => this.renderStatusBar()));

		this.app.workspace.onLayoutReady(() => {
			if (this.unloaded) return;
			this.startTimer = window.setTimeout(() => {
				this.startTimer = null;
				void this.applyEnabled();
			}, START_DELAY_MS);
		});
	}

	onunload(): void {
		this.unloaded = true;
		if (this.startTimer !== null) {
			window.clearTimeout(this.startTimer);
			this.startTimer = null;
		}
		// Closes the listener and every open socket, then the endpoint.
		void this.host.stop();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Folder of the vault on disk, or null when the vault has no folder (for example a mobile or remote adapter). */
	vaultPath(): string | null {
		const adapter = this.app.vault.adapter;
		return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : null;
	}

	/** The access token of this vault. Created on first use and kept in Obsidian's secret storage, never in data.json. */
	accessToken(): string | null {
		if (this.token !== null) return this.token;
		const path = this.vaultPath();
		if (path === null) return null;
		this.token = loadOrCreateToken(pickSecretStore(this.app), secretIdForVault(path));
		return this.token;
	}

	/** Makes a new token and restarts the endpoint. Old client configurations stop working. */
	async regenerateAccessToken(): Promise<void> {
		const path = this.vaultPath();
		if (path === null) return;
		this.token = regenerateToken(pickSecretStore(this.app), secretIdForVault(path));
		await this.restart();
	}

	snippetContext(): SnippetContext | null {
		const token = this.accessToken();
		if (token === null) return null;
		return { port: this.settings.port, token, vaultPath: this.vaultPath() };
	}

	async setEnabled(enabled: boolean): Promise<void> {
		this.settings.enabled = enabled;
		await this.saveSettings();
		await this.applyEnabled();
	}

	async setPort(port: number): Promise<void> {
		this.settings.port = port;
		this.settings.portPinned = true;
		await this.saveSettings();
		await this.restart();
	}

	async setIgnore(ignore: string[]): Promise<void> {
		this.settings.ignore = ignore;
		await this.saveSettings();
		await this.restart();
	}

	async setShowStatusBar(show: boolean): Promise<void> {
		this.settings.showStatusBar = show;
		await this.saveSettings();
		this.renderStatusBar();
	}

	/** Stops the endpoint, then starts it again when it is enabled. */
	async restart(): Promise<void> {
		await this.host.stop();
		await this.applyEnabled();
	}

	private async applyEnabled(): Promise<void> {
		if (this.unloaded || !this.settings.enabled) {
			await this.host.stop();
			return;
		}
		const config = this.hostConfig();
		await this.host.restart(config);
		await this.pinPortAfterFirstStart();
	}

	private hostConfig(): HostConfig {
		return {
			vaultPath: this.vaultPath(),
			token: this.accessToken() ?? '',
			port: this.settings.port,
			probe: !this.settings.portPinned,
			ignore: [`${this.app.vault.configDir}/`, ...this.settings.ignore],
			allowedOrigins: this.settings.allowedOrigins,
			log: (level, message, fields) => this.log(level, message, fields),
		};
	}

	/** The first successful bind in a vault fixes the port, because client configurations contain it. */
	private async pinPortAfterFirstStart(): Promise<void> {
		const view = this.host.view();
		if (this.settings.portPinned) return;
		if (view.state !== 'starting' && view.state !== 'running') return;
		this.settings.port = view.port;
		this.settings.portPinned = true;
		await this.saveSettings();
		new Notice(
			`The graph endpoint listens on ${endpointUrl(view.port)}. Open the plugin options to copy a client configuration.`,
			10000,
		);
	}

	private log(level: LogLevel, message: string, fields?: Record<string, unknown>): void {
		if (level === 'error') {
			console.error(`Vault Graph MCP: ${message}`, fields ?? '');
		} else if (this.settings.debug) {
			console.debug(`Vault Graph MCP [${level}]: ${message}`, fields ?? '');
		}
	}

	private addCommands(): void {
		this.addCommand({
			id: 'restart-endpoint',
			name: 'Restart endpoint',
			callback: () => {
				void this.restart();
			},
		});
		this.addCommand({
			id: 'copy-endpoint-address',
			name: 'Copy endpoint address',
			callback: () => {
				void this.copyText(endpointUrl(this.settings.port), 'Endpoint address copied.');
			},
		});
		this.addCommand({
			id: 'copy-claude-code-setup',
			name: 'Copy setup for Claude Code',
			callback: () => {
				const context = this.snippetContext();
				const snippet = context
					? snippetProvider.httpSnippet('claude-code', { url: endpointUrl(context.port), token: context.token })
					: null;
				if (snippet === null) {
					new Notice('The endpoint is not available in this vault.');
					return;
				}
				void this.copyText(snippet.text, 'Claude Code setup copied.');
			},
		});
	}

	async copyText(text: string, message: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			new Notice(message);
		} catch {
			new Notice('Could not copy to the clipboard.');
		}
	}

	private setUpStatusBar(): void {
		const el = this.addStatusBarItem();
		el.addClass('vgm-status-bar-item');
		this.statusBarEl = el;
		this.registerDomEvent(el, 'click', () => this.openSettings());
		this.renderStatusBar();
	}

	private renderStatusBar(): void {
		const el = this.statusBarEl;
		if (!el) return;
		const text = describeStatus(this.host.view(), this.settings.enabled);
		el.setText(text.bar);
		el.setAttribute('aria-label', text.tooltip);
		el.toggleClass('vgm-hidden', !this.settings.showStatusBar);
	}

	private openSettings(): void {
		// Obsidian has no public call for this. Use it when it exists.
		const setting = (this.app as unknown as { setting?: SettingModalHost }).setting;
		if (setting && typeof setting.open === 'function' && typeof setting.openTabById === 'function') {
			setting.open();
			setting.openTabById(this.manifest.id);
			return;
		}
		new Notice(`The graph endpoint listens on http://${LOOPBACK}:${this.settings.port}/mcp.`);
	}
}
