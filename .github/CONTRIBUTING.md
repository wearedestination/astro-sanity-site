# Contributing

## Development

```console
npm ci
npm run check
npm run type-check
npm test
```

`test/index.test.ts` builds the site in `test/fixtures/site` with Astro and the integration, under different
options and environment variables, and checks the output. `test/amplify-redirects.test.ts` covers the
`amplify-redirects` command, running the built command against a stand-in for the AWS CLI; `npm test` builds it
first.

## Pull requests

- Cover any change in behaviour with a test in `test/`. If the fixture site doesn't show the case,
  add it to the fixture's page.
- Update the README when an option or its behaviour changes.
- CI runs the check, type-check and tests on every pull request, so run them locally first.
- You're the author of every commit in your pull request, however it was written. Don't add `Co-Authored-By`
  trailers or other credit for AI tools.

## Releasing

Bump `version` in `package.json`, commit, and push a matching `v<version>` tag. The publish workflow tests the
package and publishes it to npm through trusted publishing (GitHub OIDC), so it needs no token.
