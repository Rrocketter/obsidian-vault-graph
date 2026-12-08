// Checks main.js after a production build.
// - Fails when the file is missing or over 3 MB.
// - Fails when it contains eval( .
// - Fails when the count of "new Function(" or of regex lookbehinds rises above the
//   known baseline. Those come from bundled dependencies (ajv, the engine's tag
//   pattern, zod-to-json-schema) and are described in README.md.
import { existsSync, readFileSync, statSync } from 'node:fs';

const MAX_BYTES = 3 * 1024 * 1024;
const BASELINE = { newFunction: 1, lookbehind: 2 };

if (!existsSync('main.js')) {
	console.error('check-bundle: main.js is missing. Run the build first.');
	process.exit(1);
}

const size = statSync('main.js').size;
const text = readFileSync('main.js', 'utf8');
const counts = {
	eval: (text.match(/(^|[^\w$.])eval\(/g) ?? []).length,
	newFunction: (text.match(/new Function\(/g) ?? []).length,
	lookbehind: (text.match(/\(\?<[=!]/g) ?? []).length,
};

console.log(`check-bundle: ${(size / 1024).toFixed(0)} KB, eval ${counts.eval}, new Function ${counts.newFunction} (baseline ${BASELINE.newFunction}), lookbehind ${counts.lookbehind} (baseline ${BASELINE.lookbehind})`);

const problems = [];
if (size > MAX_BYTES) problems.push(`main.js is ${size} bytes, over the limit of ${MAX_BYTES}`);
if (counts.eval > 0) problems.push(`main.js contains eval( ${counts.eval} time(s)`);
if (counts.newFunction > BASELINE.newFunction) problems.push(`new Function( rose from ${BASELINE.newFunction} to ${counts.newFunction}`);
if (counts.lookbehind > BASELINE.lookbehind) problems.push(`regex lookbehind rose from ${BASELINE.lookbehind} to ${counts.lookbehind}`);

if (problems.length > 0) {
	for (const problem of problems) console.error(`check-bundle: ${problem}`);
	process.exit(1);
}
