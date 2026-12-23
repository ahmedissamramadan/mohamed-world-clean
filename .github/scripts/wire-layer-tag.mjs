// Puts one line into every game page so it loads the commentator layer.
// Idempotent: a page already pointing at mohamed-layer.js is left alone, and a
// page carrying the old absolute "/mohamed-layer.js" src is repaired.
// Fails loudly and writes nothing if any page looks unexpected.
//
// The site is a GitHub project page served from /mohamed-world-clean/, so the
// layer has to be referenced relatively: an absolute "/mohamed-layer.js" 404s.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP_DIRS = new Set(['.github', 'assets', 'scripts', 'matches', 'node_modules']);
const REL_SRC = '../mohamed-layer.js';
const ABS_ATTR = 'src="/mohamed-layer.js"';
const REL_ATTR = `src="${REL_SRC}"`;

const dirs = readdirSync('.', { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !SKIP_DIRS.has(d.name))
  .map((d) => d.name)
  .filter((name) => {
    try {
      return statSync(join(name, 'index.html')).isFile();
    } catch {
      return false;
    }
  })
  .sort();

if (dirs.length === 0) throw new Error('no game folders found');

const changes = [];
const skipped = [];
let repaired = 0;

for (const dir of dirs) {
  const file = join(dir, 'index.html');
  const src = readFileSync(file, 'utf8');
  let out;
  let kind;

  if (src.includes(ABS_ATTR)) {
    out = src.split(ABS_ATTR).join(REL_ATTR);
    kind = 'repaired';
    repaired += 1;
  } else if (src.includes('mohamed-layer.js')) {
    skipped.push(file);
    continue;
  } else {
    const first = src.indexOf('</body>');
    const last = src.lastIndexOf('</body>');
    if (first === -1) throw new Error(`refusing ${file}: no </body>`);
    if (first !== last) throw new Error(`refusing ${file}: more than one </body>`);
    const tag = `<script src="${REL_SRC}" defer data-game="${dir}"></script>`;
    out = src.slice(0, first) + tag + '\n' + src.slice(first);
    kind = 'inserted';
  }

  if (out === src) throw new Error(`refusing ${file}: no change produced`);
  if (!out.includes(REL_ATTR)) throw new Error(`refusing ${file}: relative src missing`);
  if ((out.match(/mohamed-layer\.js/g) || []).length !== 1) {
    throw new Error(`refusing ${file}: expected exactly one layer reference`);
  }
  changes.push({ file, out, kind });
}

// Nothing is written until every page above has been validated.
for (const { file, out } of changes) writeFileSync(file, out);

console.log(`game folders: ${dirs.length}`);
console.log(`already wired: ${skipped.length}`);
console.log(`inserted: ${changes.length - repaired}`);
console.log(`repaired (absolute -> relative): ${repaired}`);
for (const { file, kind } of changes) console.log(`  ${kind === 'repaired' ? '~' : '+'} ${file}`);
