// npm run make:docs — writes FEATURES.md and USER-GUIDE.md from src/content/guide.ts (the same text the app's Help page shows).
import { writeFileSync } from 'node:fs';
import { FEATURES, GUIDE } from '../src/content/guide';

const features = `# ME Customer Enrolment Assistant: features\n\n${FEATURES.map((g) => `## ${g.title}\n\n${g.items.map((i) => `- ${i}`).join('\n')}\n`).join('\n')}`;
const guide = `# ME Customer Enrolment Assistant: user guide\n\nFor Marketing Executives. The same guide is in the app under **Help & guide** and works offline.\n\n${GUIDE.map((s, n) => `## ${n + 1}. ${s.title}\n\n${s.steps.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n`).join('\n')}`;
writeFileSync('FEATURES.md', features);
writeFileSync('USER-GUIDE.md', guide);
console.log(`FEATURES.md (${FEATURES.reduce((n, g) => n + g.items.length, 0)} items) and USER-GUIDE.md (${GUIDE.length} sections) written`);
