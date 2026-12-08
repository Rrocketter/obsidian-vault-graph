// Minimal stand-in for the obsidian module, for unit tests that run in Node.

export function normalizePath(path: string): string {
	let result = path.replace(/[\\/]+/g, '/').replace(/ | /g, ' ').trim();
	result = result.replace(/^\/+|\/+$/g, '');
	return result === '' ? '/' : result;
}

export class Notice {
	static messages: string[] = [];
	constructor(message: string) {
		Notice.messages.push(message);
	}
}

export class FileSystemAdapter {
	constructor(private readonly base: string) {}
	getBasePath(): string {
		return this.base;
	}
}

export class Plugin {
	app: unknown;
	manifest = { id: 'vault-graph-mcp' };
	saved: unknown[] = [];
	stored: unknown = null;
	commands: { id: string; name: string; callback?: () => void }[] = [];
	cleanups: (() => void)[] = [];
	statusBar: { text: string; classes: Set<string> } | null = null;
	layoutReady: (() => void)[] = [];

	constructor(app: unknown, manifest?: { id: string }) {
		this.app = app;
		if (manifest) this.manifest = manifest;
	}
	loadData(): Promise<unknown> {
		return Promise.resolve(this.stored);
	}
	saveData(data: unknown): Promise<void> {
		this.saved.push(JSON.parse(JSON.stringify(data)));
		return Promise.resolve();
	}
	addSettingTab(): void {}
	addCommand(command: { id: string; name: string; callback?: () => void }): void {
		this.commands.push(command);
	}
	addStatusBarItem(): unknown {
		const classes = new Set<string>();
		const item = {
			text: '',
			classes,
			addClass: (name: string) => classes.add(name),
			toggleClass: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
			setText: (text: string) => {
				item.text = text;
			},
			setAttribute: () => {},
		};
		this.statusBar = item;
		return item;
	}
	register(cleanup: () => void): void {
		this.cleanups.push(cleanup);
	}
	registerDomEvent(): void {}
}

export class PluginSettingTab {
	containerEl: unknown = {};
	constructor(
		public app: unknown,
		public plugin: unknown,
	) {}
}

export class Setting {}
