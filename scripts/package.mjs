// Pack the build that passed CI. Do not run prepack a second time.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const destination = process.argv[2];
assert(destination, 'Supply an existing output directory');
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const [pkg] = JSON.parse(
  execFileSync(
    'npm',
    ['pack', '--ignore-scripts', '--json', '--pack-destination', destination],
    {
      encoding: 'utf8',
    }
  )
);

assert.equal(pkg.name, '@apideck/react-vault');
assert.equal(pkg.version, manifest.version);
if (process.env.GITHUB_EVENT_NAME === 'release') {
  assert.equal(process.env.GITHUB_REF, 'refs/tags/v' + pkg.version);
}
for (const path of [
  manifest.main,
  manifest.module,
  manifest.typings,
  'dist/react-vault.cjs.production.min.js',
  'dist/react-vault.cjs.development.js',
  'dist/styles.css',
  'dist/custom.css',
  'dist/tailwind.css',
]) {
  assert(
    pkg.files.some((file) => file.path === path && file.size > 0),
    'Missing ' + path
  );
}
for (const { path } of pkg.files) {
  assert(
    path.startsWith('dist/') ||
      ['package.json', 'README.md', 'LICENSE'].includes(path),
    'Unexpected package file ' + path
  );
}
renameSync(
  join(destination, pkg.filename),
  join(destination, 'react-vault.tgz')
);
console.log(pkg.id, pkg.integrity);
