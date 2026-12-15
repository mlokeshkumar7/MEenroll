// Runs as part of "npm run build" / "npm run dev": writes public/templates/manifest.built.json,
// the same list plus a content hash ("version") for every form file. You never type version numbers.
import { readFileSync, writeFileSync } from 'node:fs';
import { BUILT, TEMPLATES_DIR, hashBytes, readManifest } from './lib/forms.mjs';
import { join } from 'node:path';

const m = readManifest();
const built = {
  schema: 1,
  forms: m.forms.map((f) => ({ ...f, version: hashBytes(readFileSync(join(TEMPLATES_DIR, f.file))) })),
};
writeFileSync(BUILT, JSON.stringify(built, null, 1) + '\n');
console.log(`✓ forms manifest built: ${built.forms.length} forms (${built.forms.map((f) => `${f.code}=${f.version.slice(0, 6)}`).join(' ')})`);
