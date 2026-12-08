// Release gate. Run it before tagging, in CI on a tag push, and with `npm run release:check`.
// - vault-graph-mcp must be an exact published version, not a local path.
// - package.json, manifest.json and versions.json must agree.
// - When GITHUB_REF_NAME is set, the tag must equal the manifest version (no "v" prefix).
import { readFileSync } from 'node:fs';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const pkg = read('package.json');
const manifest = read('manifest.json');
const versions = read('versions.json');
const problems = [];

const spec = pkg.devDependencies?.['vault-graph-mcp'];
if (typeof spec !== 'string') {
	problems.push('package.json has no devDependency on vault-graph-mcp');
} else if (/^(file|link|git|github|http|https):/.test(spec) || spec.includes('/')) {
	problems.push(`vault-graph-mcp is "${spec}". Pin the published version: npm install --save-dev --save-exact vault-graph-mcp@<version>`);
} else if (!/^\d+\.\d+\.\d+$/.test(spec)) {
	problems.push(`vault-graph-mcp is "${spec}". Use an exact version such as 0.2.0, without ^ or ~`);
}

if (pkg.version !== manifest.version) {
	problems.push(`package.json version ${pkg.version} differs from manifest.json version ${manifest.version}`);
}
if (versions[manifest.version] !== manifest.minAppVersion) {
	problems.push(`versions.json has no entry ${manifest.version} -> ${manifest.minAppVersion}`);
}
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
	problems.push(`manifest version "${manifest.version}" is not x.y.z`);
}

const ref = process.env.GITHUB_REF_NAME;
if (ref && process.env.GITHUB_REF_TYPE === 'tag' && ref !== manifest.version) {
	problems.push(`tag "${ref}" differs from manifest version "${manifest.version}". Tags have no "v" prefix`);
}

if (problems.length > 0) {
	for (const problem of problems) console.error(`release:check: ${problem}`);
	process.exit(1);
}
console.log(`release:check: ok (version ${manifest.version}, vault-graph-mcp ${spec})`);
