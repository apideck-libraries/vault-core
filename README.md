# Vault Core

<br />

**🚨 We recommend using the new [@apideck/vault-react](https://www.npmjs.com/package/@apideck/vault-react) or [@apideck/vault-js](https://github.com/apideck-libraries/vault-js) packages.**

<br />

---

A React component to embed [Apideck Vault](https://www.apideck.com/products/vault) in any React application.

Go to the [developer docs](https://developers.apideck.com/guides/react-vault) for a step-by-step guide.

<img src="https://user-images.githubusercontent.com/8850410/208065819-716c6e02-98c9-4df5-b687-e5acd1e3c4e5.png" width="100%" />

**React Vault** | [Vault JS](https://github.com/apideck-libraries/vault-js) | [Vue Vault](https://github.com/apideck-libraries/vue-vault)

## Usage

Install the packages

```sh
npm install @apideck/react-vault
```

Create a [Vault session](https://developers.apideck.com/apis/vault/reference#operation/sessionsCreate) inside your application to get a JSON Web Token.
It's recommended to do this server-side, so you don't expose your API key.

With `@apideck/node`:

```sh
npm install @apideck/node
```

```js
import { Apideck } from '@apideck/node';

const apideck = new Apideck({
  apiKey: 'REPLACE_WITH_API_KEY',
  appId: 'REPLACE_WITH_APP_ID',
  consumerId: 'REPLACE_WITH_CONSUMER_ID',
});

const { data } = await apideck.vault.sessionsCreate({});

console.log('Token:', data.session_token);
```

Pass the JSON Web Token to the Vault component:

```js
import { Vault } from '@apideck/react-vault';

const MyComponent = () => {
  return (
    <Vault
      token="REPLACE_WITH_SESSION_TOKEN"
      trigger={<button>Open Vault</button>}
    />
  );
};

export default MyComponent;
```

If you are NOT using [Tailwind CSS](https://tailwindcss.com/) in your project, make your to include the styles in your project:

```js
import '@apideck/react-vault/dist/styles.css';
```

If you are using [Tailwind CSS](https://tailwindcss.com/) you should include the package path in the content path of the `tailwind.config.js`.

```js
// tailwind.config.js

module.exports = {
  content: ['./node_modules/@apideck/react-vault/**/*.js'],
  plugins: [require('@tailwindcss/forms')]
  ...
}
```

If you want to scope the connection results to a single Unified API, you can do that by giving the `unifiedApi` prop. If you want to open Vault for only a single connector, you should also provide the `serviceId`.

```js
import { Vault } from '@apideck/react-vault';

const MyComponent = () => {
  return (
    <Vault
      token="REPLACE_WITH_SESSION_TOKEN"
      unifiedApi="accounting"
      serviceId="quickbooks"
      trigger={<button>Open Vault</button>}
    />
  );
};

export default MyComponent;
```

If you want to manually control the opening and closing of the modal, you can provide the `open` and `onClose` props.

```jsx
import { Button } from '@apideck/components';
import { Vault } from '@apideck/react-vault';
import { useState } from 'react';

const VaultButton = ({ token }) => {
  const [openVault, setOpenVault] = useState(false);

  const toggleVault = () => {
    setOpenVault(!openVault);
  };

  return (
    <div className="flex items-center space-x-3">
      <Button text="Open Vault" onClick={toggleVault} />
      <Vault token={token} open={openVault} onClose={toggleVault} />
    </div>
  );
};

export default VaultButton;
```

If you want to open a specific view you can pass the `initialView` prop. The available views are `settings`, `configurable-resources`, and `custom-mapping`.

```js
import { Vault } from '@apideck/react-vault';

const MyComponent = () => {
  return (
    <Vault
      token="REPLACE_WITH_SESSION_TOKEN"
      unifiedApi="accounting"
      serviceId="quickbooks"
      initialView="custom-mapping"
      trigger={<button>Open Vault</button>}
    />
  );
};

export default MyComponent;
```

If you want to provide a custom logo on top of the modal, you can set the `logo` property on the `theme` you can provide through the session. [View Vault API documentation](https://developers.apideck.com/apis/vault/reference#operation/sessionsCreate).

### Properties

| Property               | Type                             | Required | Default                   | Description                                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| token                  | string                           | true     | -                         | The JSON Web Token returned from the Create Session call                                                                                                                                                                                                            |
| trigger                | element                          | false    | -                         | The component that should trigger the Vault modal on click                                                                                                                                                                                                          |
| showAttribution        | boolean                          | false    | true                      | Show "Powered by Apideck" in the backdrop of the modal backdrop                                                                                                                                                                                                     |
| open                   | boolean                          | false    | false                     | Set the toggle to `true` to open the Vault modal, and set it to `false` to close the Vault modal                                                                                                                                                                    |
| onClose                | () => void                       | false    | -                         | Function that gets called when the modal is closed                                                                                                                                                                                                                  |
| onConnectionChange     | (connection: Connection) => void | false    | -                         | Function that gets called when the user updates a connection. This can be linking their account, filling out settings or adding a new connection                                                                                                                    |
| onConnectionDelete     | (connection: Connection) => void | false    | -                         | Function that gets called when the user deletes a connection                                                                                                                                                                                                        |
| unifiedApi             | string                           | false    | -                         | When unifiedApi is provided it will scope the connection results to that API. If also a serviceId is provided Vault opens for a single connection                                                                                                                   |
| serviceId              | string                           | false    | -                         | When unifiedApi and serviceId are provided Vault opens a single connection                                                                                                                                                                                          |
| unifyBaseUrl           | string                           | false    | https://unify.apideck.com | Base URL of the Unify API; only for local development or staging. A `*.stagingapideck.com` host also selects the staging Vault callback page                                                                                                                        |
| embedOrigin            | string                           | false    | `window.location.origin`  | Origin of the page embedding Vault, sent as `embed_origin` on every authorize URL; hosts that render Vault for another site (such as iframe-vault) must pass that site's origin, sent verbatim (`'null'` for an opaque origin, an empty string is sent as `'null'`) |
| showConsumer           | boolean                          | false    | false                     | Show the consumer metadata provided when creating a session                                                                                                                                                                                                         |
| initialView            | ConnectionViewType               | false    | -                         | Open Vault in a specific view for a connection session                                                                                                                                                                                                              |
| locale                 | string                           | false    | en                        | Open Vault in a specific language                                                                                                                                                                                                                                   |
| showLanguageSwitch     | boolean                          | false    | false                     | Show language switch at bottom                                                                                                                                                                                                                                      |
| showButtonLayout       | boolean                          | false    | false                     | Show button layout instead of dropdown menu in TopBar for connection actions                                                                                                                                                                                        |
| autoStartAuthorization | boolean                          | false    | false                     | Automatically start the authorization process. Applies Works only in the single connection mode                                                                                                                                                                     |

## Development

Use Node 24.22.3 and enable Corepack. The library and example each pin Yarn
4.18.1 and have separate lockfiles. Both use `node_modules`. The library
still supports Node 18 and later for consumers.

```sh
corepack enable
yarn install --immutable
yarn lint
yarn format:check
yarn type-check
yarn test --ci --coverage --maxWorkers=2
yarn build
yarn size
yarn --cwd example install --immutable
yarn --cwd example build
node --test scripts/release.test.mjs
```

CI requires at least 90% global coverage for each of branches, functions,
lines and statements across the library source. Jest uses Babel with a Node 18 target
to keep optional chaining and nullish coalescing native during coverage.
TypeScript 7 checks source, stories and tests with `tsconfig.check.json`.
Rollup builds the CommonJS and ES modules. TypeScript 7 writes declarations
with `tsconfig.build.json`. Run `yarn start` to watch the library.

Run `yarn storybook` for the interactive examples or `yarn build-storybook`
for a static build. Supply a short-lived session token in the local Vault
story controls. Keep session tokens out of source files.

Run `yarn lint` for type-aware Oxlint checks, including React Hooks.
Run `yarn format:write` to apply Oxfmt to source and tests.

Build the library before starting the example with `yarn --cwd example start`.
The example imports the generated CSS. To inspect the tested build, run
`node scripts/package.mjs <existing-output-directory>`. This writes
`react-vault.tgz` and prints its integrity hash without publishing it.
Run `node scripts/check-package.mjs <path-to-react-vault.tgz>` to verify
the packed entry points, server rendering and TypeScript consumer.

The release tests use Bash, OpenSSL and jq. They intercept staging, registry
requests and downstream dispatch.

## Release to npm

This repository publishes `@apideck/react-vault`. Direct consumers upgrade
that dependency. Vault JS and Vault React load the hosted iframe, so their
users receive UI changes when the iframe deployment reaches production.
An SDK-only UI change does not require new wrapper packages.

Publishing a stable GitHub Release starts [the release workflow](.github/workflows/release.yml).
Draft releases, prereleases and tag pushes alone do not publish packages.

### One-time setup

1. Protect release tags. Restrict `npm` and `confirm-npm-publication` to release tags.
   Allow release tags and the exact branch `main` in the `iframe-vault`
   environment. Only manual recovery needs the branch rule. Require a
   reviewer for all three environments. Check the workflow and ref before approval
   because other workflows on an allowed ref can also request access.
2. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
   for `@apideck/react-vault`. Select GitHub Actions, owner `apideck-libraries`,
   repository `vault-core`, workflow `release.yml` and environment `npm`.
   Allow only `npm stage publish`. Leave direct publication and dist-tag
   management unchecked. The GitHub-hosted runner uses OIDC without an npm token.
   Complete the first release within the validation window shown by npm.
3. Use the private **Apideck Vault Dispatch** app under `apideck-io`.
   If you need to recreate it, disable webhooks and grant
   only repository Actions read and write plus the required metadata access.
   Install it only on `apideck-io/iframe-vault`. Actions write can trigger any
   dispatchable workflow in that repository. Keep this app separate from CI bots.
4. In the `iframe-vault` environment of `apideck-libraries/vault-core`, store
   the client ID as `IFRAME_VAULT_APP_CLIENT_ID` and the PEM private key as
   `IFRAME_VAULT_APP_PRIVATE_KEY`. To rotate the key, generate a new one,
   replace the environment secret, verify authentication and revoke the old key.
   The job requests a short-lived installation token after the registry check.
   The token action revokes it at job completion.

### Publish a version

1. Update `version` in the root `package.json` in a reviewed PR. Confirm the
   version is new and greater than the current npm `latest` version.
2. After merge, publish a GitHub Release with tag `vX.Y.Z` at the tip of
   `main`. The tag must match the package version. The workflow checks the
   commit, runs CI and uploads the verified tarball.
3. Review the run and approve the `npm` environment. The job installs
   npm 11.21.3 because Node 24.22.3 ships an older CLI without staging.
   It runs `npm stage publish` on the verified tarball with provenance.
4. Open **Staged Packages** on npmjs.com. Check the version and tarball against
   the build log, then [approve with 2FA](https://docs.npmjs.com/staged-publishing/).
   This publishes the package. If you reject it, reject the pending
   `confirm-npm-publication` job too.
5. Check npm `latest` against the release version and SHA-512 in the build
   log. Approve `confirm-npm-publication` in GitHub Actions only after they
   match. The job checks the registry once. If you approved too early,
   wait for publication and re-run only the failed confirmation job.
6. After the check passes, approve the `iframe-vault` environment in the same run.
   The job checks the name, version and SHA-512 integrity of npm `latest`
   against the release tag and build artifact before it requests the update.
   Complete this step before the artifact expires after seven days.
7. Open the [downstream runs](https://github.com/apideck-io/iframe-vault/actions/workflows/update-react-vault.yml)
   and confirm the requested run started. It resolves `latest` at run time.
   Check the version in the resulting PR against the release. A local patch
   stops the job before PR creation and requires a manual upgrade. Follow the
   [iframe release guide](https://github.com/apideck-io/iframe-vault#release-vault-changes)
   for patch review, browser checks and production verification.

### Recover a release

Compare `npm view @apideck/react-vault@latest version dist.integrity` with
the release tag and the hash in the build log. A successful dispatch only
confirms that GitHub accepted the request.

If the registry still shows the previous version, wait for publication.
If the hash differs, stop and investigate. Check npm for staged and published
versions before any staging retry.

### Retry only the iframe update

1. Check the [downstream runs](https://github.com/apideck-io/iframe-vault/actions/workflows/update-react-vault.yml)
   for an existing request. If one started, inspect that run first. Wait for
   the original release run to finish or cancel a stuck dispatch.
2. Copy the numeric run ID from the original release URL after `/actions/runs/`.
   Use the release run, not a job ID or a previous recovery run. Its
   `react-vault` artifact must still be available (seven days by default).
3. Open [Stage React Vault](https://github.com/apideck-libraries/vault-core/actions/workflows/release.yml),
   select **Run workflow** on `main` and enter the run ID. Review the
   request and approve only the `iframe-vault` environment.
4. Recovery checks the release, tag commit and original artifact against
   npm `latest` before it requests the update. It skips build and staging.
   Confirm that the downstream run succeeded and check its PR. If the iframe
   already pins that version, expect no changes and no PR.

If the artifact has expired, recovery stops. Verify the npm version and hash
against the original build log and follow the manual steps in the
[iframe release guide](https://github.com/apideck-io/iframe-vault#release-vault-changes).
Do not republish a version to retry dispatch.
