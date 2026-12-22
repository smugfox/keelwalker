// Runs types, lint and unit tests side by side. Fails if any of them fails.
import { spawn } from 'node:child_process';

const tasks = {
  types: ['node_modules/typescript/bin/tsc', '--noEmit'],
  lint: ['node_modules/eslint/bin/eslint.js', '.', '--max-warnings', '0'],
  test: ['node_modules/vitest/vitest.mjs', 'run'],
};

const run = ([name, args]) =>
  new Promise((resolve) => {
    let output = '';
    const child = spawn(process.execPath, args);
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (e) => resolve({ name, ok: false, output: String(e) }));
    child.on('close', (code) => resolve({ name, ok: code === 0, output }));
  });

const results = await Promise.all(Object.entries(tasks).map(run));
for (const r of results) {
  console.log(`\n--- ${r.name}: ${r.ok ? 'pass' : 'FAIL'}`);
  if (r.output.trim()) console.log(r.output.trim());
}
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
