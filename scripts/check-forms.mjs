// npm run check:forms — fails (exit 1) with plain-English messages if the forms manifest or a form file is broken.
// Also run by the GitHub Action before every deploy.
import { TEMPLATES_DIR } from './lib/forms.mjs';
import { runChecks } from './lib/check.mjs';

const { errors, warnings, forms } = runChecks(TEMPLATES_DIR);
for (const w of warnings) console.warn(`⚠ ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\n${errors.length} problem(s) found. Fix them and run "npm run check:forms" again. Nothing was published.`);
  process.exit(1);
}
console.log(`✓ ${forms} forms checked: all files present, codes unique, every tag recognised${warnings.length ? ` (${warnings.length} warning${warnings.length > 1 ? 's' : ''})` : ''}.`);
