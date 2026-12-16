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

test('only a published stable release can stage the checked artifact', () => {
  assert.deepEqual(release.on.release, { types: ['published'] });
  assert.match(jobs['check-tag'].if, /^github.event_name == 'release' &&/);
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
  const wait = jobs['wait-for-npm'];
  assert.equal(wait.needs, 'stage');
  assert.equal(wait['timeout-minutes'], 15);
  assert.equal(wait.environment, undefined);
  assert.deepEqual(wait.permissions, {});
  assert.equal(wait.env.WAIT_FOR_NPM, 'true');
  assert.equal(wait.env.RELEASE_TAG, '${{ github.ref_name }}');
  const update = jobs['update-iframe-vault'];
  assert.equal(update.needs, 'wait-for-npm');
  assert.deepEqual(wait.steps, update.steps.slice(0, 2));
  assert.equal(update.env.WAIT_FOR_NPM, undefined);
  assert.equal(update.env.RELEASE_TAG, '${{ github.ref_name }}');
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

test('staging and dispatch use the checked tarball and downstream workflow', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'vault-stage-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const summary = join(cwd, 'summary');
  // Intercept the two external commands. No real credentials or CLI binaries.
  const intercept = (job, command) => {
    const script = jobs[job].steps.at(-1).run;
    const result = spawnSync(
      '/bin/bash',
      ['-e', '-c', `${command}() { echo "$@"; }\n${script}`],
      {
        env: { PATH: '', GITHUB_STEP_SUMMARY: summary, GITHUB_REF_NAME: tag },
        encoding: 'utf8',
      }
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
  const instructions = readFileSync(summary, 'utf8');
  assert.ok(instructions.includes(tag));
  assert.match(instructions, /Staged Packages.*2FA.*latest.*iframe-vault/s);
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
  const check = (response, wait = false) =>
    spawnSync(
      'bash',
      [
        '-eo',
        'pipefail',
        '-c',
        `
    curl() {
      [[ "$4 $5 $6" == '--max-time 10 https://registry.npmjs.org/@apideck%2freact-vault/latest' ]] || return 1
      [[ -n "$RESPONSE" ]] || return 22
      echo "$RESPONSE"
    }
    sleep() {
      [[ "$1" == 30 && -n "$NEXT_RESPONSE" ]] || exit 2
      echo retry
      RESPONSE=$NEXT_RESPONSE
      NEXT_RESPONSE=''
    }
    ${guard}
  `,
      ],
      {
        cwd,
        env: {
          PATH: process.env.PATH,
          RELEASE_TAG: tag,
          RESPONSE: response,
          WAIT_FOR_NPM: wait ? jobs['wait-for-npm'].env.WAIT_FOR_NPM : '',
          NEXT_RESPONSE: wait ? JSON.stringify(latest) : '',
        },
        timeout: 3000,
        encoding: 'utf8',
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
    assert.equal(check(response).status, 1);
    const pending = check(response, true);
    assert.equal(pending.status, 0, pending.stderr);
    assert.match(pending.stdout, /^retry$/m);
  }
});

test('manual recovery only downloads the original artifact and runs the same guarded dispatch', () => {
  const recover = jobs['recover-iframe-vault'];
  assert.equal(
    release.on.workflow_dispatch.inputs.release_run_id.required,
    true
  );
  assert.equal(
    recover.if,
    "github.event_name == 'workflow_dispatch' && github.repository == 'apideck-libraries/vault-core' && github.ref == 'refs/heads/main'"
  );
  assert.equal(recover.environment, 'iframe-vault');
  assert.equal(recover.env?.WAIT_FOR_NPM, undefined);
  assert.deepEqual(recover.permissions, { actions: 'read', contents: 'read' });
  const [validate, download, ...dispatch] = recover.steps;
  assert.equal(validate.env.RUN_ID, '${{ inputs.release_run_id }}');
  assert.equal(validate.shell, 'bash');
  assert.equal(validate['continue-on-error'], undefined);
  const [original, ...guarded] = jobs['update-iframe-vault'].steps;
  assert.deepEqual(download, {
    uses: original.uses,
    with: {
      ...original.with,
      'github-token': '${{ github.token }}',
      'run-id': validate.env.RUN_ID,
    },
  });
  assert.deepEqual(dispatch, guarded);
});

test('recovery accepts a cancelled release but rejects unrelated runs and moved tags', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'vault-recovery-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const sha = 'a'.repeat(40);
  const run = {
    path: '.github/workflows/release.yml',
    event: 'release',
    status: 'completed',
    conclusion: 'cancelled',
    head_branch: tag,
    head_sha: sha,
  };
  const published = { tag_name: tag, draft: false, prerelease: false };
  const script = jobs['recover-iframe-vault'].steps[0].run;
  const check = (runChanges = {}, releaseChanges = {}, id = '123') => {
    const result = spawnSync(
      'bash',
      [
        '-eo',
        'pipefail',
        '-c',
        `
      gh() {
        case "$*" in
          "api repos/org/repo/actions/runs/123") echo "$RUN" ;;
          "api repos/org/repo/releases/tags/$EXPECTED") echo "$PUBLISHED" ;;
          "api repos/org/repo/commits/refs/tags/$EXPECTED --jq .sha") echo "$SHA" ;;
          *) return 1 ;;
        esac
      }
      ${script}
    `,
      ],
      {
        cwd,
        env: {
          PATH: process.env.PATH,
          GITHUB_REPOSITORY: 'org/repo',
          GITHUB_ENV: 'env',
          RUN_ID: id,
          EXPECTED: tag,
          SHA: sha,
          RUN: JSON.stringify({ ...run, ...runChanges }),
          PUBLISHED: JSON.stringify({ ...published, ...releaseChanges }),
        },
      }
    );
    return result.status;
  };
  assert.equal(check(), 0);
  assert.equal(
    readFileSync(join(cwd, 'env'), 'utf8'),
    'RELEASE_TAG=' + tag + '\n'
  );
  for (const invalid of [
    { event: 'push' },
    { event: 'workflow_dispatch' },
    { path: 'ci.yml' },
    { status: 'queued' },
    { head_branch: 'main' },
    { head_sha: 'b'.repeat(40) },
  ]) {
    assert.notEqual(check(invalid), 0);
  }
  for (const invalid of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'other' },
  ]) {
    assert.notEqual(check({}, invalid), 0);
  }
  assert.notEqual(check({}, {}, '123/../456'), 0);
});
