import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import test from 'node:test';
import yaml from 'js-yaml';

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'));
const release = workflow('release');
const { jobs } = release;
const tag = 'v' + JSON.parse(readFileSync('package.json', 'utf8')).version;

test('only a published stable release can stage the checked artifact and request an update', () => {
  assert.deepEqual(release.on, { release: { types: ['published'] } });
  assert.match(jobs['check-tag'].if, /!github\.event\.release\.prerelease/);
  assert.equal(jobs.verify.needs, 'check-tag');
  assert.equal(jobs.verify.uses, './.github/workflows/main.yml');
  assert.equal(jobs.stage.needs, 'verify');
  assert.equal(jobs.stage.environment, 'npm');
  assert.equal(
    jobs.stage.steps[1].run,
    'npm install --global --ignore-scripts npm@11.21.3'
  );
  assert.equal(jobs.stage.permissions['id-token'], 'write');
  const upload = workflow('main').jobs.build.steps.at(-1);
  const download = jobs.stage.steps.at(-2);
  assert.equal(upload.with.name, download.with.name);
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(jobs['update-iframe-vault'].needs, 'stage');
  const update = jobs['update-iframe-vault'];
  assert.equal(update.environment, 'iframe-vault');
  assert.deepEqual(update.steps[0], download);
  assert.equal(update.steps[1].shell, 'bash');
  assert.equal(update.steps[1].if, undefined);
  assert.equal(update.steps[1]['continue-on-error'], undefined);
  assert.equal(update.if, undefined);
});

test('only the verified downstream job mints a scoped installation token', () => {
  const { steps, permissions } = jobs['update-iframe-vault'];
  assert.deepEqual(permissions, {});
  assert.equal(steps.length, 4);
  const [, , token, request] = steps;
  assert.match(token.uses, /^actions\/create-github-app-token@[a-f0-9]{40}$/);
  assert.equal(token.id, 'dispatch');
  assert.deepEqual(token.with, {
    'client-id': '${{ secrets.IFRAME_VAULT_APP_CLIENT_ID }}',
    'private-key': '${{ secrets.IFRAME_VAULT_APP_PRIVATE_KEY }}',
    owner: 'apideck-io',
    repositories: 'iframe-vault',
    'permission-actions': 'write',
  });
  assert.equal(token.if, undefined);
  assert.equal(token['continue-on-error'], undefined);
  assert.equal(request.if, undefined);
  assert.deepEqual(request.env, {
    GH_TOKEN: '${{ steps.dispatch.outputs.token }}',
  });
});

test('the release guard checks the tag, manifest, commit and main', () => {
  const guard = jobs['check-tag'].steps.at(-1).run;
  const check = (changes) =>
    spawnSync(
      'bash',
      [
        '-e',
        '-c',
        `
    git() {
      case "$2" in
        origin/main) echo "$MAIN_SHA" ;;
        "refs/tags/$TAG^{commit}") echo "$TAG_SHA" ;;
        *) return 1 ;;
      esac
    }
    ${guard}
  `,
      ],
      {
        env: {
          PATH: process.env.PATH,
          GITHUB_REF: 'refs/tags/' + tag,
          TAG: tag,
          GITHUB_SHA: 'head',
          MAIN_SHA: 'head',
          TAG_SHA: 'head',
          ...changes,
        },
      }
    );
  assert.equal(check({}).status, 0);
  for (const changes of [
    { MAIN_SHA: 'other' },
    { TAG_SHA: 'other' },
    { GITHUB_REF: 'refs/heads/main' },
    { TAG: 'v0.0.0-rc.1', GITHUB_REF: 'refs/tags/v0.0.0-rc.1' },
    { TAG: 'v999.0.0', GITHUB_REF: 'refs/tags/v999.0.0' },
  ])
    assert.equal(check(changes).status, 1);
});

test('staging and dispatch use the checked tarball and downstream workflow', () => {
  // Intercept the two external commands. No real credentials or CLI binaries.
  const intercept = (job, command) => {
    const script = jobs[job].steps.at(-1).run;
    const result = spawnSync(
      '/bin/bash',
      ['-e', '-c', `${command}() { echo "$@"; }\n${script}`],
      { env: { PATH: '' }, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  assert.equal(
    intercept('stage', 'npm'),
    'stage publish ./react-vault.tgz --access public --provenance --ignore-scripts'
  );
  assert.equal(
    intercept('update-iframe-vault', 'gh'),
    'workflow run update-react-vault.yml --repo apideck-io/iframe-vault --ref main'
  );
});

test('dispatch requires npm latest to match the release tag and artifact', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'vault-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'react-vault.tgz'), 'verified');
  const integrity =
    'sha512-' + createHash('sha512').update('verified').digest('base64');
  const latest = {
    name: '@apideck/react-vault',
    version: tag.slice(1),
    dist: { integrity },
  };
  const guard = jobs['update-iframe-vault'].steps[1].run;
  const check = (response) =>
    spawnSync(
      'bash',
      [
        '-eo',
        'pipefail',
        '-c',
        `
    curl() {
      [[ "$4" == 'https://registry.npmjs.org/@apideck%2freact-vault/latest' ]] || return 1
      [[ -n "$RESPONSE" ]] || return 22
      echo "$RESPONSE"
    }
    ${guard}
  `,
      ],
      {
        cwd,
        env: {
          PATH: process.env.PATH,
          GITHUB_REF_NAME: tag,
          RESPONSE: response,
        },
      }
    );
  assert.equal(check(JSON.stringify(latest)).status, 0);
  for (const response of [
    '',
    '{}',
    'invalid',
    JSON.stringify({ ...latest, version: '0.0.0' }),
    JSON.stringify({ ...latest, dist: { integrity: 'wrong' } }),
  ]) {
    assert.notEqual(check(response).status, 0);
  }
});
