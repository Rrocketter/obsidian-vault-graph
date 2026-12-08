import { PluginSettingTab, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type VaultGraphPlugin from '../main';
import type { ClientId } from '../server/engine';
import { snippetProvider } from '../server/engine';
import { describeStatus } from '../ui/status';
import {
	availableConnections,
	buildSnippet,
	CLIENT_OPTIONS,
	CONNECTION_LABELS,
} from '../ui/snippets';
import type { ConnectionKind } from '../ui/snippets';
import { MAX_PORT, MIN_PORT, parseIgnoreText, parsePort } from './settings';

const REFRESH_MS = 1500;
const CONFIRM_MS = 5000;
const TOKEN_MASK = '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022';

export class VaultGraphSettingTab extends PluginSettingTab {
	private refreshTimer: number | null = null;
	private statusLineEl: HTMLElement | null = null;
	private statusDetailEl: HTMLElement | null = null;
	private connectEl: HTMLElement | null = null;
	private client: ClientId = 'claude-code';
	private connection: ConnectionKind = 'endpoint';

	constructor(
		app: App,
		private readonly plugin: VaultGraphPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		this.clearTimer();
		containerEl.empty();

		const statusEl = containerEl.createDiv();
		this.statusLineEl = statusEl.createDiv({ cls: 'vgm-status-line' });
		this.statusDetailEl = statusEl.createDiv({ cls: 'vgm-status-detail' });
		this.renderStatus();

		new Setting(containerEl)
			.setName('Enable endpoint')
			.setDesc('Opens a local port on 127.0.0.1 that AI clients can connect to. Requests need the access token.')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
					await this.plugin.setEnabled(value);
					this.renderStatus();
					this.renderConnect();
				}),
			);

		new Setting(containerEl)
			.setName('Port')
			.setDesc(`A number from ${MIN_PORT} to ${MAX_PORT}. Client configurations contain the port, so change it only when it is in use.`)
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = String(MIN_PORT);
				text.inputEl.max = String(MAX_PORT);
				text.setValue(String(this.plugin.settings.port));
				text.inputEl.addEventListener('blur', () => {
					const port = parsePort(text.getValue());
					if (port === null) {
						text.setValue(String(this.plugin.settings.port));
						return;
					}
					if (port === this.plugin.settings.port) return;
					void this.plugin.setPort(port).then(() => {
						this.renderStatus();
						this.renderConnect();
					});
				});
			});

		this.renderTokenSetting(containerEl);

		new Setting(containerEl).setName('Connect a client').setHeading();
		this.connectEl = containerEl.createDiv();
		this.renderConnect();

		new Setting(containerEl).setName('Advanced').setHeading();

		new Setting(containerEl)
			.setName('Ignored folders')
			.setDesc('One pattern per line. Notes that match are left out of the index. The configuration folder of the vault is always left out.')
			.addTextArea((area) => {
				area.inputEl.addClass('vgm-ignore-input');
				area.setValue(this.plugin.settings.ignore.join('\n'));
				area.inputEl.addEventListener('blur', () => {
					const ignore = parseIgnoreText(area.getValue());
					area.setValue(ignore.join('\n'));
					if (ignore.join('\n') === this.plugin.settings.ignore.join('\n')) return;
					void this.plugin.setIgnore(ignore).then(() => this.renderStatus());
				});
			});

		new Setting(containerEl)
			.setName('Show status bar item')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.showStatusBar).onChange(async (value) => {
					await this.plugin.setShowStatusBar(value);
				}),
			);

		this.refreshTimer = this.plugin.registerInterval(window.setInterval(() => this.renderStatus(), REFRESH_MS));
	}

	hide(): void {
		this.clearTimer();
	}

	private clearTimer(): void {
		if (this.refreshTimer !== null) {
			window.clearInterval(this.refreshTimer);
			this.refreshTimer = null;
		}
	}

	private renderStatus(): void {
		if (!this.statusLineEl || !this.statusDetailEl) return;
		const text = describeStatus(this.plugin.host.view(), this.plugin.settings.enabled);
		this.statusLineEl.setText(text.line);
		this.statusLineEl.toggleClass('vgm-status-ok', text.tone === 'ok');
		this.statusLineEl.toggleClass('vgm-status-error', text.tone === 'error');
		this.statusDetailEl.setText(text.detail);
	}

	private renderTokenSetting(containerEl: HTMLElement): void {
		const token = this.plugin.accessToken();
		const setting = new Setting(containerEl)
			.setName('Access token')
			.setDesc('Clients send this token with every request. It is stored on this device and is not part of the vault.');
		if (token === null) {
			setting.setDesc('Not available in this vault.');
			return;
		}
		setting.addText((text) => {
			text.inputEl.type = 'password';
			text.inputEl.readOnly = true;
			text.inputEl.addClass('vgm-token-input');
			text.setValue(token);
		});
		setting.addButton((button) =>
			button.setButtonText('Copy').onClick(() => {
				const current = this.plugin.accessToken();
				if (current !== null) void this.plugin.copyText(current, 'Access token copied.');
			}),
		);
		let confirmTimer: number | null = null;
		setting.addButton((button) => {
			button.buttonEl.addClass('mod-warning');
			return button
				.setButtonText('Regenerate')
				.onClick(() => {
					if (confirmTimer === null) {
						button.setButtonText('Click again to confirm');
						setting.setDesc('A new token makes every existing client configuration stop working.');
						confirmTimer = window.setTimeout(() => {
							confirmTimer = null;
							button.setButtonText('Regenerate');
							setting.setDesc('Clients send this token with every request. It is stored on this device and is not part of the vault.');
						}, CONFIRM_MS);
						return;
					}
					window.clearTimeout(confirmTimer);
					confirmTimer = null;
					void this.plugin.regenerateAccessToken().then(() => this.display());
				});
		});
	}

	private renderConnect(): void {
		const el = this.connectEl;
		if (!el) return;
		el.empty();

		const context = this.plugin.snippetContext();
		if (context === null) {
			new Setting(el).setName('Client configuration').setDesc('Not available in this vault.');
			return;
		}

		new Setting(el).setName('Client').addDropdown((dropdown) => {
			for (const option of CLIENT_OPTIONS) dropdown.addOption(option.id, option.label);
			dropdown.setValue(this.client).onChange((value) => {
				this.client = value as ClientId;
				this.renderConnect();
			});
		});

		const kinds = availableConnections(snippetProvider, this.client, context);
		if (!kinds.includes(this.connection)) this.connection = kinds[0] ?? 'standalone';
		new Setting(el).setName('Connection').addDropdown((dropdown) => {
			for (const kind of kinds) dropdown.addOption(kind, CONNECTION_LABELS[kind]);
			dropdown.setValue(this.connection).onChange((value) => {
				this.connection = value as ConnectionKind;
				this.renderConnect();
			});
		});

		const { snippet } = buildSnippet(snippetProvider, this.client, this.connection, context);
		const hidesToken = context.token !== '' && snippet.text.includes(context.token);
		el.createDiv({
			cls: 'vgm-snippet-target',
			text: hidesToken ? `${snippet.target}. The access token is hidden here and included when you copy.` : snippet.target,
		});
		const preview = el.createEl('textarea', { cls: 'vgm-snippet-preview' });
		preview.readOnly = true;
		// A screen share or a recording must not show the token. Copy puts the real text on the clipboard.
		preview.value = hidesToken ? snippet.text.split(context.token).join(TOKEN_MASK) : snippet.text;
		new Setting(el).addButton((button) =>
			button
				.setButtonText('Copy')
				.setCta()
				.onClick(() => {
					void this.plugin.copyText(snippet.text, 'Configuration copied.');
				}),
		);
	}
}
