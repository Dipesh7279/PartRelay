import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const destination = 'output/partrelay-judge-review';
const files = [
  'docs/demo-script.md', 'docs/pilot-runbook.md', 'docs/pilot-interview.md', 'docs/verification-report.md', 'docs/bug-audit.md',
  'docs/submission-summary.md', 'docs/round-one-submission.md', 'demo/pilot-participant.example.json', 'demo/pilot-observations.example.csv',
  'output/pdf/partrelay-shortlisting.pdf', 'output/shortlisting/partrelay-walkthrough.mp4',
  'output/shortlisting/storyboard.md', 'output/shortlisting/demo-measurements.json',
  ...['01-no-listing', '02-invitation', '03-supplier-shelf', '04-private-offer', '05-reservation',
    '06-handoff', '07-receipt', '07b-restart', '08-impact', 'support-spreadsheet-import', 'support-technical-verification',
    'support-handoff-recovery', 'support-mobile'].map(name => `output/shortlisting/screenshots/${name}.png`)
];

for (const path of files) {
  const target = join(destination, path);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(path, target);
}
const measurements = JSON.parse(await readFile('output/shortlisting/demo-measurements.json', 'utf8'));
const metricLabels = { usableOfferMinutes: 'to usable offer', receiptMinutes: 'to receipt', restartMinutes: 'to separately recorded restart' };
const template = await readFile('docs/judge-review.html', 'utf8');
const html = template.replace(/<strong data-demo-metric="(\w+)">[^<]*<\/strong>/g, (_match, key) => {
  const value = measurements[key];
  if (!Number.isFinite(value)) throw new Error(`Missing simulation measurement: ${key}`);
  return `<strong>${(value * 60).toFixed(1)} s simulated digital workflow ${metricLabels[key]}</strong>`;
});
await writeFile(join(destination, 'index.html'), html);
console.info(`Review package is ready at ${destination}/index.html.`);
