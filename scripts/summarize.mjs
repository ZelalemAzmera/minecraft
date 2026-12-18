import fs from 'node:fs';
const file = process.argv[2] || 'C:/Users/zelal/AppData/Local/Temp/opencode/minecraft-playtest/report.json';
const report = JSON.parse(fs.readFileSync(file, 'utf8'));
const only = process.argv.slice(3);
console.log(JSON.stringify({
  passed: report.passed,
  failures: report.failures,
  fatal: report.fatal,
  errors: report.errors,
  steps: report.steps
    .filter(s => only.length === 0 || only.includes(s.name))
    .map(s => ({ name: s.name, ...s.data, craftTrace: s.data?.craftTrace ? `${s.data.craftTrace.length} entries` : undefined })),
}, null, 2));
