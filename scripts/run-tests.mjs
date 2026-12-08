// Bundles test/*.test.ts with esbuild and runs them with node --test.
// "obsidian" is replaced by test/stubs/obsidian.ts. Other packages stay external,
// including vault-graph-mcp/embed, which the integration test loads from node_modules.
import esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outdir = path.join(root, 'build', 'test');
rmSync(path.join(root, 'build'), { recursive: true, force: true });

const entries = readdirSync(path.join(root, 'test'))
	.filter((name) => name.endsWith('.test.ts'))
	.map((name) => path.join(root, 'test', name));

const stubObsidian = {
	name: 'stub-obsidian',
	setup(build) {
		build.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(root, 'test', 'stubs', 'obsidian.ts') }));
	},
};

await esbuild.build({
	entryPoints: entries,
	outdir,
	bundle: true,
	platform: 'node',
	format: 'esm',
	target: 'node20',
	packages: 'external',
	plugins: [stubObsidian],
	outExtension: { '.js': '.mjs' },
	logLevel: 'warning',
});

const filter = process.argv.slice(2);
const files = readdirSync(outdir)
	.filter((name) => name.endsWith('.mjs'))
	.filter((name) => filter.length === 0 || filter.some((part) => name.includes(part)))
	.map((name) => path.join(outdir, name));

const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', cwd: root });
process.exit(result.status ?? 1);
