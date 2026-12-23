// Inserts one line into every game page so it loads the commentator layer.
// Idempotent: pages that already reference mohamed-layer.js are skipped.
// Fails loudly (and writes nothing) if any page looks unexpected.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP_DIRS = new Set(['.github', 'assets', 'scripts', 'matches', 'node_modules']);
const MARK = 'mohamed-layer.js';
const tagFor = (dir) => `<script src="/mohamed-layer.js" defer data-game="${dir}"></script>`;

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

const planned = [];
const skipped = [];

for (const dir of dirs) {
  const file = join(dir, 'index.html');
  const src = readFileSync(file, 'utf8');

  if (src.includes(MARK)) {
    skipped.push(file);
    continue;
  }

  const first = src.indexOf('</body>');
  const last = src.lastIndexOf('</body>');
  if (first === -1) throw new Error(`refusing ${file}: no </body>`);
  if (first !== last) throw new Error(`refusing ${file}: more than one </body>`);

  const tag = tagFor(dir);
  const out = src.slice(0, first) + tag + '\n' + src.slice(first);
  if (!out.includes(tag)) throw new Error(`refusing ${file}: insert check failed`);

  planned.push({ file, out });
}

// Nothing is written until every page above has been validated.
for (const { file, out } of planned) writeFileSync(file, out);

console.log(`game folders: ${dirs.length}`);
console.log(`already had the tag: ${skipped.length}`);
console.log(`inserted: ${planned.length}`);
for (const { file } of planned) console.log('  + ' + file);
for (const file of skipped) console.log('  = ' + file);
