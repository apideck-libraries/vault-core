import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import yaml from 'js-yaml';

const workflow = (name) =>
  yaml.load(readFileSync('.github/workflows/' + name + '.yml', 'utf8'));
const release = workflow('release');
const { jobs } = release;
const tag = 'v' + JSON.parse(readFileSync('package.json', 'utf8')).version;

test('only a published stable release can publish the checked artifact and request an update', () => {
  assert.deepEqual(release.on, { release: { types: ['published'] } });
  assert.match(jobs['check-tag'].if, /!github\.event\.release\.prerelease/);
  assert.equal(jobs.verify.needs, 'check-tag');
  assert.equal(jobs.verify.uses, './.github/workflows/main.yml');
  assert.equal(jobs.publish.needs, 'verify');
  assert.equal(jobs.publish.permissions['id-token'], 'write');
  const upload = workflow('main').jobs.build.steps.at(-1);
  const download = jobs.publish.steps.at(-2);
  assert.equal(upload.with.name, download.with.name);
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(jobs['update-iframe-vault'].needs, 'publish');
  assert.equal(jobs['update-iframe-vault'].if, undefined);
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

test('publish and dispatch use the checked tarball and downstream workflow', () => {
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
    intercept('publish', 'npm'),
    'publish ./react-vault.tgz --access public --provenance --ignore-scripts'
  );
  assert.equal(
    intercept('update-iframe-vault', 'gh'),
    'workflow run update-react-vault.yml --repo apideck-io/iframe-vault --ref main'
  );
});
