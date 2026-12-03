/* The web image builds frontend/ with only what its Dockerfile copies. Anything in api/ that the
 * frontend imports (../../../api/...) has to be named there, or the image build fails after the
 * tests have passed (it did once, for api/food-search.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const docker = readFileSync(join(root, 'web', 'Dockerfile'), 'utf8');
const copied = [...docker.matchAll(/^COPY\s+(?:--\S+\s+)?(api\/\S+)\s+\S+/gm)].map(m => m[1]);

function* sources(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'dist') continue;
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (/\.(js|jsx)$/.test(n) && !/\.test\.jsx?$/.test(n)) yield p;
  }
}

test('every api/ file the frontend imports is copied by web/Dockerfile', () => {
  const missing = new Set();
  const seen = new Set();
  const queue = [...sources(join(root, 'frontend', 'src'))];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
      const target = resolve(dirname(f), m[1]);
      const rel = relative(root, target).split('\\').join('/');
      if (!rel.startsWith('api/')) continue;
      const ok = copied.some(c => (c.endsWith('/') ? rel.startsWith(c) : rel === c));
      if (!ok) missing.add(rel);
      else if (rel.endsWith('.js')) queue.push(target);
    }
  }
  assert.deepEqual([...missing], [], 'add a COPY line to web/Dockerfile for: ' + [...missing].join(', '));
});
