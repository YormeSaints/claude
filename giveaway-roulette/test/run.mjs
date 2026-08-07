// Runs both browser suites in sequence. Each suite boots its own static server.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

let failed = 0;
for (const suite of ['test/app.test.mjs', 'test/import.test.mjs', 'test/showmode.test.mjs']) {
  console.log(`\n### ${suite}`);
  const p = spawn(process.execPath, [suite], { stdio: 'inherit' });
  const [code] = await once(p, 'exit');
  if (code !== 0) failed++;
}
console.log(failed ? `\n${failed} suite(s) failed.` : '\nAll suites passed.');
process.exit(failed ? 1 : 0);
