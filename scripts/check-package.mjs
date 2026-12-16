import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  readFileSync,
  copyFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Exercise the exact tarball staged by CI without publishing or fetching dependencies.
const root = mkdtempSync(join(tmpdir(), 'react-vault-'));
const cwd = join(root, 'consumer');
const pkg = join(cwd, 'node_modules/@apideck/react-vault');
try {
  mkdirSync(pkg, { recursive: true });
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction');
  execFileSync('tar', [
    '-xzf',
    resolve(process.argv[2]),
    '--strip-components=1',
    '-C',
    pkg,
  ]);
  const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
  assert.equal(manifest.main, 'dist/index.js');
  assert.equal(manifest.module, 'dist/react-vault.esm.js');
  assert.equal(manifest.typings, 'dist/index.d.ts');
  assert.deepEqual(manifest.peerDependencies, {
    react: '>=16',
    'react-dom': '>=16',
  });
  assert.equal(manifest.exports, undefined, 'Keep dist subpaths accessible');
  assert.equal(manifest.engines.node, '>=18');
  for (const file of ['render.mjs', 'types.tsx']) {
    copyFileSync(
      new URL('./consumer/' + file, import.meta.url),
      join(cwd, file)
    );
  }
  for (const mode of ['production', 'development']) {
    execFileSync(process.execPath, ['render.mjs'], {
      cwd,
      env: { ...process.env, NODE_ENV: mode },
      stdio: 'inherit',
    });
  }
  execFileSync(
    resolve('node_modules/.bin/tsc'),
    [
      '--noEmit',
      '--strict',
      '--target',
      'es2020',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--jsx',
      'react',
      '--esModuleInterop',
      '--types',
      'react',
      'types.tsx',
    ],
    { cwd, stdio: 'inherit' }
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
