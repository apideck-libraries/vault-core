import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
const require = createRequire(import.meta.url);
const { renderToString } = require('react-dom/server');
const name = '@apideck/react-vault';
const api = require(name);
const suffix =
  process.env.NODE_ENV === 'production' ? 'production.min' : 'development';
assert.equal(api, require(name + '/dist/react-vault.cjs.' + suffix + '.js'));
const esm = await import(name + '/dist/react-vault.esm.js');
for (const entry of [api, esm]) {
  assert.deepEqual(Object.keys(entry), ['Vault']);
  const trigger = React.createElement('button', null, 'Open Vault');
  const html = renderToString(
    React.createElement(entry.Vault, { token: '', trigger })
  );
  assert.match(html, /Open Vault/);
}
